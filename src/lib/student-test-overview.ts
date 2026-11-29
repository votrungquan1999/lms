import { cache } from "react";
import { gradesOpenToStudent } from "src/lib/grade-visibility-service";
import type {
  CourseGradingCounts,
  PairGradingResult,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import {
  getGradingCountService,
  getStudentService,
  getTestSubmissionService,
} from "src/lib/services-singleton";
import { TestStatus } from "src/lib/test-status-service";

/** One test the student is enrolled for, with the student's pair and the course it sits in. */
export interface StudentTestEntry {
  test: TestGradingCounts;
  pair: PairGradingResult;
  courseTitle: string;
}

/** A released result the student may see: the test, the score and when it opened to them. */
export interface StudentResult {
  entry: StudentTestEntry;
  /** The whole-number score out of 100. */
  score: number;
  /** When the result became visible to the student; orders the lists. */
  releasedAt: Date;
  /** An open redo sits over this result, which stays visible with its old score. */
  redoOpen: boolean;
}

/** Everything the student's pages read about their tests, from one batched read. */
export interface StudentTestOverview {
  /** The one clock the read and every relative time on the page share. */
  now: Date;
  /** The name teachers see for the student. */
  studentName: string | null;
  /** The student's enrolled courses of this school, newest first. */
  courses: CourseGradingCounts[];
  /** The student's tests, newest first. */
  entries: StudentTestEntry[];
}

/** Newest first, ties broken by id descending so the order never flips. */
function newestFirst<T extends { createdAt: Date }>(
  a: T,
  b: T,
  idOf: (item: T) => string,
): number {
  return (
    b.createdAt.getTime() - a.createdAt.getTime() ||
    idOf(b).localeCompare(idOf(a))
  );
}

/**
 * Reads one student's tests in a few batched queries, handing in any timed
 * attempt whose time ran out so it never reads as in progress.
 * @param schoolId - The verified session's school.
 * @param studentId - The verified session's student.
 * @param now - The clock for the whole read.
 * @param courseId - Narrows the read to one course when given.
 */
export async function loadStudentTestOverview(
  schoolId: string,
  studentId: string,
  now: Date,
  courseId?: string,
): Promise<StudentTestOverview> {
  const only = { studentId, ...(courseId !== undefined && { courseId }) };
  const [countService, studentService] = await Promise.all([
    getGradingCountService(schoolId),
    getStudentService(schoolId),
  ]);
  let [counts, [student]] = await Promise.all([
    countService.getCounts(now, only),
    studentService.findByIds([studentId]),
  ]);

  // The first read has no grades for an expired attempt until its hand-in is written
  const assumed = counts.pairs.filter((p) => p.assumedHandIn);
  if (assumed.length > 0) {
    const submissionService = await getTestSubmissionService(schoolId);
    await Promise.all(
      assumed.map((p) =>
        submissionService.handInIfExpired(p.testId, studentId),
      ),
    );
    counts = await countService.getCounts(now, only);
  }

  // Only courses the student is enrolled in have a student count
  const courses = counts.courses
    .filter((c) => c.students > 0)
    .sort((a, b) => newestFirst(a, b, (c) => c.courseId));
  const courseTitle = new Map(courses.map((c) => [c.courseId, c.title]));
  const pairByTest = new Map(counts.pairs.map((p) => [p.testId, p]));
  const entries: StudentTestEntry[] = [];
  for (const test of counts.tests) {
    const pair = pairByTest.get(test.testId);
    const title = courseTitle.get(test.courseId);
    if (!pair || title === undefined) continue;
    entries.push({ test, pair, courseTitle: title });
  }
  entries.sort((a, b) => newestFirst(a.test, b.test, (e) => e.testId));

  return { now, studentName: student?.name ?? null, courses, entries };
}

/** The score a student may see and when it became visible to them, or null when it is not visible. */
function visibleResult(
  entry: StudentTestEntry,
): { score: number; releasedAt: Date } | null {
  const { test, pair } = entry;
  const detail = pair.detail;
  if (!detail || test.isPractice) return null;
  let score: number | null = null;
  if (detail.held) {
    // Under an open redo only the hand-in saved when it opened counts; its release is read now
    const { held } = detail;
    const open =
      held.status === TestStatus.Graded &&
      gradesOpenToStudent(test, detail.releasedAt);
    if (open) score = held.score;
  } else if (
    pair.status === TestStatus.Graded &&
    !pair.gradedHidden &&
    !pair.assumedHandIn
  ) {
    score = detail.score;
  }
  if (score === null || !pair.submittedAt) return null;

  // The opening stamp is the earlier of the two release stamps; none under show-on-submit, which opens at hand-in
  const stamps = [detail.releasedAt, test.gradesReleasedAt].filter(
    (d): d is Date => d !== null,
  );
  const opening =
    test.showGradeAfterSubmit || stamps.length === 0
      ? null
      : new Date(Math.min(...stamps.map((d) => d.getTime())));
  const times = [opening, pair.submittedAt, detail.latestGradedAt].filter(
    (d): d is Date => d !== null,
  );
  return {
    score,
    releasedAt: new Date(Math.max(...times.map((d) => d.getTime()))),
  };
}

/**
 * Every result the student may see, newest release first, ties by test id
 * descending. Home takes the first three and counts the rest from this one list.
 * @param overview - The student's overview.
 */
export function resultsList(overview: StudentTestOverview): StudentResult[] {
  const results: StudentResult[] = [];
  for (const entry of overview.entries) {
    const result = visibleResult(entry);
    if (result === null) continue;
    results.push({ entry, ...result, redoOpen: entry.pair.redoRequested });
  }
  return results.sort(
    (a, b) =>
      b.releasedAt.getTime() - a.releasedAt.getTime() ||
      b.entry.test.testId.localeCompare(a.entry.test.testId),
  );
}

/** A handed-in test whose grades the student cannot see yet. */
export interface StudentWaitingEntry {
  entry: StudentTestEntry;
  submittedAt: Date;
}

/**
 * The tests handed in and not yet visible to the student, newest hand-in
 * first. Decided by status: Submitted, or Graded with the grade hidden. A
 * practice test never waits, and a test held by an open redo reads In progress.
 * @param overview - The student's overview.
 */
export function waitingList(
  overview: StudentTestOverview,
): StudentWaitingEntry[] {
  const waiting: StudentWaitingEntry[] = [];
  for (const entry of overview.entries) {
    const { test, pair } = entry;
    if (test.isPractice || !pair.submittedAt) continue;
    const waits =
      pair.status === TestStatus.Submitted ||
      (pair.status === TestStatus.Graded && pair.gradedHidden);
    if (waits) waiting.push({ entry, submittedAt: pair.submittedAt });
  }
  return waiting.sort(
    (a, b) =>
      b.submittedAt.getTime() - a.submittedAt.getTime() ||
      b.entry.test.testId.localeCompare(a.entry.test.testId),
  );
}

/**
 * The student's overview, read once per server render. Keyed by both ids as
 * separate strings so one student's read is never served to another.
 * @param schoolId - The verified session's school.
 * @param studentId - The verified session's student.
 */
export const getStudentTestOverview = cache(
  async (schoolId: string, studentId: string): Promise<StudentTestOverview> =>
    loadStudentTestOverview(schoolId, studentId, new Date()),
);

/**
 * One course of the student's overview, read once per server render.
 * @param schoolId - The verified session's school.
 * @param studentId - The verified session's student.
 * @param courseId - The course the page shows.
 */
export const getStudentCourseOverview = cache(
  async (
    schoolId: string,
    studentId: string,
    courseId: string,
  ): Promise<StudentTestOverview> =>
    loadStudentTestOverview(schoolId, studentId, new Date(), courseId),
);
