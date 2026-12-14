/**
 * Typed MongoDB insert helpers and overflow assertions for the layout e2e specs.
 *
 * Each insert mirrors its service's create-path defaults (see the matching
 * `*-service.ts`), so a changed `*Document` interface fails `tsc --noEmit`
 * instead of drifting silently — the problem mc-edge-cases.test.ts's raw,
 * untyped inserts already have. A doc with one parent takes its id
 * positionally; a doc with several takes them by name, so ids can't be swapped.
 */
import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { type Db, MongoClient } from "mongodb";
import type { AiGradeJobDocument } from "../src/lib/ai-grade-job-service";
import {
  AiGradeJobStatus,
  AiGradeJobTrigger,
} from "../src/lib/ai-grade-job-service";
import type { AiGradeSuggestionDocument } from "../src/lib/ai-grade-types";
import { AI_GRADER_ID, AI_MODEL_NAME } from "../src/lib/ai-grade-types";
import type { AnnotationDocument } from "../src/lib/annotation-service";
import type { AnswerDocument } from "../src/lib/answer-service";
import type { CourseJoinRequestDocument } from "../src/lib/course-join-request-service";
import { JoinRequestStatus } from "../src/lib/course-join-request-service";
import type { CourseDocument } from "../src/lib/course-service";
import type { EnrollmentDocument } from "../src/lib/enrollment-service";
import type { GradeDocument } from "../src/lib/grade-service";
import type { PoolQuestionDocument } from "../src/lib/pool-question-service";
import type { QuestionPoolDocument } from "../src/lib/question-pool-service";
import type { QuestionDocument } from "../src/lib/question-service";
import type { RedoRequestDocument } from "../src/lib/redo-request-service";
import type { SchoolDocument } from "../src/lib/school-service";
import type { StudentDocument } from "../src/lib/student-service";
import type { TestDocument } from "../src/lib/test-service";
import type { TestStartDocument } from "../src/lib/test-start-service";
import type { TestSubmissionDocument } from "../src/lib/test-submission-service";
import { E2E_MONGODB_URI } from "./mongodb-uri";

/** Runs `fn` against the e2e database; the connection closes even if `fn` throws. */
export async function withDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = new MongoClient(E2E_MONGODB_URI);
  await client.connect();
  try {
    return await fn(client.db());
  } finally {
    await client.close();
  }
}

/** The e2e admin's school; seeded rows must land there to be visible to them. */
const E2E_SCHOOL_SLUG = "e2e";

/** Resolves the e2e school's id by slug, failing loudly if setup never created it. */
async function e2eSchoolId(db: Db): Promise<string> {
  const school = await db
    .collection<SchoolDocument>("school")
    .findOne({ slug: E2E_SCHOOL_SLUG });
  if (!school) {
    throw new Error(
      `No "${E2E_SCHOOL_SLUG}" school — auth.setup.ts creates it.`,
    );
  }
  return school.id;
}

export async function insertCourse(
  db: Db,
  overrides: Partial<CourseDocument> = {},
): Promise<string> {
  const now = new Date();
  const doc: CourseDocument = {
    id: crypto.randomUUID(),
    title: "[layout] Course",
    description: "",
    createdAt: now,
    createdBy: "seed",
    updatedAt: null,
    updatedBy: null,
    materials: [],
    inviteToken: null,
    schoolId: overrides.schoolId ?? (await e2eSchoolId(db)),
    ...overrides,
  };
  await db.collection<CourseDocument>("course").insertOne(doc);
  return doc.id;
}

export async function insertTest(
  db: Db,
  courseId: string,
  overrides: Partial<TestDocument> = {},
): Promise<string> {
  const now = new Date();
  const doc: TestDocument = {
    id: crypto.randomUUID(),
    courseId,
    title: "[layout] Test",
    description: "",
    showCorrectAnswerAfterSubmit: true,
    showGradeAfterSubmit: true,
    // Explicit — an omitted field reads back as the legacy "diff" (test-service.ts:164),
    // while the UI's create path defaults new tests to "plain".
    answerRevealMode: "plain",
    timeLimitMinutes: null,
    isPractice: false,
    correctAnswersReleasedAt: null,
    gradesReleasedAt: null,
    createdAt: now,
    createdBy: "seed",
    updatedAt: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    schoolId: overrides.schoolId ?? (await e2eSchoolId(db)),
    ...overrides,
  };
  await db.collection<TestDocument>("test").insertOne(doc);
  return doc.id;
}

export async function insertQuestion(
  db: Db,
  testId: string,
  overrides: Partial<QuestionDocument> = {},
): Promise<string> {
  const now = new Date();
  const doc: QuestionDocument = {
    id: crypto.randomUUID(),
    testId,
    title: "[layout] Question",
    content: "",
    order: 1,
    createdAt: now,
    createdBy: "seed",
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
    ...overrides,
  };
  await db.collection<QuestionDocument>("question").insertOne(doc);
  return doc.id;
}

export async function insertStudent(
  db: Db,
  overrides: Partial<StudentDocument> = {},
): Promise<string> {
  const now = new Date();
  const doc: StudentDocument = {
    id: crypto.randomUUID(),
    authUserId: `seed-auth-${crypto.randomUUID()}`,
    username: `layout-${crypto.randomUUID().slice(0, 8)}`,
    name: "[layout] Student",
    createdAt: now,
    createdBy: "seed",
    updatedAt: null,
    updatedBy: null,
    schoolIds: overrides.schoolIds ?? [await e2eSchoolId(db)],
    ...overrides,
  };
  await db.collection<StudentDocument>("student").insertOne(doc);
  return doc.id;
}

export async function enroll(
  db: Db,
  fields: Pick<EnrollmentDocument, "courseId" | "studentId"> &
    Partial<EnrollmentDocument>,
): Promise<string> {
  const doc: EnrollmentDocument = {
    id: crypto.randomUUID(),
    enrolledAt: new Date(),
    createdBy: "seed",
    updatedAt: null,
    updatedBy: null,
    ...fields,
  };
  await db.collection<EnrollmentDocument>("enrollment").insertOne(doc);
  return doc.id;
}

export async function insertAnswer(
  db: Db,
  fields: Pick<
    AnswerDocument,
    "testId" | "questionId" | "studentId" | "answer"
  > &
    Partial<AnswerDocument>,
): Promise<string> {
  const doc: AnswerDocument = {
    id: crypto.randomUUID(),
    submittedAt: new Date(),
    ...fields,
  };
  await db.collection<AnswerDocument>("answer").insertOne(doc);
  return doc.id;
}

/** A teacher's marks over a student's photo answers. */
export async function insertAnnotation(
  db: Db,
  fields: Pick<
    AnnotationDocument,
    "testId" | "questionId" | "studentId" | "entries"
  > &
    Partial<AnnotationDocument>,
): Promise<string> {
  const doc: AnnotationDocument = {
    id: crypto.randomUUID(),
    updatedAt: new Date(),
    updatedBy: "seed",
    ...fields,
  };
  await db.collection<AnnotationDocument>("annotation").insertOne(doc);
  return doc.id;
}

/** A pending request from `studentId` to join `courseId`, owned by `schoolId` like the join flow stamps it. */
export async function insertJoinRequest(
  db: Db,
  fields: Pick<
    CourseJoinRequestDocument,
    "courseId" | "studentId" | "schoolId"
  > &
    Partial<CourseJoinRequestDocument>,
): Promise<string> {
  const doc: CourseJoinRequestDocument = {
    id: crypto.randomUUID(),
    status: JoinRequestStatus.Pending,
    requestedAt: new Date(),
    resolvedAt: null,
    resolvedBy: null,
    ...fields,
  };
  await db
    .collection<CourseJoinRequestDocument>("course_join_request")
    .insertOne(doc);
  return doc.id;
}

/** A student's hand-in; `submittedAt` defaults to now. */
export async function insertSubmission(
  db: Db,
  fields: Pick<TestSubmissionDocument, "testId" | "studentId"> &
    Partial<TestSubmissionDocument>,
): Promise<string> {
  const doc: TestSubmissionDocument = {
    id: crypto.randomUUID(),
    submittedAt: new Date(),
    deletedAt: null,
    releasedAt: null,
    releasedBy: null,
    ...fields,
  };
  await db.collection<TestSubmissionDocument>("test_submission").insertOne(doc);
  return doc.id;
}

/** A teacher's grade for one student's answer to one question. */
export async function insertGrade(
  db: Db,
  fields: Pick<GradeDocument, "testId" | "questionId" | "studentId"> &
    Partial<GradeDocument>,
): Promise<string> {
  const doc: GradeDocument = {
    id: crypto.randomUUID(),
    score: 1,
    feedback: "",
    solution: null,
    gradedAt: new Date(),
    gradedBy: "seed",
    updatedAt: null,
    updatedBy: null,
    ...fields,
  };
  await db.collection<GradeDocument>("grade").insertOne(doc);
  return doc.id;
}

/** An open redo request on one student's test, as the teacher's Request redo leaves it. */
export async function insertRedoRequest(
  db: Db,
  fields: Pick<RedoRequestDocument, "testId" | "studentId"> &
    Partial<RedoRequestDocument>,
): Promise<string> {
  const doc: RedoRequestDocument = {
    id: crypto.randomUUID(),
    requestedBy: "seed",
    requestedAt: new Date(),
    resolvedAt: null,
    ...fields,
  };
  await db.collection<RedoRequestDocument>("redo_request").insertOne(doc);
  return doc.id;
}

/** An AI suggestion for one student's answer to one question, with no AI call. */
export async function insertAiGrade(
  db: Db,
  fields: Pick<
    AiGradeSuggestionDocument,
    "testId" | "questionId" | "studentId" | "gradedAgainstAnswerId"
  > &
    Partial<AiGradeSuggestionDocument>,
): Promise<string> {
  const doc: AiGradeSuggestionDocument = {
    id: crypto.randomUUID(),
    score: 50,
    feedback: "seeded suggestion",
    model: AI_MODEL_NAME,
    gradedBy: AI_GRADER_ID,
    generatedByAdminId: "seed",
    generatedAt: new Date(),
    regenerateReason: null,
    appliedAt: null,
    appliedBy: null,
    ...fields,
  };
  await db.collection<AiGradeSuggestionDocument>("ai_grade").insertOne(doc);
  return doc.id;
}

/** A Grade with AI job the runner has not finished, as `AiGradeJobService.create` leaves it. */
export async function insertPendingAiGradeJob(
  db: Db,
  fields: Pick<
    AiGradeJobDocument,
    "courseId" | "testId" | "studentId" | "candidates"
  > &
    Partial<AiGradeJobDocument>,
): Promise<string> {
  const doc: AiGradeJobDocument = {
    id: crypto.randomUUID(),
    schoolId: fields.schoolId ?? (await e2eSchoolId(db)),
    questionId: null,
    trigger: AiGradeJobTrigger.AutoGrade,
    runnerJobId: crypto.randomUUID(),
    reason: null,
    includeGraded: false,
    byAdminId: "seed",
    status: AiGradeJobStatus.Pending,
    errorKind: null,
    errorMessage: null,
    createdAt: new Date(),
    finishedAt: null,
    events: [],
    lastSeenRunnerStatus: null,
    ...fields,
  };
  await db.collection<AiGradeJobDocument>("ai_grade_job").insertOne(doc);
  return doc.id;
}

/**
 * Deletes everything a school's courses, tests and students own, so a count
 * spec starts from nothing even after an earlier run left rows behind.
 */
export async function clearSchoolData(db: Db, schoolId: string): Promise<void> {
  const courseIds = (
    await db.collection("course").find({ schoolId }).toArray()
  ).map((c) => c.id as string);
  const testIds = (
    await db.collection("test").find({ schoolId }).toArray()
  ).map((t) => t.id as string);
  const byTest = { testId: { $in: testIds } };
  await Promise.all(
    [
      "question",
      "answer",
      "grade",
      "test_submission",
      "test_start",
      "redo_request",
      "ai_grade",
      "ai_grade_job",
    ].map((name) => db.collection(name).deleteMany(byTest)),
  );
  await db
    .collection("enrollment")
    .deleteMany({ courseId: { $in: courseIds } });
  await db
    .collection("course_join_request")
    .deleteMany({ $or: [{ courseId: { $in: courseIds } }, { schoolId }] });
  await db.collection("test").deleteMany({ schoolId });
  await db.collection("course").deleteMany({ schoolId });
  await db.collection("student").deleteMany({ schoolIds: schoolId });
}

/** Sets when the student's timed test began, keeping a single active start per (test, student). */
export async function insertTestStart(
  db: Db,
  fields: Pick<TestStartDocument, "testId" | "studentId" | "startedAt">,
): Promise<void> {
  const { testId, studentId, startedAt } = fields;
  await db.collection<TestStartDocument>("test_start").updateOne(
    { testId, studentId, deletedAt: null },
    {
      $set: { startedAt },
      $setOnInsert: {
        id: crypto.randomUUID(),
        testId,
        studentId,
        createdAt: startedAt,
        createdBy: studentId,
        deletedAt: null,
        deletedBy: null,
      },
    },
    { upsert: true },
  );
}

export async function insertPool(
  db: Db,
  overrides: Partial<QuestionPoolDocument> = {},
): Promise<string> {
  const now = new Date();
  const doc: QuestionPoolDocument = {
    id: crypto.randomUUID(),
    name: "[layout] Pool",
    description: "",
    createdAt: now,
    createdBy: "seed",
    updatedAt: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    schoolId: await e2eSchoolId(db),
    ...overrides,
  };
  await db.collection<QuestionPoolDocument>("question_pool").insertOne(doc);
  return doc.id;
}

export async function insertPoolQuestion(
  db: Db,
  poolId: string,
  overrides: Partial<PoolQuestionDocument> = {},
): Promise<string> {
  const now = new Date();
  const doc: PoolQuestionDocument = {
    id: crypto.randomUUID(),
    poolId,
    title: "[layout] Pool question",
    content: "",
    order: 1,
    createdAt: now,
    createdBy: "seed",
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
    schoolId: await e2eSchoolId(db),
    ...overrides,
  };
  await db.collection<PoolQuestionDocument>("pool_question").insertOne(doc);
  return doc.id;
}

/** The page never grows wider than the viewport, so nothing scrolls sideways. */
export async function expectNoPageOverflow(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/**
 * The text breaks onto more than one line — proof its fixture is long enough
 * to press on its container, so a later widening can't silently hollow the test.
 */
export async function expectWrapped(locator: Locator): Promise<void> {
  const { height, lineHeight } = await locator.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    lineHeight: Number.parseFloat(getComputedStyle(el).lineHeight),
  }));
  expect(height).toBeGreaterThan(lineHeight * 1.5);
}

/**
 * The element's own text stays on one line — the `expectWrapped` converse,
 * for a `shrink-0 whitespace-nowrap` fixed-shape item (a pill, a link) that
 * must hold its line even when a long sibling squeezes the row around it.
 */
export async function expectSingleLine(locator: Locator): Promise<void> {
  const { height, lineHeight } = await locator.evaluate((el) => ({
    height: el.getBoundingClientRect().height,
    lineHeight: Number.parseFloat(getComputedStyle(el).lineHeight),
  }));
  expect(height).toBeLessThanOrEqual(lineHeight * 1.5);
}

/** An element's own content never overflows its box (clipped or scrolled). */
export async function expectNotClipped(locator: Locator): Promise<void> {
  const { scrollWidth, clientWidth } = await locator.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}
