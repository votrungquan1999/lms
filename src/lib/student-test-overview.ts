import { cache } from "react";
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

/** One test the student is enrolled for, with the student's pair and the course it sits in. */
export interface StudentTestEntry {
  test: TestGradingCounts;
  pair: PairGradingResult;
  courseTitle: string;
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
 */
export async function loadStudentTestOverview(
  schoolId: string,
  studentId: string,
  now: Date,
): Promise<StudentTestOverview> {
  const [countService, studentService] = await Promise.all([
    getGradingCountService(schoolId),
    getStudentService(schoolId),
  ]);
  let [counts, [student]] = await Promise.all([
    countService.getCounts(now, { studentId }),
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
    counts = await countService.getCounts(now, { studentId });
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
