/** biome-ignore-all lint/style/noNonNullAssertion: this is for test */
import type { Db } from "mongodb";
import {
  type AnswerDocument,
  AnswerService,
  type StudentAnswer,
} from "src/lib/answer-service";
import type { QuestionDocument } from "src/lib/question-service";
import { QuestionService } from "src/lib/question-service";
import { TestStartService } from "src/lib/test-start-service";
import { buildTestService } from "src/tests/build-test-service";
import { withTestDb } from "src/tests/create-test-db";
import { insertRawTest } from "src/tests/insert-raw-test";
import { describe, expect, it } from "vitest";

const dbIt = withTestDb(it);

/**
 * Raw-inserts a minimal free-text question so `submitAnswer`'s
 * question-in-test check resolves for these tests' literal question ids.
 */
async function seedQuestion(db: Db, testId: string, id: string): Promise<void> {
  await db.collection<QuestionDocument>("question").insertOne({
    id,
    testId,
    title: "Q",
    content: "Q",
    order: 0,
    createdAt: new Date(),
    createdBy: "admin",
    updatedAt: null,
    updatedBy: null,
    type: "free_text",
    options: null,
    weight: 1,
    mcGradingStrategy: null,
    explanation: null,
    referenceAnswer: null,
    answerRevealMode: null,
    media: [],
    deletedAt: null,
    deletedBy: null,
  });
}

// ── Core answer behaviours ───────────────────────────────────────────────────

describe("AnswerService - Integration Tests", () => {
  dbIt(
    "should store an image answer as { type: 'image', mediaKeys } and reject an empty one",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      const imageQuestion = await questionService.addQuestion("test-1", {
        title: "Solve",
        content: "Upload your work",
        createdBy: "admin",
        type: "image_answer",
      });

      // A photo answer is stored verbatim
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: imageQuestion.id,
        studentId: "student-1",
        answer: {
          type: "image",
          mediaKeys: ["answers/student-1/a.png", "answers/student-1/b.png"],
        },
      });

      const [latest] = await answerService.getLatestAnswers(
        "test-1",
        "student-1",
      );
      expect(latest.answer).toEqual({
        type: "image",
        mediaKeys: ["answers/student-1/a.png", "answers/student-1/b.png"],
      });

      // An image answer with no photos is rejected
      await expect(
        answerService.submitAnswer({
          testId: "test-1",
          questionId: imageQuestion.id,
          studentId: "student-2",
          answer: { type: "image", mediaKeys: [] },
        }),
      ).rejects.toThrow();
    },
  );

  dbIt(
    "should store MC answer as { type: 'mc', selectedIds } and free-text as { type: 'free_text', text }",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      const mcQuestion = await questionService.addQuestion("test-1", {
        title: "MC Q",
        content: "Pick",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "Opt 1", isCorrect: true },
          { text: "Opt 2", isCorrect: false },
        ],
      });

      const ftQuestion = await questionService.addQuestion("test-1", {
        title: "FT Q",
        content: "Write",
        createdBy: "admin",
        type: "free_text",
      });

      const opt1 = mcQuestion.options[0].id;
      const opt2 = mcQuestion.options[1].id;

      await answerService.submitAnswer({
        testId: "test-1",
        questionId: mcQuestion.id,
        studentId: "student-1",
        answer: { type: "mc", selectedIds: [opt1, opt2] },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: ftQuestion.id,
        studentId: "student-1",
        answer: { type: "free_text", text: "My answer" },
      });

      const answers = await answerService.getLatestAnswers(
        "test-1",
        "student-1",
      );
      const mcAnswer = answers.find((a) => a.questionId === mcQuestion.id);
      const ftAnswer = answers.find((a) => a.questionId === ftQuestion.id);

      expect(mcAnswer?.answer).toEqual({
        type: "mc",
        selectedIds: [opt1, opt2],
      });
      expect(ftAnswer?.answer).toEqual({
        type: "free_text",
        text: "My answer",
      });
    },
  );

  dbIt("should create a new answer record for a question", async ({ db }) => {
    await insertRawTest(db, "test-1");
    await insertRawTest(db, "test-mc");
    await seedQuestion(db, "test-1", "q-1");
    const questionService = new QuestionService(db, buildTestService(db));
    const answerService = new AnswerService(
      db,
      questionService,
      buildTestService(db),
      new TestStartService(db),
    );

    const answer = await answerService.submitAnswer({
      testId: "test-1",
      questionId: "q-1",
      studentId: "student-1",
      answer: { type: "free_text", text: "My answer to question 1" },
    });

    expect(answer.id).toBeDefined();
    expect(answer.testId).toBe("test-1");
    expect(answer.questionId).toBe("q-1");
    expect(answer.studentId).toBe("student-1");
    expect(answer.answer).toEqual({
      type: "free_text",
      text: "My answer to question 1",
    });
    expect(answer.submittedAt).toBeInstanceOf(Date);
  });

  dbIt("should preserve answer history (append-only model)", async ({ db }) => {
    await insertRawTest(db, "test-1");
    await insertRawTest(db, "test-mc");
    await seedQuestion(db, "test-1", "q-1");
    const questionService = new QuestionService(db, buildTestService(db));
    const answerService = new AnswerService(
      db,
      questionService,
      buildTestService(db),
      new TestStartService(db),
    );

    const first = await answerService.submitAnswer({
      testId: "test-1",
      questionId: "q-1",
      studentId: "student-1",
      answer: { type: "free_text", text: "First attempt" },
    });

    const second = await answerService.submitAnswer({
      testId: "test-1",
      questionId: "q-1",
      studentId: "student-1",
      answer: { type: "free_text", text: "Revised answer" },
    });

    expect(first.id).not.toBe(second.id);
    expect(second.answer).toEqual({
      type: "free_text",
      text: "Revised answer",
    });
  });

  dbIt(
    "should reject a blank/whitespace-only free_text answer and store nothing",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      await expect(
        answerService.submitAnswer({
          testId: "test-1",
          questionId: "q-1",
          studentId: "student-1",
          answer: { type: "free_text", text: "   " },
        }),
      ).rejects.toThrow("Free-text answer cannot be blank.");

      const latest = await answerService.getLatestAnswers(
        "test-1",
        "student-1",
      );
      expect(latest).toHaveLength(0);
    },
  );

  dbIt(
    "should reject a duplicate submission when answer is identical to the latest",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      await seedQuestion(db, "test-1", "q-1");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "Same answer" },
      });

      await expect(
        answerService.submitAnswer({
          testId: "test-1",
          questionId: "q-1",
          studentId: "student-1",
          answer: { type: "free_text", text: "Same answer" },
        }),
      ).rejects.toThrow("Answer is unchanged");
    },
  );

  dbIt(
    "should return only the latest answer per question via getLatestAnswers",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      await seedQuestion(db, "test-1", "q-1");
      await seedQuestion(db, "test-1", "q-2");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "First" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "Second" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-2",
        studentId: "student-1",
        answer: { type: "free_text", text: "Only attempt for q2" },
      });

      const latest = await answerService.getLatestAnswers(
        "test-1",
        "student-1",
      );

      expect(latest).toHaveLength(2);
      const q1Answer = latest.find((a) => a.questionId === "q-1");
      const q2Answer = latest.find((a) => a.questionId === "q-2");
      expect(q1Answer?.answer).toEqual({ type: "free_text", text: "Second" });
      expect(q2Answer?.answer).toEqual({
        type: "free_text",
        text: "Only attempt for q2",
      });
    },
  );

  dbIt(
    "should return the latest answer per student and question across the whole test",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-2");
      await seedQuestion(db, "test-1", "q-1");
      await seedQuestion(db, "test-2", "q-9");
      const answerService = new AnswerService(
        db,
        new QuestionService(db, buildTestService(db)),
        buildTestService(db),
        new TestStartService(db),
      );
      const answer = (
        testId: string,
        questionId: string,
        studentId: string,
        text: string,
      ) =>
        answerService.submitAnswer({
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text },
        });

      await answer("test-1", "q-1", "student-1", "First");
      await answer("test-1", "q-1", "student-1", "Second");
      await answer("test-1", "q-1", "student-2", "Other student");
      await answer("test-2", "q-9", "student-1", "Another test");

      const latest = await answerService.getLatestAnswersForTest("test-1");

      expect(latest.map((a) => [a.studentId, a.answer]).sort()).toEqual([
        ["student-1", { type: "free_text", text: "Second" }],
        ["student-2", { type: "free_text", text: "Other student" }],
      ]);
    },
  );

  dbIt("should return empty array when no answers exist", async ({ db }) => {
    await insertRawTest(db, "test-1");
    await insertRawTest(db, "test-mc");
    const questionService = new QuestionService(db, buildTestService(db));
    const answerService = new AnswerService(
      db,
      questionService,
      buildTestService(db),
      new TestStartService(db),
    );

    const latest = await answerService.getLatestAnswers("test-1", "student-1");
    expect(latest).toHaveLength(0);
  });
});

// ── MC answer validation ─────────────────────────────────────────────────────

describe("AnswerService - MC Answer Validation", () => {
  dbIt(
    "rejects a single_select MC answer with no selected options",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      const q = await questionService.addQuestion("test-mc", {
        title: "Q?",
        content: "Pick one.",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      });

      await expect(
        answerService.submitAnswer({
          testId: "test-mc",
          questionId: q.id,
          studentId: "student-1",
          answer: { type: "mc", selectedIds: [] },
        }),
      ).rejects.toThrow("at least one selected option");
    },
  );

  dbIt(
    "rejects a single_select MC answer with a bogus option ID",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      const q = await questionService.addQuestion("test-mc", {
        title: "Q?",
        content: "Pick one.",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      });

      await expect(
        answerService.submitAnswer({
          testId: "test-mc",
          questionId: q.id,
          studentId: "student-1",
          answer: { type: "mc", selectedIds: ["does-not-exist"] },
        }),
      ).rejects.toThrow("invalid option IDs");
    },
  );

  dbIt(
    "rejects a multi_select MC answer with no selected options",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      const q = await questionService.addQuestion("test-mc", {
        title: "Select all correct",
        content: "Pick.",
        createdBy: "admin",
        type: "multi_select",
        mcGradingStrategy: "partial",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: true },
        ],
      });

      await expect(
        answerService.submitAnswer({
          testId: "test-mc",
          questionId: q.id,
          studentId: "student-1",
          answer: { type: "mc", selectedIds: [] },
        }),
      ).rejects.toThrow("at least one selected option");
    },
  );
});

// ── Attempt counts ───────────────────────────────────────────────────────────

describe("AnswerService - Attempt Counts", () => {
  dbIt(
    "returns per-question submission counts scoped to one student",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      await seedQuestion(db, "test-1", "q-1");
      await seedQuestion(db, "test-1", "q-2");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      // student-1 submits twice on q-1, once on q-2
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "First" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "Second" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-2",
        studentId: "student-1",
        answer: { type: "free_text", text: "Only attempt for q2" },
      });

      // student-2 submits on q-1 too — must not leak into student-1's counts
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-2",
        answer: { type: "free_text", text: "Other student" },
      });

      const counts = await answerService.getAttemptCounts(
        "test-1",
        "student-1",
      );

      expect(counts.get("q-1")).toBe(2);
      expect(counts.get("q-2")).toBe(1);
    },
  );
});

// ── Answered-student counts (Step 23 / D49) ─────────────────────────────────

describe("AnswerService - Answered Student Counts", () => {
  dbIt(
    "counts a student who revised twice as one answered student, not two rows",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      await seedQuestion(db, "test-1", "q-1");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      // answer is append-only — a revision inserts a second row for the same student
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "First attempt" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "Revised attempt" },
      });

      const counts = await answerService.countAnsweredStudentsByQuestionIds([
        "q-1",
      ]);

      expect(counts.get("q-1")).toBe(1);
    },
  );

  dbIt(
    "batches counts across every requested question, scoped per question",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      await seedQuestion(db, "test-1", "q-1");
      await seedQuestion(db, "test-1", "q-2");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      // q-1: two distinct students answer (one of them twice)
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "First" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-1",
        answer: { type: "free_text", text: "Revised" },
      });
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-1",
        studentId: "student-2",
        answer: { type: "free_text", text: "Other student" },
      });
      // q-2: one student answers, q-3 requested but never answered
      await answerService.submitAnswer({
        testId: "test-1",
        questionId: "q-2",
        studentId: "student-1",
        answer: { type: "free_text", text: "Only attempt for q2" },
      });

      const counts = await answerService.countAnsweredStudentsByQuestionIds([
        "q-1",
        "q-2",
        "q-3",
      ]);

      expect(counts.get("q-1")).toBe(2);
      expect(counts.get("q-2")).toBe(1);
      expect(counts.has("q-3")).toBe(false);
    },
  );

  dbIt(
    "counts only students who handed in when asked, so the count cannot pass the hand-in total",
    async ({ db }) => {
      await insertRawTest(db, "test-1");
      await insertRawTest(db, "test-mc");
      await seedQuestion(db, "test-1", "q-1");
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      // Three students answer; one has not handed in, one hand-in was replaced
      for (const studentId of ["student-1", "student-2", "student-3"]) {
        await answerService.submitAnswer({
          testId: "test-1",
          questionId: "q-1",
          studentId,
          answer: { type: "free_text", text: `Answer from ${studentId}` },
        });
      }
      const handIn = (studentId: string, deletedAt: Date | null) => ({
        id: `sub-${studentId}`,
        testId: "test-1",
        studentId,
        submittedAt: new Date(),
        deletedAt,
        releasedAt: null,
        releasedBy: null,
      });
      await db
        .collection("test_submission")
        .insertMany([
          handIn("student-1", null),
          handIn("student-2", new Date()),
        ]);

      const handedIn = await answerService.countAnsweredStudentsByQuestionIds(
        ["q-1"],
        { handedInOnly: true },
      );
      const everyone = await answerService.countAnsweredStudentsByQuestionIds([
        "q-1",
      ]);

      expect(handedIn.get("q-1")).toBe(1);
      expect(everyone.get("q-1")).toBe(3);
    },
  );

  dbIt("returns an empty map for an empty question id list", async ({ db }) => {
    await insertRawTest(db, "test-1");
    await insertRawTest(db, "test-mc");
    const questionService = new QuestionService(db, buildTestService(db));
    const answerService = new AnswerService(
      db,
      questionService,
      buildTestService(db),
      new TestStartService(db),
    );

    const counts = await answerService.countAnsweredStudentsByQuestionIds([]);

    expect(counts.size).toBe(0);
  });
});

// ── Missing test or foreign question ─────────────────────────────────────────

describe("AnswerService - Missing Test", () => {
  dbIt(
    "rejects submitAnswer for a test that doesn't exist and persists nothing",
    async ({ db }) => {
      const questionService = new QuestionService(db, buildTestService(db));
      const answerService = new AnswerService(
        db,
        questionService,
        buildTestService(db),
        new TestStartService(db),
      );

      await expect(
        answerService.submitAnswer({
          testId: "no-such-test",
          questionId: "q-1",
          studentId: "student-1",
          answer: { type: "free_text", text: "hello" },
        }),
      ).rejects.toThrow("Test not found");

      const latest = await answerService.getLatestAnswers(
        "no-such-test",
        "student-1",
      );
      expect(latest).toHaveLength(0);
    },
  );
});

describe("AnswerService - Question From Another Test", () => {
  const foreignQuestionAnswers: [string, StudentAnswer][] = [
    ["free-text", { type: "free_text", text: "hello" }],
    ["image", { type: "image", mediaKeys: ["answers/student-1/photo.png"] }],
  ];

  for (const [label, answer] of foreignQuestionAnswers) {
    dbIt(
      `rejects a ${label} answer naming another test's question and persists nothing`,
      async ({ db }) => {
        await insertRawTest(db, "test-1");
        await insertRawTest(db, "test-2");
        await seedQuestion(db, "test-2", "q-of-test-2");
        const questionService = new QuestionService(db, buildTestService(db));
        const answerService = new AnswerService(
          db,
          questionService,
          buildTestService(db),
          new TestStartService(db),
        );

        await expect(
          answerService.submitAnswer({
            testId: "test-1",
            questionId: "q-of-test-2",
            studentId: "student-1",
            answer,
          }),
        ).rejects.toThrow("Question not found");

        expect(
          await db.collection<AnswerDocument>("answer").countDocuments({}),
        ).toBe(0);
      },
    );
  }
});
