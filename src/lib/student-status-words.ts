import type {
  PairGradingResult,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import { TestStatus } from "src/lib/test-status-service";

export enum StudentWordTone {
  Grey = "grey",
  Blue = "blue",
}

export enum StudentAction {
  Start = "Start",
  Continue = "Continue",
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

/**
 * The status word and action of a test the student still has to do.
 * @param pair - The student's pair for the test.
 * @param test - The test's counts.
 */
export function toDoWord(
  pair: PairGradingResult,
  test: TestGradingCounts,
): ToDoWord {
  // A timed test with no start row shows the start page, so its action is Start
  const gateShows = test.timeLimitMinutes !== null && !pair.started;
  if (pair.status === TestStatus.InProgress) {
    return {
      label: `In progress · ${pair.answeredCount} of ${test.questionCount} answered`,
      tone: StudentWordTone.Blue,
      action: gateShows ? StudentAction.Start : StudentAction.Continue,
    };
  }
  return {
    label: "To do",
    tone: StudentWordTone.Grey,
    action: StudentAction.Start,
  };
}
