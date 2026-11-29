import type { Db } from "mongodb";
import type {
  PairGradingResult,
  StudentPairDetail,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import {
  loadStudentTestOverview,
  resultsList,
  type StudentTestEntry,
  type StudentTestOverview,
  waitingList,
} from "src/lib/student-test-overview";
import { TestStatus } from "src/lib/test-status-service";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import { setupTestDb, teardownTestDb } from "src/tests/render-server-page";
import { addTest, seedStudentInCourse } from "src/tests/student-home-seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("src/lib/services-singleton", async () =>
  (await import("src/tests/render-server-page")).servicesSingletonMockFactory(),
);

const at = (iso: string) => new Date(`2026-11-${iso}:00:00Z`);

interface EntryOptions {
  id: string;
  isPractice?: boolean;
  showGradeAfterSubmit?: boolean;
  gradesReleasedAt?: Date | null;
  pair?: Partial<PairGradingResult>;
  detail?: Partial<StudentPairDetail>;
}

/** A graded, handed-in entry; options change what it needs to differ in. */
function entry(options: EntryOptions): StudentTestEntry {
  const test = {
    testId: options.id,
    courseId: "c1",
    title: `Test ${options.id}`,
    isPractice: options.isPractice ?? false,
    showGradeAfterSubmit: options.showGradeAfterSubmit ?? false,
    gradesReleasedAt: options.gradesReleasedAt ?? null,
  } as TestGradingCounts;
  const pair: PairGradingResult = {
    testId: options.id,
    studentId: "s1",
    status: TestStatus.Graded,
    answersLeft: 0,
    submittedAt: at("01T08"),
    gradedHidden: false,
    assumedHandIn: false,
    redoRequested: false,
    answeredCount: 1,
    started: false,
    detail: {
      score: 91,
      releasedAt: null,
      latestGradedAt: at("02T08"),
      held: null,
      ...options.detail,
    },
    ...options.pair,
  };
  return { test, pair, courseTitle: "Algebra" };
}

function overviewOf(...entries: StudentTestEntry[]): StudentTestOverview {
  return {
    now: at("20T08"),
    studentName: "Ann",
    courses: [],
    entries,
  };
}

describe("resultsList", () => {
  it("lists released results newest release first, ties by test id descending, and leaves out what the student cannot see", () => {
    const overview = overviewOf(
      // Opened by a whole-test release on the 10th, graded on the 2nd
      entry({ id: "a", gradesReleasedAt: at("10T08") }),
      // Opened to her alone on the 12th
      entry({ id: "b", detail: { releasedAt: at("12T08") } }),
      // Same release time as "a", so the higher id comes first
      entry({ id: "c", gradesReleasedAt: at("10T08") }),
      // Graded but never released
      entry({ id: "hidden", pair: { gradedHidden: true } }),
      // A practice test, handed in
      entry({
        id: "practice",
        isPractice: true,
        gradesReleasedAt: at("10T08"),
      }),
      // Still waiting for a grade
      entry({
        id: "waiting",
        pair: { status: TestStatus.Submitted },
        gradesReleasedAt: at("10T08"),
      }),
      // Handed in by an expired attempt that is not written yet
      entry({
        id: "assumed",
        pair: { assumedHandIn: true },
        gradesReleasedAt: at("10T08"),
      }),
    );

    const results = resultsList(overview);

    expect(results.map((r) => r.entry.test.testId)).toEqual(["b", "c", "a"]);
    expect(results.map((r) => r.score)).toEqual([91, 91, 91]);
  });
  it("orders a show-on-submit result by its grade time, ignoring a later release stamp", () => {
    const overview = overviewOf(
      // Opened at hand-in; the teacher stamped a release on the 15th, which must not move it
      entry({
        id: "x",
        showGradeAfterSubmit: true,
        gradesReleasedAt: at("15T08"),
        detail: { latestGradedAt: at("03T08") },
      }),
      // Released by hand on the 10th
      entry({ id: "y", gradesReleasedAt: at("10T08") }),
    );

    expect(resultsList(overview).map((r) => r.entry.test.testId)).toEqual([
      "y",
      "x",
    ]);
  });

  it("opens a result at the earlier of its two release stamps, and moves it to a grade saved after that", () => {
    const overview = overviewOf(
      // Released to her alone on the 14th, after the whole test opened on the 11th: it opened on the 11th
      entry({
        id: "both",
        gradesReleasedAt: at("11T08"),
        detail: { releasedAt: at("14T08") },
      }),
      // Released to her alone on the 12th
      entry({ id: "single", detail: { releasedAt: at("12T08") } }),
      // The whole test opened on the 5th, but her last grade was saved on the 13th
      entry({
        id: "gradedLate",
        gradesReleasedAt: at("05T08"),
        detail: { latestGradedAt: at("13T08") },
      }),
    );

    expect(resultsList(overview).map((r) => r.entry.test.testId)).toEqual([
      "gradedLate",
      "single",
      "both",
    ]);
  });

  it("keeps a released result under an open redo with the score saved when the redo opened, and drops one whose held grades were never opened", () => {
    const held = {
      submittedAt: at("01T08"),
      status: TestStatus.Graded,
      score: 77,
    };
    const overview = overviewOf(
      entry({
        id: "kept",
        gradesReleasedAt: at("10T08"),
        pair: { status: TestStatus.InProgress, redoRequested: true },
        // The live grades read 30 after a re-mark during the redo
        detail: { score: 30, held },
      }),
      entry({
        id: "dropped",
        pair: { status: TestStatus.InProgress, redoRequested: true },
        detail: { held },
      }),
    );

    const results = resultsList(overview);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ score: 77, redoOpen: true });
    expect(results[0].entry.test.testId).toBe("kept");
  });
});

describe("waitingList", () => {
  it("lists tests that are Submitted or Graded with the grade hidden, newest hand-in first with ties by test id descending, and no practice or redo-held test", () => {
    const overview = overviewOf(
      entry({
        id: "old",
        pair: { status: TestStatus.Submitted, submittedAt: at("02T08") },
      }),
      entry({
        id: "hiddenGrade",
        pair: { gradedHidden: true, submittedAt: at("05T08") },
      }),
      entry({
        id: "tieLow",
        pair: { status: TestStatus.Submitted, submittedAt: at("04T08") },
      }),
      entry({
        id: "tieHigh",
        pair: { status: TestStatus.Submitted, submittedAt: at("04T08") },
      }),
      // An expired attempt not written yet sorts by its deadline
      entry({
        id: "assumed",
        pair: {
          status: TestStatus.Submitted,
          assumedHandIn: true,
          submittedAt: at("06T08"),
        },
      }),
      entry({
        id: "practice",
        isPractice: true,
        pair: { status: TestStatus.Submitted },
      }),
      entry({ id: "released" }),
      entry({
        id: "held",
        pair: { status: TestStatus.InProgress, redoRequested: true },
      }),
    );

    expect(waitingList(overview).map((w) => w.entry.test.testId)).toEqual([
      "assumed",
      "hiddenGrade",
      "tieLow",
      "tieHigh",
      "old",
    ]);
  });
});

describe("loadStudentTestOverview", () => {
  let db: Db;

  beforeEach(async () => {
    ({ db } = await setupTestDb());
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("orders tests and courses created at the same instant by id descending", async () => {
    // Given two courses and two tests that were all created at one instant
    const { services, student, course } = await seedStudentInCourse("Algebra");
    const second = await services.courseService.createCourse({
      title: "Biology",
      description: "",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      second.id,
      student.id,
      "admin-1",
    );
    const t1 = await addTest(services, course.id, "First");
    const t2 = await addTest(services, course.id, "Second");
    const instant = new Date("2026-11-01T08:00:00Z");
    await db
      .collection("course")
      .updateMany(
        { id: { $in: [course.id, second.id] } },
        { $set: { createdAt: instant } },
      );
    await db
      .collection("test")
      .updateMany(
        { id: { $in: [t1.test.id, t2.test.id] } },
        { $set: { createdAt: instant } },
      );

    // When the overview is read
    const overview = await loadStudentTestOverview(
      TEST_SCHOOL_ID,
      student.id,
      at("20T08"),
    );

    // Then the higher id comes first in both lists
    const byIdDesc = (ids: string[]) => [...ids].sort().reverse();
    expect(overview.courses.map((c) => c.courseId)).toEqual(
      byIdDesc([course.id, second.id]),
    );
    expect(overview.entries.map((e) => e.test.testId)).toEqual(
      byIdDesc([t1.test.id, t2.test.id]),
    );
  });
});
