import { type Db, MongoClient } from "mongodb";
import type { AnswerDocument } from "src/lib/answer-service";
import type { CourseDocument } from "src/lib/course-service";
import type { EnrollmentDocument } from "src/lib/enrollment-service";
import type { GradeDocument } from "src/lib/grade-service";
import {
  GradingCountService,
  type PairGradingResult,
} from "src/lib/grading-count-service";
import type { QuestionDocument } from "src/lib/question-service";
import type { RedoRequestDocument } from "src/lib/redo-request-service";
import { type StudentDocument, toStudent } from "src/lib/student-service";
import type { TestDocument } from "src/lib/test-service";
import type { TestStartDocument } from "src/lib/test-start-service";
import { TestStatus } from "src/lib/test-status-service";
import type { TestSubmissionDocument } from "src/lib/test-submission-service";
import { readTestSubmissions } from "src/lib/test-submissions-read";
import { buildCoreServices } from "src/tests/build-core-services";
import { TEST_SCHOOL_ID, withTestDb } from "src/tests/create-test-db";
import { describe, expect, it } from "vitest";

const dbIt = withTestDb(it);

const MINUTE = 60_000;

/** Raw inserts: they let a case fix timestamps and scores that the services would not. */
function seeds(db: Db) {
  const id = () => crypto.randomUUID();
  return {
    async course() {
      const doc: CourseDocument = {
        id: id(),
        title: "Course",
        description: "",
        createdAt: new Date(),
        createdBy: "seed",
        updatedAt: null,
        updatedBy: null,
        materials: [],
        inviteToken: null,
        schoolId: TEST_SCHOOL_ID,
      };
      await db.collection<CourseDocument>("course").insertOne(doc);
      return doc.id;
    },
    async student(courseId: string, name: string) {
      const doc: StudentDocument = {
        id: id(),
        authUserId: `auth-${id()}`,
        username: `u-${name.toLowerCase()}`,
        name,
        createdAt: new Date(),
        createdBy: "seed",
        updatedAt: null,
        updatedBy: null,
        schoolIds: [TEST_SCHOOL_ID],
      };
      await db.collection<StudentDocument>("student").insertOne(doc);
      await db.collection<EnrollmentDocument>("enrollment").insertOne({
        id: id(),
        courseId,
        studentId: doc.id,
        enrolledAt: new Date(),
        createdBy: "seed",
        updatedAt: null,
        updatedBy: null,
      });
      return doc;
    },
    async test(courseId: string, overrides: Partial<TestDocument> = {}) {
      const doc: TestDocument = {
        id: id(),
        courseId,
        title: "Test",
        description: "",
        showCorrectAnswerAfterSubmit: false,
        showGradeAfterSubmit: false,
        answerRevealMode: "plain",
        timeLimitMinutes: null,
        isPractice: false,
        correctAnswersReleasedAt: null,
        gradesReleasedAt: null,
        createdAt: new Date(),
        createdBy: "seed",
        updatedAt: null,
        updatedBy: null,
        deletedAt: null,
        deletedBy: null,
        schoolId: TEST_SCHOOL_ID,
        ...overrides,
      };
      await db.collection<TestDocument>("test").insertOne(doc);
      return doc;
    },
    async question(
      testId: string,
      order: number,
      type: QuestionDocument["type"],
      overrides: Partial<QuestionDocument> = {},
    ) {
      const doc: QuestionDocument = {
        id: id(),
        testId,
        title: `Q${order}`,
        content: `Q${order}`,
        order,
        createdAt: new Date(),
        createdBy: "seed",
        updatedAt: null,
        updatedBy: null,
        type,
        options:
          type === "single_select" || type === "multi_select"
            ? [
                { id: id(), text: "Right", isCorrect: true },
                { id: id(), text: "Wrong", isCorrect: false },
              ]
            : null,
        weight: 1,
        mcGradingStrategy: null,
        explanation: null,
        referenceAnswer: null,
        answerRevealMode: null,
        media: [],
        deletedAt: null,
        deletedBy: null,
        ...overrides,
      };
      await db.collection<QuestionDocument>("question").insertOne(doc);
      return doc;
    },
    async answer(
      testId: string,
      question: Pick<QuestionDocument, "id" | "type">,
      studentId: string,
      submittedAt = new Date(),
    ) {
      const answer: AnswerDocument["answer"] =
        question.type === "free_text"
          ? { type: "free_text", text: "x" }
          : question.type === "image_answer"
            ? { type: "image", mediaKeys: [] }
            : { type: "mc", selectedIds: [] };
      await db.collection<AnswerDocument>("answer").insertOne({
        id: id(),
        testId,
        questionId: question.id,
        studentId,
        answer,
        submittedAt,
      });
    },
    async handIn(
      testId: string,
      studentId: string,
      minutesAgo: number,
      overrides: Partial<TestSubmissionDocument> = {},
    ) {
      await db.collection<TestSubmissionDocument>("test_submission").insertOne({
        id: id(),
        testId,
        studentId,
        submittedAt: new Date(Date.now() - minutesAgo * MINUTE),
        deletedAt: null,
        releasedAt: null,
        releasedBy: null,
        ...overrides,
      });
    },
    async grade(
      testId: string,
      questionId: string,
      studentId: string,
      score: number,
      gradedAt = new Date(),
    ) {
      await db.collection<GradeDocument>("grade").insertOne({
        id: id(),
        testId,
        questionId,
        studentId,
        score,
        feedback: "",
        solution: null,
        gradedAt,
        gradedBy: "seed",
        updatedAt: null,
        updatedBy: null,
      });
    },
    async redo(testId: string, studentId: string) {
      await db.collection<RedoRequestDocument>("redo_request").insertOne({
        id: id(),
        testId,
        studentId,
        requestedBy: "seed",
        requestedAt: new Date(),
        resolvedAt: null,
      });
    },
    async start(testId: string, studentId: string, minutesAgo = 0) {
      const startedAt = new Date(Date.now() - minutesAgo * MINUTE);
      await db.collection<TestStartDocument>("test_start").insertOne({
        id: id(),
        testId,
        studentId,
        startedAt,
        createdAt: startedAt,
        createdBy: studentId,
        deletedAt: null,
        deletedBy: null,
      });
    },
  };
}

/** Runs the read the way the page does: the school's pairs, then the test's own reads. */
async function read(
  db: Db,
  test: TestDocument,
  studentDocs: StudentDocument[],
  releasableStudentIds: ReadonlySet<string> = new Set(),
) {
  const now = new Date();
  const { pairs } = await new GradingCountService(db, TEST_SCHOOL_ID).getCounts(
    now,
  );
  const questions = await db
    .collection<QuestionDocument>("question")
    .find({ testId: test.id, deletedAt: null })
    .sort({ order: 1, id: 1 })
    .toArray();
  return readTestSubmissions({
    db,
    test,
    questions,
    students: studentDocs.map(toStudent),
    pairs,
    releasableStudentIds,
    now,
  });
}

describe("readTestSubmissions", () => {
  dbIt(
    "orders a test with no questions by name whichever order the students enrolled in, even when only some have a stored hand-in",
    async ({ db }) => {
      // Given the same three students enrolled in every possible order: Cam and Ann have a stored hand-in, Bob has none, and the test has no questions
      const seed = seeds(db);
      const handedInMinutesAgo: Record<string, number | undefined> = {
        Ann: 5,
        Bob: undefined,
        Cam: 10,
      };
      const enrolments = [
        ["Ann", "Bob", "Cam"],
        ["Ann", "Cam", "Bob"],
        ["Bob", "Ann", "Cam"],
        ["Bob", "Cam", "Ann"],
        ["Cam", "Ann", "Bob"],
        ["Cam", "Bob", "Ann"],
      ];

      // When the table is read for each enrolment order
      const orders: string[][] = [];
      for (const names of enrolments) {
        const courseId = await seed.course();
        const test = await seed.test(courseId);
        const students: StudentDocument[] = [];
        for (const name of names) {
          const student = await seed.student(courseId, name);
          students.push(student);
          const minutesAgo = handedInMinutesAgo[name];
          if (minutesAgo !== undefined) {
            await seed.handIn(test.id, student.id, minutesAgo);
          }
        }
        const { rows } = await read(db, test, students);
        orders.push(rows.map((r) => r.name));
      }

      // Then every read lists them by name
      for (const order of orders) expect(order).toEqual(["Ann", "Bob", "Cam"]);
    },
  );

  dbIt(
    "lists every enrolled student with status, note, choice score, hand-graded count, total, what the student sees and the action, oldest hand-in first inside Waiting",
    async ({ db }) => {
      // Given a test with 2 choice, 2 written and 1 photo question, no grade or answer shown
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const [c1, c2, w1, w2, photo] = [
        await seed.question(test.id, 1, "single_select"),
        await seed.question(test.id, 2, "single_select"),
        await seed.question(test.id, 3, "free_text"),
        await seed.question(test.id, 4, "free_text"),
        await seed.question(test.id, 5, "image_answer"),
      ];
      const all = [c1, c2, w1, w2, photo];
      const ann = await seed.student(courseId, "Ann");
      const bao = await seed.student(courseId, "Bao");
      const cam = await seed.student(courseId, "Cam");
      const dan = await seed.student(courseId, "Dan");
      const eve = await seed.student(courseId, "Eve");
      const zed = await seed.student(courseId, "Zed");

      // And Ann waits on her photo answer, Bao is fully graded, Zed waits and handed in earlier
      for (const q of all) await seed.answer(test.id, q, ann.id);
      await seed.handIn(test.id, ann.id, 5);
      await seed.grade(test.id, c1.id, ann.id, 100);
      await seed.grade(test.id, c2.id, ann.id, 50);
      await seed.grade(test.id, w1.id, ann.id, 70);
      await seed.grade(test.id, w2.id, ann.id, 90);
      for (const q of all) await seed.answer(test.id, q, bao.id);
      await seed.handIn(test.id, bao.id, 10);
      for (const [q, score] of [
        [c1, 100],
        [c2, 100],
        [w1, 80],
        [w2, 60],
        [photo, 40],
      ] as const) {
        await seed.grade(test.id, q.id, bao.id, score);
      }
      for (const q of all) await seed.answer(test.id, q, zed.id);
      await seed.handIn(test.id, zed.id, 20);

      // And Cam is still writing, Dan and Eve have not started
      await seed.start(test.id, cam.id);
      await seed.answer(test.id, w1, cam.id);
      await seed.answer(test.id, w2, cam.id);

      // When the Submissions table is read
      const { rows } = await read(db, test, [ann, bao, cam, dan, eve, zed]);

      // Then the rows run Waiting (oldest first), Graded, Still writing, Not started
      expect(rows.map((r) => `${r.name}:${r.status}`)).toEqual([
        "Zed:waiting",
        "Ann:waiting",
        "Bao:graded",
        "Cam:writing",
        "Dan:notStarted",
        "Eve:notStarted",
      ]);
      const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
      expect(byName.Ann).toMatchObject({
        username: "u-ann",
        note: "Submitted today",
        choice: "1.5 / 2",
        handGraded: "2 of 3 graded",
        total: "—",
        studentsSee: "Nothing yet",
        action: "grade",
      });
      expect(byName.Zed).toMatchObject({
        choice: "0 / 2",
        handGraded: "0 of 3 graded",
      });
      expect(byName.Bao).toMatchObject({
        note: "Submitted today",
        choice: "2 / 2",
        handGraded: "3 of 3 graded",
        total: "76/100",
        studentsSee: "Nothing yet",
        action: "review",
      });
      expect(byName.Cam).toMatchObject({
        note: "2 of 5 answered",
        choice: "—",
        handGraded: "—",
        total: "—",
        studentsSee: "—",
        action: null,
      });
      expect(byName.Dan).toMatchObject({
        note: "",
        choice: "—",
        total: "—",
        studentsSee: "—",
        action: null,
      });
    },
  );

  dbIt(
    "shows the same Total as GradeService.getAverageScore for fully graded students, weights and a blank answer included",
    async ({ db }) => {
      // Given weighted questions, one student who answered all and one who left a choice question blank
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const heavy = await seed.question(test.id, 1, "single_select", {
        weight: 3,
      });
      const light = await seed.question(test.id, 2, "free_text", { weight: 1 });
      const photo = await seed.question(test.id, 3, "image_answer", {
        weight: 2,
      });
      const full = await seed.student(courseId, "Full");
      const gap = await seed.student(courseId, "Gap");
      for (const q of [heavy, light, photo]) {
        await seed.answer(test.id, q, full.id);
      }
      await seed.handIn(test.id, full.id, 5);
      await seed.grade(test.id, heavy.id, full.id, 100);
      await seed.grade(test.id, light.id, full.id, 33);
      await seed.grade(test.id, photo.id, full.id, 71);
      for (const q of [light, photo]) await seed.answer(test.id, q, gap.id);
      await seed.handIn(test.id, gap.id, 5);
      await seed.grade(test.id, light.id, gap.id, 90);
      await seed.grade(test.id, photo.id, gap.id, 45);

      // When the table is read
      const { rows } = await read(db, test, [full, gap]);

      // Then each Total is the number getAverageScore gives that student
      const { gradeService } = buildCoreServices(db);
      for (const student of [full, gap]) {
        const average = await gradeService.getAverageScore(test.id, student.id);
        expect(average).not.toBeNull();
        expect(rows.find((r) => r.studentId === student.id)?.total).toBe(
          `${average}/100`,
        );
      }
    },
  );

  dbIt(
    "keeps Total equal to getAverageScore on a half-point mean, repeated grade rows, a deleted question's grade and questions with no or zero weight",
    async ({ db }) => {
      // Given weights 1, 2, none and 0 (total 4), and a deleted question that still has stored grades
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const one = await seed.question(test.id, 1, "single_select", {
        weight: 1,
      });
      const two = await seed.question(test.id, 2, "free_text", { weight: 2 });
      const unset = await seed.question(test.id, 3, "image_answer", {
        weight: undefined as unknown as number,
      });
      const zero = await seed.question(test.id, 4, "free_text", { weight: 0 });
      const deleted = await seed.question(test.id, 5, "single_select", {
        deletedAt: new Date(),
        deletedBy: "seed",
      });
      const live = [one, two, unset, zero];
      const half = await seed.student(courseId, "Half");
      const repeated = await seed.student(courseId, "Repeated");
      const stale = await seed.student(courseId, "Stale");
      for (const student of [half, repeated, stale]) {
        for (const q of live) await seed.answer(test.id, q, student.id);
        await seed.handIn(test.id, student.id, 5);
      }
      const later = (minutes: number) =>
        new Date(Date.now() + minutes * MINUTE);

      // And Half's weighted mean is 202 / 4 = 50.5
      const scores: [string, number][] = [
        [one.id, 100],
        [two.id, 50],
        [unset.id, 2],
        [zero.id, 90],
      ];
      for (const [questionId, score] of scores) {
        await seed.grade(test.id, questionId, half.id, score, later(1));
      }
      // And Repeated has two grade rows for question 1, the older one higher
      await seed.grade(test.id, one.id, repeated.id, 100, later(1));
      await seed.grade(test.id, one.id, repeated.id, 21, later(2));
      for (const q of [two, unset, zero]) {
        await seed.grade(test.id, q.id, repeated.id, 61, later(1));
      }
      // And Stale has a grade left on the deleted question
      for (const q of live)
        await seed.grade(test.id, q.id, stale.id, 33, later(1));
      await seed.grade(test.id, deleted.id, stale.id, 100, later(1));

      // When the table is read
      const { rows } = await read(db, test, [half, repeated, stale]);

      // Then each Total is the number getAverageScore gives, and the half point rounds up
      const { gradeService } = buildCoreServices(db);
      for (const student of [half, repeated, stale]) {
        const average = await gradeService.getAverageScore(test.id, student.id);
        expect(average).not.toBeNull();
        expect(rows.find((r) => r.studentId === student.id)?.total).toBe(
          `${average}/100`,
        );
      }
      expect(rows.find((r) => r.studentId === half.id)?.total).toBe("51/100");
    },
  );

  dbIt(
    "reads a written answer saved after its grade as waiting in the row, the Written & photo cell and the By question strip alike",
    async ({ db }) => {
      // Given a handed-in student whose written answer was graded, then changed and handed in again
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const written = await seed.question(test.id, 1, "free_text");
      const ann = await seed.student(courseId, "Ann");
      await seed.grade(
        test.id,
        written.id,
        ann.id,
        80,
        new Date(Date.now() - 30 * MINUTE),
      );
      await seed.answer(test.id, written, ann.id);
      await seed.handIn(test.id, ann.id, 5);

      // When the table is read
      const { rows, byQuestion } = await read(db, test, [ann]);

      // Then every place agrees the answer still waits
      expect(rows[0]).toMatchObject({
        status: "waiting",
        handGraded: "0 of 1 graded",
        action: "grade",
      });
      expect(byQuestion.questions[0]).toMatchObject({
        state: "waiting",
        waiting: 1,
        graded: 0,
      });
      expect(byQuestion.waitingTotal).toBe(1);
    },
  );

  dbIt("sends the same few reads for 5 students as for 35", async ({ db }) => {
    // Given two classes of different size on a test with one question of each kind
    const seed = seeds(db);
    const seedClass = async (size: number) => {
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const questions = [
        await seed.question(test.id, 1, "single_select"),
        await seed.question(test.id, 2, "free_text"),
        await seed.question(test.id, 3, "image_answer"),
      ];
      const students: StudentDocument[] = [];
      for (let i = 0; i < size; i++) {
        const student = await seed.student(courseId, `S${i}`);
        students.push(student);
        for (const q of questions) await seed.answer(test.id, q, student.id);
        await seed.handIn(test.id, student.id, 5);
        await seed.grade(test.id, questions[0].id, student.id, 100);
      }
      return { test, students };
    };
    const small = await seedClass(5);
    const large = await seedClass(35);

    // When each class is read through a client that counts the commands it sends
    const monitored = new MongoClient(
      process.env.MONGODB_URI ?? "mongodb://localhost:27017",
      { monitorCommands: true },
    );
    await monitored.connect();
    const commandsFor = async (cls: typeof small) => {
      const { pairs } = await new GradingCountService(
        db,
        TEST_SCHOOL_ID,
      ).getCounts();
      const questions = await db
        .collection<QuestionDocument>("question")
        .find({ testId: cls.test.id, deletedAt: null })
        .toArray();
      const started: string[] = [];
      // getMore only pages a big result; each query sends one find or aggregate
      monitored.on("commandStarted", (e) => {
        if (e.commandName !== "getMore") started.push(e.commandName);
      });
      const { rows } = await readTestSubmissions({
        db: monitored.db(db.databaseName),
        test: cls.test,
        questions,
        students: cls.students.map(toStudent),
        pairs,
        releasableStudentIds: new Set(),
        now: new Date(),
      });
      monitored.removeAllListeners("commandStarted");
      return { started, rowCount: rows.length };
    };
    let smallRead: Awaited<ReturnType<typeof commandsFor>>;
    let largeRead: Awaited<ReturnType<typeof commandsFor>>;
    try {
      smallRead = await commandsFor(small);
      largeRead = await commandsFor(large);
    } finally {
      await monitored.close();
    }

    // Then both send the same commands, and only a handful
    expect(smallRead.rowCount).toBe(5);
    expect(largeRead.rowCount).toBe(35);
    expect(largeRead.started).toEqual(smallRead.started);
    expect(smallRead.started.length).toBeLessThanOrEqual(3);
  });

  dbIt(
    "reads a practice hand-in as Submitted with no score, no action and Answers as they go",
    async ({ db }) => {
      // Given a practice test with a hand-in
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId, { isPractice: true });
      const choice = await seed.question(test.id, 1, "single_select");
      const written = await seed.question(test.id, 2, "free_text");
      const pat = await seed.student(courseId, "Pat");
      for (const q of [choice, written]) await seed.answer(test.id, q, pat.id);
      await seed.handIn(test.id, pat.id, 5);
      await seed.grade(test.id, choice.id, pat.id, 100);

      // When the table is read
      const { rows } = await read(db, test, [pat]);

      // Then the row is Submitted with dashes for scores and nothing to grade
      expect(rows).toEqual([
        expect.objectContaining({
          status: "submitted",
          note: "Submitted today",
          choice: "—",
          handGraded: "—",
          total: "—",
          studentsSee: "Answers as they go",
          action: null,
        }),
      ]);
    },
  );

  dbIt(
    "counts every written question in the written cell and names the blank ones, leaving no blank note at zero",
    async ({ db }) => {
      // Given three written questions, one student who left the third blank and one who answered all
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const [w1, w2, w3] = [
        await seed.question(test.id, 1, "free_text"),
        await seed.question(test.id, 2, "free_text"),
        await seed.question(test.id, 3, "free_text"),
      ];
      const gap = await seed.student(courseId, "Gap");
      const full = await seed.student(courseId, "Full");
      for (const q of [w1, w2]) await seed.answer(test.id, q, gap.id);
      await seed.handIn(test.id, gap.id, 5);
      await seed.grade(test.id, w1.id, gap.id, 80);
      await seed.grade(test.id, w2.id, gap.id, 60);
      for (const q of [w1, w2, w3]) await seed.answer(test.id, q, full.id);
      await seed.handIn(test.id, full.id, 5);
      for (const q of [w1, w2, w3])
        await seed.grade(test.id, q.id, full.id, 70);

      // When the table is read
      const { rows } = await read(db, test, [gap, full]);

      // Then the blank answer is named, and a student with no blanks gets no blank note
      const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
      expect(byName.Gap.handGraded).toBe("2 of 3 graded · 1 blank");
      expect(byName.Full.handGraded).toBe("3 of 3 graded");
    },
  );

  dbIt(
    "shows dashes for Choice and Total on a hand-in inferred from an expired attempt that is not written yet",
    async ({ db }) => {
      // Given a 10-minute test and a student who started it 30 minutes ago and never handed in
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId, { timeLimitMinutes: 10 });
      const choice = await seed.question(test.id, 1, "single_select");
      const written = await seed.question(test.id, 2, "free_text");
      const lee = await seed.student(courseId, "Lee");
      await seed.start(test.id, lee.id, 30);
      for (const q of [choice, written]) await seed.answer(test.id, q, lee.id);

      // When the table is read
      const { rows } = await read(db, test, [lee]);

      // Then the row waits for grading, but no score is known before the hand-in is written
      expect(rows).toEqual([
        expect.objectContaining({
          status: "waiting",
          choice: "—",
          handGraded: "0 of 1 graded",
          total: "—",
          action: "grade",
        }),
      ]);
    },
  );

  dbIt(
    "shows a dash for Total on a graded hand-in inferred from an expired attempt",
    async ({ db }) => {
      // Given a 10-minute test, a student who started it 30 minutes ago and never handed in, and every written answer graded
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId, { timeLimitMinutes: 10 });
      const choice = await seed.question(test.id, 1, "single_select");
      const written = await seed.question(test.id, 2, "free_text");
      const lee = await seed.student(courseId, "Lee");
      await seed.start(test.id, lee.id, 30);
      for (const q of [choice, written]) await seed.answer(test.id, q, lee.id);
      await seed.grade(test.id, written.id, lee.id, 80);

      // When the table is read
      const { rows } = await read(db, test, [lee]);

      // Then the row is Graded but shows no Total, since the hand-in is not written yet
      expect(rows).toEqual([
        expect.objectContaining({ status: "graded", total: "—" }),
      ]);
    },
  );

  dbIt(
    "reads a blank hand-in as 0 of the choice questions with a Total of 0, and ignores answers and grades of a deleted question",
    async ({ db }) => {
      // Given a test with a choice and a written question, one deleted written question that still holds a graded answer
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      await seed.question(test.id, 1, "single_select");
      await seed.question(test.id, 2, "free_text");
      const deleted = await seed.question(test.id, 3, "free_text", {
        deletedAt: new Date(),
        deletedBy: "seed",
      });
      const blank = await seed.student(courseId, "Blank");
      await seed.handIn(test.id, blank.id, 5);
      const stale = await seed.student(courseId, "Stale");
      await seed.answer(test.id, deleted, stale.id);
      await seed.grade(test.id, deleted.id, stale.id, 100);
      await seed.handIn(test.id, stale.id, 5);

      // When the table is read
      const { rows } = await read(db, test, [blank, stale]);

      // Then both read as a graded zero: the deleted question counts for nothing
      for (const row of rows) {
        expect(row).toMatchObject({
          status: "graded",
          choice: "0 / 1",
          handGraded: "All blank",
          total: "0/100",
          action: "review",
        });
      }
    },
  );

  dbIt(
    "shows Grade to a graded student once grades are released to the class or to that one student",
    async ({ db }) => {
      // Given a test released to the class and a test released to one student only, neither showing grades on submit
      const seed = seeds(db);
      const courseId = await seed.course();
      const classWide = await seed.test(courseId, {
        gradesReleasedAt: new Date(),
      });
      const oneByOne = await seed.test(courseId);
      const classQuestion = await seed.question(classWide.id, 1, "free_text");
      const soloQuestion = await seed.question(oneByOne.id, 1, "free_text");
      const whole = await seed.student(courseId, "Whole");
      const released = await seed.student(courseId, "Released");
      const withheld = await seed.student(courseId, "Withheld");
      const handInGraded = async (
        test: TestDocument,
        question: QuestionDocument,
        student: StudentDocument,
        submission: Partial<TestSubmissionDocument> = {},
      ) => {
        await seed.answer(test.id, question, student.id);
        await seed.handIn(test.id, student.id, 5, submission);
        await seed.grade(test.id, question.id, student.id, 90);
      };
      await handInGraded(classWide, classQuestion, whole);
      await handInGraded(oneByOne, soloQuestion, released, {
        releasedAt: new Date(),
        releasedBy: "seed",
      });
      await handInGraded(oneByOne, soloQuestion, withheld);

      // When each test's table is read
      const classRows = (await read(db, classWide, [whole])).rows;
      const soloRows = (await read(db, oneByOne, [released, withheld])).rows;
      const seen = (rows: typeof classRows) =>
        Object.fromEntries(
          rows.map((r) => [r.name, `${r.status}:${r.studentsSee}`]),
        );

      // Then both releases open the grade, and the student released to nobody still sees nothing
      expect(seen(classRows)).toEqual({ Whole: "graded:Grade" });
      expect(seen(soloRows)).toEqual({
        Released: "graded:Grade",
        Withheld: "graded:Nothing yet",
      });
    },
  );

  dbIt(
    "reads Students see from the grade tiers and the correct-answer settings",
    async ({ db }) => {
      // Given graded students on four tests that differ in grade tier and answer settings
      const seed = seeds(db);
      const courseId = await seed.course();
      const settings = [
        { showGradeAfterSubmit: false, showCorrectAnswerAfterSubmit: false },
        { showGradeAfterSubmit: true, showCorrectAnswerAfterSubmit: false },
        { showGradeAfterSubmit: true, showCorrectAnswerAfterSubmit: true },
        { showGradeAfterSubmit: false, showCorrectAnswerAfterSubmit: false },
      ];
      const seen: string[] = [];
      for (const [index, setting] of settings.entries()) {
        const test = await seed.test(courseId, {
          ...setting,
          // The last test opens answers by a release, not by the on-submit setting
          correctAnswersReleasedAt: index === 3 ? new Date() : null,
        });
        const written = await seed.question(test.id, 1, "free_text");
        const waiting = await seed.student(courseId, `W${index}`);
        const graded = await seed.student(courseId, `G${index}`);
        for (const s of [waiting, graded]) {
          await seed.answer(test.id, written, s.id);
          await seed.handIn(test.id, s.id, 5);
        }
        await seed.grade(test.id, written.id, graded.id, 90);

        // When the table is read
        const { rows } = await read(db, test, [waiting, graded]);
        seen.push(rows.map((r) => `${r.status}:${r.studentsSee}`).join(" | "));
      }

      // Then a waiting student never sees a grade, and a graded one sees what the tiers allow
      expect(seen).toEqual([
        "waiting:Nothing yet | graded:Nothing yet",
        "waiting:Nothing yet | graded:Grade",
        "waiting:Answers only | graded:Grade + answers",
        "waiting:Answers only | graded:Answers only",
      ]);
    },
  );

  dbIt(
    "summarises each question over the students who handed in: choice auto-graded, written and photo all graded, waiting or mixed, and the waiting total matches the answers left",
    async ({ db }) => {
      // Given 2 choice, 3 written and 1 photo question, the last written one nobody answers
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const choice1 = await seed.question(test.id, 1, "single_select");
      const choice2 = await seed.question(test.id, 2, "multi_select");
      const writtenA = await seed.question(test.id, 3, "free_text");
      const writtenB = await seed.question(test.id, 4, "free_text");
      const photo = await seed.question(test.id, 5, "image_answer");
      const unanswered = await seed.question(test.id, 6, "free_text");
      const wanda = await seed.student(courseId, "Wanda");
      const gina = await seed.student(courseId, "Gina");
      const stella = await seed.student(courseId, "Stella");
      const answered = [choice1, choice2, writtenA, writtenB, photo];

      // And Wanda waits on written B and the photo, Gina has everything graded
      for (const q of answered) await seed.answer(test.id, q, wanda.id);
      await seed.handIn(test.id, wanda.id, 5);
      for (const q of [choice1, choice2, writtenA]) {
        await seed.grade(test.id, q.id, wanda.id, 100);
      }
      for (const q of answered) {
        await seed.answer(test.id, q, gina.id);
        await seed.grade(test.id, q.id, gina.id, 100);
      }
      await seed.handIn(test.id, gina.id, 10);

      // And Stella is still writing, so she is not counted
      await seed.start(test.id, stella.id);
      await seed.answer(test.id, writtenA, stella.id);

      // When the table is read
      const now = new Date();
      const { pairs } = await new GradingCountService(
        db,
        TEST_SCHOOL_ID,
      ).getCounts(now);
      const questions = [
        choice1,
        choice2,
        writtenA,
        writtenB,
        photo,
        unanswered,
      ];
      const { byQuestion } = await readTestSubmissions({
        db,
        test,
        questions,
        students: [wanda, gina, stella].map(toStudent),
        pairs,
        releasableStudentIds: new Set(),
        now,
      });

      // Then each question has its state and counts
      expect(
        byQuestion.questions.map((q) => [
          q.order,
          q.state,
          q.waiting,
          q.graded,
        ]),
      ).toEqual([
        [1, "autoGraded", 0, 0],
        [2, "autoGraded", 0, 0],
        [3, "graded", 0, 2],
        [4, "mixed", 1, 1],
        [5, "mixed", 1, 1],
        [6, "graded", 0, 0],
      ]);
      expect(byQuestion.submittedCount).toBe(2);
      expect(byQuestion.waitingTotal).toBe(2);

      // And the waiting total equals the answers the grading counts say are left
      const answersLeft = pairs
        .filter((p) => p.testId === test.id && p.status === "submitted")
        .reduce((sum, p) => sum + p.answersLeft, 0);
      expect(byQuestion.waitingTotal).toBe(answersLeft);
    },
  );

  dbIt(
    "marks a row releasable when its student is in the releasable set",
    async ({ db }) => {
      // Given two graded students
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const question = await seed.question(test.id, 1, "free_text");
      const ann = await seed.student(courseId, "Ann");
      const bob = await seed.student(courseId, "Bob");
      for (const student of [ann, bob]) {
        await seed.answer(test.id, question, student.id);
        await seed.handIn(test.id, student.id, 5);
        await seed.grade(test.id, question.id, student.id, 80);
      }

      // When only Ann is in the releasable set
      const { rows } = await read(db, test, [ann, bob], new Set([ann.id]));

      // Then only her row is releasable
      expect(rows.map((row) => [row.name, row.releasable]).sort()).toEqual([
        ["Ann", true],
        ["Bob", false],
      ]);
    },
  );

  dbIt(
    "reads a graded student with an open redo as Redo requested, with dashes, a note, no action and no tick",
    async ({ db }) => {
      // Given a graded student whose redo was requested
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const choice = await seed.question(test.id, 1, "single_select");
      const written = await seed.question(test.id, 2, "free_text");
      const ann = await seed.student(courseId, "Ann");
      for (const q of [choice, written]) {
        await seed.answer(test.id, q, ann.id);
        await seed.grade(test.id, q.id, ann.id, 80);
      }
      await seed.handIn(test.id, ann.id, 5);
      await seed.redo(test.id, ann.id);

      // When the table is read, even with her id in the releasable set
      const { rows } = await read(db, test, [ann], new Set([ann.id]));

      // Then she reads Redo requested with dashes and the held-grades note
      expect(rows).toEqual([
        expect.objectContaining({
          status: "redoRequested",
          note: "Grades kept until the redo is handed in",
          choice: "—",
          handGraded: "—",
          total: "—",
          action: null,
          releasable: false,
        }),
      ]);
    },
  );

  dbIt(
    "puts Redo requested between Still writing and Not started by name, counts her nowhere as handed in, and reads the cases the counts hold differently by her pair",
    async ({ db }) => {
      // Given a test and pairs written by hand: Zoe and Amy with an open redo, Walt still writing, Nina not started, Hugo handed in over a redo, Olga flagged without a hand-in
      const seed = seeds(db);
      const courseId = await seed.course();
      const test = await seed.test(courseId);
      const question = await seed.question(test.id, 1, "free_text");
      const names = ["Zoe", "Amy", "Walt", "Nina", "Hugo", "Olga"];
      const students: StudentDocument[] = [];
      for (const name of names)
        students.push(await seed.student(courseId, name));
      const idOf = (name: string) =>
        students[names.indexOf(name)]?.id ?? "missing";
      const handedInAt = new Date(Date.now() - 5 * MINUTE);
      const pair = (
        name: string,
        fields: Partial<PairGradingResult>,
      ): PairGradingResult => ({
        testId: test.id,
        studentId: idOf(name),
        status: TestStatus.InProgress,
        answersLeft: 0,
        submittedAt: null,
        gradedHidden: false,
        assumedHandIn: false,
        redoRequested: false,
        answeredCount: 0,
        started: false,
        ...fields,
      });
      const pairs = [
        // Zoe handed in first, so a sort by hand-in time would put her before Amy
        pair("Zoe", {
          redoRequested: true,
          submittedAt: new Date(handedInAt.getTime() - MINUTE),
        }),
        pair("Amy", { redoRequested: true, submittedAt: handedInAt }),
        pair("Walt", {}),
        pair("Nina", { status: TestStatus.NotStarted }),
        // An expired attempt over a redo counts as handed in
        pair("Hugo", {
          status: TestStatus.Submitted,
          answersLeft: 1,
          redoRequested: true,
          submittedAt: handedInAt,
        }),
        // A redo flagged on a student who never handed in
        pair("Olga", { redoRequested: true }),
      ];

      // When the table is read
      const { rows, byQuestion } = await readTestSubmissions({
        db,
        test,
        questions: [question],
        students: students.map(toStudent),
        pairs,
        releasableStudentIds: new Set(),
        now: new Date(),
      });

      // Then Hugo waits, the writers come before the redo group, the redo group is by name and Nina is last
      expect(rows.map((row) => [row.name, row.status])).toEqual([
        ["Hugo", "waiting"],
        ["Olga", "writing"],
        ["Walt", "writing"],
        ["Amy", "redoRequested"],
        ["Zoe", "redoRequested"],
        ["Nina", "notStarted"],
      ]);

      // And only Hugo counts as handed in
      expect(byQuestion.submittedCount).toBe(1);
    },
  );

  dbIt("ignores the redo flag on a practice test", async ({ db }) => {
    // Given a practice test and a flagged pair with a hand-in time
    const seed = seeds(db);
    const courseId = await seed.course();
    const test = await seed.test(courseId, { isPractice: true });
    const ann = await seed.student(courseId, "Ann");
    const pairs: PairGradingResult[] = [
      {
        testId: test.id,
        studentId: ann.id,
        status: TestStatus.InProgress,
        answersLeft: 0,
        submittedAt: new Date(),
        gradedHidden: false,
        assumedHandIn: false,
        redoRequested: true,
        answeredCount: 0,
        started: false,
      },
    ];

    // When the table is read
    const { rows } = await readTestSubmissions({
      db,
      test,
      questions: [],
      students: [ann].map(toStudent),
      pairs,
      releasableStudentIds: new Set(),
      now: new Date(),
    });

    // Then she reads Still writing
    expect(rows.map((row) => row.status)).toEqual(["writing"]);
  });

  dbIt(
    "shows what a Redo requested student can open now: her kept grade needs a tier and a score on every answered question, the correct answers follow their own flags",
    async ({ db }) => {
      // Given one graded student with an open redo per case, each on a test with its own release settings
      const seed = seeds(db);
      const courseId = await seed.course();
      const cases: {
        name: string;
        test: Partial<TestDocument>;
        herRelease?: boolean;
        ungradedAnswer?: boolean;
        expected: string;
      }[] = [
        { name: "no tier", test: {}, expected: "Nothing yet" },
        {
          name: "whole test released",
          test: { gradesReleasedAt: new Date() },
          expected: "Grade",
        },
        {
          name: "shown on submit",
          test: { showGradeAfterSubmit: true },
          expected: "Grade",
        },
        {
          name: "released to her",
          test: {},
          herRelease: true,
          expected: "Grade",
        },
        {
          name: "tier but an answer without a score",
          test: { gradesReleasedAt: new Date() },
          ungradedAnswer: true,
          expected: "Nothing yet",
        },
        {
          name: "answers only",
          test: { correctAnswersReleasedAt: new Date() },
          expected: "Answers only",
        },
        {
          name: "grade and answers",
          test: {
            gradesReleasedAt: new Date(),
            correctAnswersReleasedAt: new Date(),
          },
          expected: "Grade + answers",
        },
      ];

      // When each case's table is read
      const seen: [string, string | undefined][] = [];
      for (const c of cases) {
        const test = await seed.test(courseId, c.test);
        const written = await seed.question(test.id, 1, "free_text");
        const extra = await seed.question(test.id, 2, "free_text");
        const ann = await seed.student(courseId, `Ann ${c.name}`);
        await seed.answer(test.id, written, ann.id);
        await seed.grade(test.id, written.id, ann.id, 80);
        if (c.ungradedAnswer) await seed.answer(test.id, extra, ann.id);
        await seed.handIn(
          test.id,
          ann.id,
          5,
          c.herRelease ? { releasedAt: new Date(), releasedBy: "seed" } : {},
        );
        await seed.redo(test.id, ann.id);
        const { rows } = await read(db, test, [ann]);
        seen.push([c.name, rows[0]?.studentsSee]);
      }

      // Then each reads the words for what she can open
      expect(seen).toEqual(cases.map((c) => [c.name, c.expected]));
    },
  );

  dbIt(
    "reads the stored hand-ins only when a student has an open redo",
    async ({ db }) => {
      // Given a class of three handed-in students on a test with no redo, and the same on a test where one has an open redo
      const seed = seeds(db);
      const seedClass = async (withRedo: boolean) => {
        const courseId = await seed.course();
        const test = await seed.test(courseId);
        const question = await seed.question(test.id, 1, "free_text");
        const students: StudentDocument[] = [];
        for (let i = 0; i < 3; i++) {
          const student = await seed.student(courseId, `S${i}`);
          students.push(student);
          await seed.answer(test.id, question, student.id);
          await seed.handIn(test.id, student.id, 5);
          await seed.grade(test.id, question.id, student.id, 80);
        }
        if (withRedo) await seed.redo(test.id, students[0]?.id ?? "missing");
        return { test, students, question };
      };
      const plain = await seedClass(false);
      const redo = await seedClass(true);
      const monitored = new MongoClient(
        process.env.MONGODB_URI ?? "mongodb://localhost:27017",
        { monitorCommands: true },
      );
      await monitored.connect();
      const commandsFor = async (cls: typeof plain) => {
        const { pairs } = await new GradingCountService(
          db,
          TEST_SCHOOL_ID,
        ).getCounts();
        const collections: string[] = [];
        monitored.on("commandStarted", (e) => {
          if (e.commandName === "getMore") return;
          collections.push(String(Object.values(e.command)[0]));
        });
        await readTestSubmissions({
          db: monitored.db(db.databaseName),
          test: cls.test,
          questions: [cls.question],
          students: cls.students.map(toStudent),
          pairs,
          releasableStudentIds: new Set(),
          now: new Date(),
        });
        monitored.removeAllListeners("commandStarted");
        return collections;
      };

      // When each test is read through a client that names the collections it queries, the redo class also as a practice test
      let plainRead: string[];
      let redoRead: string[];
      let practiceRead: string[];
      try {
        plainRead = await commandsFor(plain);
        redoRead = await commandsFor(redo);
        practiceRead = await commandsFor({
          ...redo,
          test: { ...redo.test, isPractice: true },
        });
      } finally {
        await monitored.close();
      }

      // Then only the redo test queries the stored hand-ins, once
      expect(plainRead).not.toContain("test_submission");
      expect(
        redoRead.filter((name) => name === "test_submission"),
      ).toHaveLength(1);
      expect(practiceRead).not.toContain("test_submission");
    },
  );
});
