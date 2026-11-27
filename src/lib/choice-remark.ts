import type { Db } from "mongodb";
import type { AnswerDocument } from "src/lib/answer-service";
import type { GradeDocument, GradeService } from "src/lib/grade-service";
import { isMcQuestion, type QuestionService } from "src/lib/question-service";
import type { RedoRequestDocument } from "src/lib/redo-request-service";
import type { TestService } from "src/lib/test-service";
import type { TestSubmissionDocument } from "src/lib/test-submission-service";

/** What a re-mark did. */
export interface ChoiceRemarkResult {
  /** How many students' grade rows were written. */
  remarked: number;
}

/**
 * Scores every handed-in student's answer to one choice question again from
 * the question's current key, with the same formula hand-in marking uses.
 */
export class ChoiceRemarkService {
  constructor(
    private readonly db: Db,
    private readonly questionService: QuestionService,
    private readonly gradeService: GradeService,
    private readonly testService: TestService,
  ) {}

  /**
   * Re-scores each active hand-in's latest answer to the question.
   * @param testId - The test the question belongs to.
   * @param questionId - The choice question whose key changed.
   * @returns How many grade rows were written.
   */
  async remarkQuestion(
    testId: string,
    questionId: string,
  ): Promise<ChoiceRemarkResult> {
    // Hand-in never grades a practice test, so a re-mark must not either
    const test = await this.testService.requireTest(testId);
    if (test.isPractice) return { remarked: 0 };

    const question = await this.questionService.getQuestion(testId, questionId);
    // Answers saved before a type switch are not choice answers to this question
    if (!question || !isMcQuestion(question)) return { remarked: 0 };

    // A student still writing is marked with the new key when they hand in
    const activeHandIns = await this.db
      .collection<TestSubmissionDocument>("test_submission")
      .distinct("studentId", { testId, deletedAt: null });
    // An open redo keeps the old grade as it was; her new hand-in marks her
    const redoOpen = new Set(
      await this.db
        .collection<RedoRequestDocument>("redo_request")
        .distinct("studentId", { testId, resolvedAt: null }),
    );
    const handedIn = activeHandIns.filter((id) => !redoOpen.has(id));

    // Newest answer per student wins, as the student's own page reads it
    const latestAnswers = await this.db
      .collection<AnswerDocument>("answer")
      .aggregate<AnswerDocument>([
        { $match: { testId, questionId, studentId: { $in: handedIn } } },
        { $sort: { submittedAt: -1, id: 1 } },
        { $group: { _id: "$studentId", doc: { $first: "$$ROOT" } } },
        { $replaceRoot: { newRoot: "$doc" } },
      ])
      .toArray();

    // The row's feedback and solution are prose the key does not decide, so they stay
    const existing = await this.db
      .collection<GradeDocument>("grade")
      .find({ testId, questionId })
      .toArray();
    const existingByStudent = new Map(existing.map((g) => [g.studentId, g]));

    let remarked = 0;
    for (const { studentId, answer } of latestAnswers) {
      if (answer.type !== "mc") continue;
      const previous = existingByStudent.get(studentId);
      // Awaited because the app's traced grade service returns a Promise from every method
      const score = await this.gradeService.calculateMcScore(
        question,
        answer.selectedIds,
      );
      await this.gradeService.gradeQuestion({
        testId,
        questionId,
        studentId,
        score,
        feedback: previous?.feedback ?? "",
        solution: previous?.solution ?? undefined,
        gradedBy: "system",
      });
      remarked++;
    }
    return { remarked };
  }
}
