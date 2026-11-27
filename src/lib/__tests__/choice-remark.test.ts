/** biome-ignore-all lint/style/noNonNullAssertion: this is for test */
import type { Db } from "mongodb";
import type { AnswerDocument } from "src/lib/answer-service";
import { ChoiceRemarkService } from "src/lib/choice-remark";
import type { GradeDocument } from "src/lib/grade-service";
import { tracedService } from "src/lib/observability/traced-service";
import type {
  MultiSelectQuestion,
  SingleSelectQuestion,
} from "src/lib/question-service";
import type { RedoRequestDocument } from "src/lib/redo-request-service";
import type { TestSubmissionDocument } from "src/lib/test-submission-service";
import {
  buildCoreServices,
  type CoreServices,
} from "src/tests/build-core-services";
import { withTestDb } from "src/tests/create-test-db";
import { insertRawCourses } from "src/tests/raw-enrollment-seeds";
import { describe, expect, it } from "vitest";

const dbIt = withTestDb(it);

interface Harness {
  services: CoreServices;
  remark: ChoiceRemarkService;
  testId: string;
}

/** A course with one test, and the re-mark service wired to real services. */
async function setUp(
  db: Db,
  testOptions: { isPractice?: boolean } = {},
): Promise<Harness> {
  await insertRawCourses(db, ["course-1"]);
  const services = buildCoreServices(db);
  const test = await services.testService.createTest("course-1", {
    title: "T",
    description: "",
    createdBy: "admin",
    ...testOptions,
  });
  const remark = new ChoiceRemarkService(
    db,
    services.questionService,
    services.gradeService,
    services.testService,
  );
  return { services, remark, testId: test.id };
}

/** Hands the student in. */
async function handIn(db: Db, testId: string, studentId: string) {
  await db.collection<TestSubmissionDocument>("test_submission").insertOne({
    id: `sub-${studentId}`,
    testId,
    studentId,
    submittedAt: new Date(),
    deletedAt: null,
    releasedAt: null,
    releasedBy: null,
  });
}

/** Saves a choice answer for the student. */
async function pick(
  db: Db,
  testId: string,
  questionId: string,
  studentId: string,
  selectedIds: string[],
) {
  await db.collection<AnswerDocument>("answer").insertOne({
    id: `ans-${studentId}-${questionId}`,
    testId,
    questionId,
    studentId,
    answer: { type: "mc", selectedIds },
    submittedAt: new Date(),
  });
}

/** The student's grade row for the question, if any. */
async function gradeOf(
  db: Db,
  testId: string,
  questionId: string,
  studentId: string,
) {
  return db
    .collection<GradeDocument>("grade")
    .findOne({ testId, questionId, studentId });
}

describe("ChoiceRemarkService - Integration Tests", () => {
  dbIt(
    "re-scores a handed-in answer from the new key and replaces a hand-set score while keeping its feedback",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;

      // Given a student who picked B, hand-scored 100 by a teacher with feedback
      await handIn(db, testId, "s1");
      await pick(db, testId, question.id, "s1", [question.options[1].id]);
      await services.gradeService.gradeQuestion({
        testId,
        questionId: question.id,
        studentId: "s1",
        score: 100,
        feedback: "Accepted B",
        gradedBy: "teacher",
      });

      // When the question is re-marked against its key (A)
      const result = await remark.remarkQuestion(testId, question.id);

      // Then B scores 0, the feedback stays, and the row is marked by the system
      expect(result).toEqual({ remarked: 1 });
      expect(await gradeOf(db, testId, question.id, "s1")).toMatchObject({
        score: 0,
        feedback: "Accepted B",
        updatedBy: "system",
      });
    },
  );

  dbIt(
    "writes no row for a student still writing or for a hand-in with no answer",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;

      // Given one student who answered but never handed in, and one who handed in blank
      await pick(db, testId, question.id, "writing", [question.options[0].id]);
      await handIn(db, testId, "blank");

      // When the question is re-marked
      const result = await remark.remarkQuestion(testId, question.id);

      // Then neither gets a grade row
      expect(result).toEqual({ remarked: 0 });
      expect(await gradeOf(db, testId, question.id, "writing")).toBeNull();
      expect(await gradeOf(db, testId, question.id, "blank")).toBeNull();
    },
  );

  dbIt(
    "leaves the grade row of a soft-deleted hand-in as it was",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;

      // Given a student who picked B, scored 100 by a teacher, whose hand-in was then deleted
      await handIn(db, testId, "s1");
      await db
        .collection<TestSubmissionDocument>("test_submission")
        .updateOne(
          { testId, studentId: "s1" },
          { $set: { deletedAt: new Date() } },
        );
      await pick(db, testId, question.id, "s1", [question.options[1].id]);
      await services.gradeService.gradeQuestion({
        testId,
        questionId: question.id,
        studentId: "s1",
        score: 100,
        feedback: "Accepted B",
        gradedBy: "teacher",
      });

      // When the question is re-marked against its key (A)
      const result = await remark.remarkQuestion(testId, question.id);

      // Then nothing is written and the teacher's row stays
      expect(result).toEqual({ remarked: 0 });
      expect(await gradeOf(db, testId, question.id, "s1")).toMatchObject({
        score: 100,
        gradedBy: "teacher",
        updatedBy: null,
      });
    },
  );

  dbIt("writes nothing on a practice test", async ({ db }) => {
    const { services, remark, testId } = await setUp(db, { isPractice: true });
    const question = (await services.questionService.addQuestion(testId, {
      title: "Q",
      content: "C",
      createdBy: "admin",
      type: "single_select",
      options: [
        { text: "A", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
    })) as SingleSelectQuestion;

    // Given a handed-in answer on a practice test, which hand-in never grades
    await handIn(db, testId, "s1");
    await pick(db, testId, question.id, "s1", [question.options[0].id]);

    // When the question is re-marked
    const result = await remark.remarkQuestion(testId, question.id);

    // Then no grade row appears
    expect(result).toEqual({ remarked: 0 });
    expect(await gradeOf(db, testId, question.id, "s1")).toBeNull();
  });

  dbIt(
    "writes nothing for a question that is no longer a choice question",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;
      await handIn(db, testId, "s1");
      await pick(db, testId, question.id, "s1", [question.options[0].id]);

      // Given the teacher turned it into a written question after the answer was saved
      await services.questionService.updateQuestion(
        testId,
        question.id,
        { type: "free_text" },
        "admin",
      );

      // When the question is re-marked
      const result = await remark.remarkQuestion(testId, question.id);

      // Then the old choice answer is not scored
      expect(result).toEqual({ remarked: 0 });
      expect(await gradeOf(db, testId, question.id, "s1")).toBeNull();
    },
  );

  dbIt(
    "counts an option the student picked and the teacher then removed as a wrong pick under partial credit",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "multi_select",
        mcGradingStrategy: "partial",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: true },
          { text: "C", isCorrect: false },
        ],
      })) as MultiSelectQuestion;
      const [optionA, optionB, optionC] = question.options;

      // Given a student who picked A and C
      await handIn(db, testId, "s1");
      await pick(db, testId, question.id, "s1", [optionA.id, optionC.id]);

      // When the teacher removes C and the question is re-marked
      await services.questionService.updateQuestion(
        testId,
        question.id,
        {
          options: [
            { id: optionA.id, text: "A", isCorrect: true },
            { id: optionB.id, text: "B", isCorrect: true },
          ],
        },
        "admin",
      );
      await remark.remarkQuestion(testId, question.id);

      // Then the gone pick deducts like any wrong pick: 1 right, 1 wrong of 2 correct is 0
      expect(await gradeOf(db, testId, question.id, "s1")).toMatchObject({
        score: 0,
      });
    },
  );

  dbIt(
    "scores the student's newest answer when they answered the question twice",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;
      await handIn(db, testId, "s1");

      // Given an older answer B and a newer answer A
      await db.collection<AnswerDocument>("answer").insertMany([
        {
          id: "old",
          testId,
          questionId: question.id,
          studentId: "s1",
          answer: { type: "mc", selectedIds: [question.options[1].id] },
          submittedAt: new Date("2026-01-01T00:00:00Z"),
        },
        {
          id: "new",
          testId,
          questionId: question.id,
          studentId: "s1",
          answer: { type: "mc", selectedIds: [question.options[0].id] },
          submittedAt: new Date("2026-01-02T00:00:00Z"),
        },
      ]);

      // When the question is re-marked
      const result = await remark.remarkQuestion(testId, question.id);

      // Then one row is written and it scores the newer answer
      expect(result).toEqual({ remarked: 1 });
      expect(await gradeOf(db, testId, question.id, "s1")).toMatchObject({
        score: 100,
      });
    },
  );

  dbIt(
    "stores a number score when the grade service is the traced one the app uses",
    async ({ db }) => {
      const { services, testId } = await setUp(db);
      // The app wraps every service in tracedService, which makes each method return a Promise
      const remark = new ChoiceRemarkService(
        db,
        services.questionService,
        tracedService(services.gradeService, "grade"),
        services.testService,
      );
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;
      await handIn(db, testId, "s1");
      await pick(db, testId, question.id, "s1", [question.options[0].id]);

      // When the question is re-marked
      await remark.remarkQuestion(testId, question.id);

      // Then the stored score is the number 100, not a Promise
      expect(await gradeOf(db, testId, question.id, "s1")).toMatchObject({
        score: 100,
      });
    },
  );

  dbIt(
    "keeps the grade of a student whose redo is open even when she saved a newer answer",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;

      // Given a graded hand-in whose student reopened the test and saved a new pick, and a classmate with no redo
      await handIn(db, testId, "redo");
      await handIn(db, testId, "plain");
      await db.collection<RedoRequestDocument>("redo_request").insertOne({
        id: "redo-1",
        testId,
        studentId: "redo",
        requestedBy: "admin",
        requestedAt: new Date(),
        resolvedAt: null,
      });
      await pick(db, testId, question.id, "redo", [question.options[0].id]);
      await pick(db, testId, question.id, "plain", [question.options[0].id]);
      await services.gradeService.gradeQuestion({
        testId,
        questionId: question.id,
        studentId: "redo",
        score: 0,
        feedback: "Kept",
        gradedBy: "teacher",
      });

      // When the question is re-marked
      const result = await remark.remarkQuestion(testId, question.id);

      // Then only the classmate is scored and the redo student's kept grade is untouched
      expect(result).toEqual({ remarked: 1 });
      expect(await gradeOf(db, testId, question.id, "redo")).toMatchObject({
        score: 0,
        feedback: "Kept",
        gradedBy: "teacher",
        updatedBy: null,
      });
      expect(await gradeOf(db, testId, question.id, "plain")).toMatchObject({
        score: 100,
      });
    },
  );

  dbIt(
    "gives each handed-in student their own score while keeping their own feedback and solution",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      })) as SingleSelectQuestion;
      const [optionA, optionB] = question.options;

      // Given three handed-in students: a right pick, a wrong pick, and a wrong pick the teacher scored 100 with her own prose
      for (const studentId of ["right", "wrong", "hand-set"]) {
        await handIn(db, testId, studentId);
      }
      await pick(db, testId, question.id, "right", [optionA.id]);
      await pick(db, testId, question.id, "wrong", [optionB.id]);
      await pick(db, testId, question.id, "hand-set", [optionB.id]);
      await services.gradeService.gradeQuestion({
        testId,
        questionId: question.id,
        studentId: "hand-set",
        score: 100,
        feedback: "Accepted B",
        solution: "B works here",
        gradedBy: "teacher",
      });
      await services.gradeService.gradeQuestion({
        testId,
        questionId: question.id,
        studentId: "wrong",
        score: 0,
        feedback: "Not B",
        gradedBy: "teacher",
      });

      // When the question is re-marked
      const result = await remark.remarkQuestion(testId, question.id);

      // Then each row carries its own score, feedback and solution
      expect(result).toEqual({ remarked: 3 });
      expect(await gradeOf(db, testId, question.id, "right")).toMatchObject({
        score: 100,
        feedback: "",
        solution: null,
      });
      expect(await gradeOf(db, testId, question.id, "wrong")).toMatchObject({
        score: 0,
        feedback: "Not B",
        solution: null,
      });
      expect(await gradeOf(db, testId, question.id, "hand-set")).toMatchObject({
        score: 0,
        feedback: "Accepted B",
        solution: "B works here",
      });
    },
  );

  dbIt(
    "scores a partly right all-or-nothing answer 0 and an exact one 100, as hand-in marking does",
    async ({ db }) => {
      const { services, remark, testId } = await setUp(db);
      const question = (await services.questionService.addQuestion(testId, {
        title: "Q",
        content: "C",
        createdBy: "admin",
        type: "multi_select",
        mcGradingStrategy: "all_or_nothing",
        options: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: true },
          { text: "C", isCorrect: false },
        ],
      })) as MultiSelectQuestion;
      const [optionA, optionB] = question.options;

      // Given a handed-in student with only A of the two right options and one with both
      for (const studentId of ["partly", "exact"]) {
        await handIn(db, testId, studentId);
      }
      await pick(db, testId, question.id, "partly", [optionA.id]);
      await pick(db, testId, question.id, "exact", [optionA.id, optionB.id]);
      // And two students who gave the same answers and are marked the first-marking way
      await pick(db, testId, question.id, "partly-first", [optionA.id]);
      await pick(db, testId, question.id, "exact-first", [
        optionA.id,
        optionB.id,
      ]);
      await services.gradeService.autoGradeTest(testId, "partly-first");
      await services.gradeService.autoGradeTest(testId, "exact-first");

      // When the question is re-marked
      await remark.remarkQuestion(testId, question.id);

      // Then each re-marked score equals its first-marked twin's
      const score = async (studentId: string) =>
        (await gradeOf(db, testId, question.id, studentId))?.score;
      expect(await score("partly")).toBe(await score("partly-first"));
      expect(await score("exact")).toBe(await score("exact-first"));
      expect(await score("partly")).toBe(0);
      expect(await score("exact")).toBe(100);
    },
  );
});
