import type { Collection, Db, Document } from "mongodb";
import { isPastEnforcementDeadline } from "./enforcement-deadline";
import type { QuestionService } from "./question-service";
import type { TestService } from "./test-service";
import type { TestStartService } from "./test-start-service";

// ── Discriminated union for student answers ──────────────────────────────────

export type StudentAnswer =
  | { type: "free_text"; text: string }
  | { type: "mc"; selectedIds: string[] }
  | { type: "image"; mediaKeys: string[] };

/**
 * Answer document stored in the `answer` collection.
 * Append-only: edits create a new record, never update existing ones.
 */
export interface AnswerDocument {
  id: string;
  testId: string;
  questionId: string;
  studentId: string;
  answer: StudentAnswer;
  submittedAt: Date;
}

/**
 * Client-facing answer interface.
 */
export interface Answer {
  id: string;
  testId: string;
  questionId: string;
  studentId: string;
  answer: StudentAnswer;
  submittedAt: Date;
}

/**
 * Input for submitting an answer.
 */
export interface SubmitAnswerInput {
  testId: string;
  questionId: string;
  studentId: string;
  answer: StudentAnswer;
}

/**
 * AnswerService — manages the `answer` collection.
 * Append-only model: every submission creates a new document.
 */
export class AnswerService {
  private readonly answers: Collection<AnswerDocument>;
  private readonly questionService: QuestionService;

  constructor(
    db: Db,
    questionService: QuestionService,
    private readonly testService: TestService,
    private readonly testStartService: TestStartService,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.answers = db.collection<AnswerDocument>("answer");
    this.questionService = questionService;
  }

  /**
   * Submits an answer for a question. Always creates a new record.
   * Throws if:
   * - The test doesn't exist in this service's school ("Test not found").
   * - The question isn't one of the test's own.
   * - The answer is identical to the latest submission.
   * - An MC answer has no selected options.
   * - An MC answer references option IDs that don't exist on the question.
   */
  async submitAnswer(input: SubmitAnswerInput): Promise<Answer> {
    // Resolve the test before anything else — a missing test must never
    // fall through to "no time limit" and accept the write.
    const test = await this.testService.requireTest(input.testId);

    // Reject writes past the enforcement deadline before any validation or
    // persistence, so a late write changes nothing. Uses the same deadline
    // math as the submit path (see enforcement-deadline.ts).
    const start = await this.testStartService.getActiveStart(
      input.testId,
      input.studentId,
    );
    if (
      isPastEnforcementDeadline(
        start?.startedAt ?? null,
        test.timeLimitMinutes,
        this.now(),
      )
    ) {
      throw new Error("Time limit exceeded");
    }

    // A free-text answer must contain non-whitespace content — otherwise a
    // blank submit could unlock a practice reveal for free (R5).
    if (input.answer.type === "free_text" && input.answer.text.trim() === "") {
      throw new Error(
        "Free-text answer cannot be blank. To leave a question unanswered, do not submit an answer for it.",
      );
    }

    // An image answer must carry at least one uploaded photo.
    if (input.answer.type === "image" && input.answer.mediaKeys.length === 0) {
      throw new Error(
        "Image answer must include at least one photo. To leave a question unanswered, do not submit an answer for it.",
      );
    }

    // The MC branch below proves its questionId belongs to this test while
    // fetching its options; free_text/image have no such branch, so a
    // question from another test would otherwise accept an answer here.
    if (input.answer.type === "free_text" || input.answer.type === "image") {
      const questions = await this.questionService.listQuestions(input.testId);
      if (!questions.some((q) => q.id === input.questionId)) {
        throw new Error("Question not found");
      }
    }

    // Validate MC answers against the question's actual options
    if (input.answer.type === "mc") {
      const { selectedIds } = input.answer;

      if (selectedIds.length === 0) {
        throw new Error(
          "MC answer must have at least one selected option. To leave a question unanswered, do not submit an answer for it.",
        );
      }

      const question = await this.questionService
        .listQuestions(input.testId)
        .then((qs) => qs.find((q) => q.id === input.questionId));

      if (
        !question ||
        question.type === "free_text" ||
        question.type === "image_answer"
      ) {
        throw new Error("Question not found or is not an MC question");
      }

      const validIds = new Set(question.options.map((o) => o.id));
      const bogusIds = selectedIds.filter((id) => !validIds.has(id));
      if (bogusIds.length > 0) {
        throw new Error(
          `MC answer contains invalid option IDs: ${bogusIds.join(", ")}`,
        );
      }
    }

    const latest = await this.answers
      .find({
        testId: input.testId,
        questionId: input.questionId,
        studentId: input.studentId,
      })
      .sort({ submittedAt: -1 })
      .limit(1)
      .toArray();

    if (
      latest.length > 0 &&
      JSON.stringify(latest[0].answer) === JSON.stringify(input.answer)
    ) {
      throw new Error("Answer is unchanged");
    }

    const doc: AnswerDocument = {
      id: crypto.randomUUID(),
      testId: input.testId,
      questionId: input.questionId,
      studentId: input.studentId,
      answer: input.answer,
      submittedAt: new Date(),
    };

    await this.answers.insertOne(doc);

    return this.toAnswer(doc);
  }

  /**
   * Returns one saved answer version.
   * @param answerId - The answer record's id.
   * @returns The answer, or null when there is none with that id.
   */
  async getAnswer(answerId: string): Promise<Answer | null> {
    const doc = await this.answers.findOne({ id: answerId });
    return doc ? this.toAnswer(doc) : null;
  }

  /**
   * Returns the most recent answer for each question in a test,
   * for a specific student.
   */
  async getLatestAnswers(testId: string, studentId: string): Promise<Answer[]> {
    const pipeline = [
      { $match: { testId, studentId } },
      { $sort: { submittedAt: -1 as const } },
      {
        $group: {
          _id: "$questionId",
          doc: { $first: "$$ROOT" },
        },
      },
      { $replaceRoot: { newRoot: "$doc" } },
    ];

    const docs = await this.answers
      .aggregate<AnswerDocument>(pipeline)
      .toArray();

    return docs.map(this.toAnswer);
  }

  /**
   * Returns the most recent answer per (student, question) for a whole test.
   * @param testId - A test the caller already verified belongs to its school.
   */
  async getLatestAnswersForTest(testId: string): Promise<Answer[]> {
    const docs = await this.answers
      .aggregate<AnswerDocument>([
        { $match: { testId } },
        { $sort: { submittedAt: -1 as const } },
        {
          $group: {
            _id: { s: "$studentId", q: "$questionId" },
            doc: { $first: "$$ROOT" },
          },
        },
        { $replaceRoot: { newRoot: "$doc" } },
      ])
      .toArray();

    return docs.map(this.toAnswer);
  }

  /**
   * Returns the number of accepted submissions per question in a test,
   * for a specific student. Spans all answer types (mc/free_text/image).
   */
  async getAttemptCounts(
    testId: string,
    studentId: string,
  ): Promise<Map<string, number>> {
    const pipeline = [
      { $match: { testId, studentId } },
      { $group: { _id: "$questionId", count: { $sum: 1 } } },
    ];

    const results = await this.answers
      .aggregate<{ _id: string; count: number }>(pipeline)
      .toArray();

    const counts = new Map<string, number>();
    for (const r of results) {
      counts.set(r._id, r.count);
    }
    return counts;
  }

  /**
   * Batch-counts distinct students who have answered each of the given
   * questions. `answer` is append-only, so a naive row count overstates a
   * revised answer as multiple students — this groups by student first.
   * With `handedInOnly`, a student who has not handed in the test is left out,
   * so no count can pass the test's hand-in total.
   */
  async countAnsweredStudentsByQuestionIds(
    questionIds: string[],
    options: { handedInOnly?: boolean } = {},
  ): Promise<Map<string, number>> {
    if (questionIds.length === 0) {
      return new Map();
    }

    const pipeline: Document[] = [
      { $match: { questionId: { $in: questionIds } } },
      // Collapse to one row per (question, student) before counting, so a
      // student's revision history (append-only) is never counted twice.
      {
        $group: {
          _id: { questionId: "$questionId", studentId: "$studentId" },
          testId: { $first: "$testId" },
        },
      },
    ];
    if (options.handedInOnly) {
      pipeline.push(
        {
          $lookup: {
            from: "test_submission",
            let: { testId: "$testId", studentId: "$_id.studentId" },
            pipeline: [
              {
                $match: {
                  deletedAt: null,
                  $expr: {
                    $and: [
                      { $eq: ["$testId", "$$testId"] },
                      { $eq: ["$studentId", "$$studentId"] },
                    ],
                  },
                },
              },
              { $limit: 1 },
            ],
            as: "handIn",
          },
        },
        { $match: { handIn: { $ne: [] } } },
      );
    }
    pipeline.push({ $group: { _id: "$_id.questionId", count: { $sum: 1 } } });

    const results = await this.answers
      .aggregate<{ _id: string; count: number }>(pipeline)
      .toArray();

    const counts = new Map<string, number>();
    for (const r of results) {
      counts.set(r._id, r.count);
    }
    return counts;
  }

  private toAnswer(doc: AnswerDocument): Answer {
    return {
      id: doc.id,
      testId: doc.testId,
      questionId: doc.questionId,
      studentId: doc.studentId,
      answer: doc.answer,
      submittedAt: doc.submittedAt,
    };
  }
}
