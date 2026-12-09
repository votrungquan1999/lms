import type {
  PairGradingResult,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import { TestStatus } from "src/lib/test-status-service";

/** The status word of a handed-in practice test. */
export const PRACTICE_WORD = "Practice";

export enum StudentWordTone {
  Grey = "grey",
  Blue = "blue",
  Amber = "amber",
  Green = "green",
}

export enum StudentAction {
  Start = "Start",
  Continue = "Continue",
  Open = "Open",
  SeeResult = "See result",
}

/** Which course page count and chip a row falls under; null for a handed-in practice test or a test with no questions. */
export enum CourseRowGroup {
  ToDo = "todo",
  Waiting = "waiting",
  Graded = "graded",
}

/** What a student sees on a home row for a test still to do. */
export interface ToDoWord {
  label: string;
  tone: StudentWordTone;
  action: StudentAction;
}

/**
 * Whether a test belongs in a student's To do: it has questions and is not handed in.
 * A test with no questions reads Not Started forever, so it never counts as to do.
 * @param pair - The student's pair for the test.
 * @param test - The test's counts.
 */
export function isToDo(
  pair: PairGradingResult,
  test: TestGradingCounts,
): boolean {
  if (test.questionCount === 0) return false;
  return (
    pair.status === TestStatus.NotStarted ||
    pair.status === TestStatus.InProgress
  );
}

/** Continue for a test in progress, unless its timed start page will show; else Start. */
function startOrContinue(
  pair: PairGradingResult,
  test: TestGradingCounts,
): StudentAction {
  const gateShows = test.timeLimitMinutes !== null && !pair.started;
  return gateShows || pair.status !== TestStatus.InProgress
    ? StudentAction.Start
    : StudentAction.Continue;
}

/** The pieces of a to-do status word, so each screen words the progress its own way. */
interface ToDoParts {
  title: string;
  /** "2 of 5" for a test in progress; null when there is no progress to show. */
  progress: string | null;
  tone: StudentWordTone;
  action: StudentAction;
}

function toDoParts(
  pair: PairGradingResult,
  test: TestGradingCounts,
): ToDoParts {
  // An open redo beats every other word
  if (pair.redoRequested) {
    return {
      title: "Redo requested",
      progress: null,
      tone: StudentWordTone.Amber,
      action: startOrContinue(pair, test),
    };
  }
  if (pair.status === TestStatus.InProgress) {
    return {
      title: "In progress",
      progress: `${pair.answeredCount} of ${test.questionCount}`,
      tone: StudentWordTone.Blue,
      action: startOrContinue(pair, test),
    };
  }
  return {
    title: "To do",
    progress: null,
    tone: StudentWordTone.Grey,
    action: StudentAction.Start,
  };
}

/**
 * The status word and action of a test the student still has to do.
 * @param pair - The student's pair for the test.
 * @param test - The test's counts.
 */
export function toDoWord(
  pair: PairGradingResult,
  test: TestGradingCounts,
): ToDoWord {
  const { title, progress, tone, action } = toDoParts(pair, test);
  return {
    label: progress === null ? title : `${title} · ${progress} answered`,
    tone,
    action,
  };
}

/** What a student sees in a course page row: status word, score cell, action. */
export interface CourseRowWord {
  label: string;
  tone: StudentWordTone;
  action: StudentAction;
  /** "91 / 100", "No grade" or "—". */
  score: string;
  group: CourseRowGroup | null;
}

/**
 * The words of one course page row. A score shows only when `visibleScore` is
 * given, which the caller takes from the results the student may see.
 * @param pair - The student's pair for the test.
 * @param test - The test's counts.
 * @param visibleScore - The whole-number score the student may see, or null.
 */
export function courseRowWord(
  pair: PairGradingResult,
  test: TestGradingCounts,
  visibleScore: number | null,
): CourseRowWord {
  const scoreCell = visibleScore === null ? "—" : `${visibleScore} / 100`;
  // An open redo beats every other word and keeps the old score only when it was released
  if (pair.redoRequested) {
    return {
      label: "Redo requested",
      tone: StudentWordTone.Amber,
      action: startOrContinue(pair, test),
      score: scoreCell,
      group: CourseRowGroup.ToDo,
    };
  }
  if (test.questionCount === 0) {
    return {
      label: "Not started",
      tone: StudentWordTone.Grey,
      action: StudentAction.Open,
      score: "—",
      group: null,
    };
  }
  if (pair.submittedAt === null) {
    const { title, progress, tone, action } = toDoParts(pair, test);
    return {
      label: progress === null ? title : `${title} · ${progress}`,
      tone,
      action,
      score: "—",
      group: CourseRowGroup.ToDo,
    };
  }
  if (test.isPractice) {
    return {
      label: PRACTICE_WORD,
      tone: StudentWordTone.Grey,
      action: StudentAction.Open,
      score: "No grade",
      group: null,
    };
  }
  if (visibleScore !== null) {
    return {
      label: "Graded",
      tone: StudentWordTone.Green,
      action: StudentAction.SeeResult,
      score: scoreCell,
      group: CourseRowGroup.Graded,
    };
  }
  return {
    label: "Submitted — waiting for grades",
    tone: StudentWordTone.Amber,
    action: StudentAction.Open,
    score: "—",
    group: CourseRowGroup.Waiting,
  };
}

/**
 * The header badge of a test page: the same words a course row uses, for the
 * student-facing status.
 * @param status - The student-facing status (Graded only when grades are visible).
 * @param isPractice - Whether the test is a practice test.
 * @param questionCount - The test's live question count.
 * @param redoRequested - Whether the student has an open redo request.
 */
export function headerWord(
  status: TestStatus,
  isPractice: boolean,
  questionCount: number,
  redoRequested = false,
): { label: string; tone: StudentWordTone } {
  // An open redo beats every other word, as on the course row
  if (redoRequested) {
    return { label: "Redo requested", tone: StudentWordTone.Amber };
  }
  // A test with no questions is never to do, as its course row says
  if (questionCount === 0) {
    return { label: "Not started", tone: StudentWordTone.Grey };
  }
  switch (status) {
    case TestStatus.NotStarted:
      return { label: "To do", tone: StudentWordTone.Grey };
    case TestStatus.InProgress:
      return { label: "In progress", tone: StudentWordTone.Blue };
    case TestStatus.Submitted:
      return isPractice
        ? { label: PRACTICE_WORD, tone: StudentWordTone.Grey }
        : {
            label: "Submitted — waiting for grades",
            tone: StudentWordTone.Amber,
          };
    case TestStatus.Graded:
      return { label: "Graded", tone: StudentWordTone.Green };
  }
}

/** The filter chips above a course's tests. */
export enum CourseChip {
  All = "All",
  ToDo = "To do",
  Waiting = "Waiting",
  Graded = "Graded",
  Practice = "Practice",
}

/**
 * Whether a course row belongs under a chip. Membership follows the row's
 * words, so a redo that keeps its score is To do and not Graded, and a
 * submitted practice test is only under Practice.
 * @param row - The row's group and whether its test is practice.
 * @param chip - The chip to test.
 */
export function inChip(
  row: { group: CourseRowGroup | null; isPractice: boolean },
  chip: CourseChip,
): boolean {
  switch (chip) {
    case CourseChip.All:
      return true;
    case CourseChip.ToDo:
      return row.group === CourseRowGroup.ToDo;
    case CourseChip.Waiting:
      return row.group === CourseRowGroup.Waiting;
    case CourseChip.Graded:
      return row.group === CourseRowGroup.Graded;
    case CourseChip.Practice:
      return row.isPractice;
  }
}
