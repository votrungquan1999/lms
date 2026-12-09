import { formatVietnamDate } from "src/lib/format-date";
import {
  GradeReleaseKind,
  gradeReleaseState,
  gradeReleaseText,
} from "src/lib/release-state";
import type { Test } from "src/lib/test-service";

/** What students can see of one thing (grades or correct answers) and whether the teacher can still release it. */
export interface ReleaseState {
  text: string;
  canRelease: boolean;
}

/** "Released 3 Sep 2026"; the day is Vietnam's, so the text never depends on the server's or browser's time zone. */
function releasedText(date: Date): string {
  return `Released ${formatVietnamDate(date)}`;
}

/**
 * The release state of a test's grades. "Shown on submit" wins over a stored
 * release date, matching the course page's Tests tab; a per-student release
 * reads "Released to x of N" and leaves the rest releasable.
 * @param counts - Graded students who can see their grade, and all graded students.
 */
export function gradesState(
  test: Test,
  counts: { releasedTo: number; fullyGraded: number },
): ReleaseState {
  if (test.isPractice) {
    return { text: "None on a practice test", canRelease: false };
  }
  const state = gradeReleaseState(test, counts);
  if (state.kind === GradeReleaseKind.Released && test.gradesReleasedAt) {
    return { text: releasedText(test.gradesReleasedAt), canRelease: false };
  }
  if (state.kind === GradeReleaseKind.ShownOnSubmit) {
    return { text: "Shown on submit", canRelease: false };
  }
  return { text: gradeReleaseText(state), canRelease: true };
}

/** The release state of a test's correct answers; same precedence as the grades. */
export function correctAnswersState(test: Test): ReleaseState {
  if (test.isPractice) {
    return { text: "Shown as the student answers", canRelease: false };
  }
  if (test.showCorrectAnswerAfterSubmit) {
    return { text: "Shown on submit", canRelease: false };
  }
  if (test.correctAnswersReleasedAt) {
    return {
      text: releasedText(test.correctAnswersReleasedAt),
      canRelease: false,
    };
  }
  return { text: "Not released", canRelease: true };
}

/**
 * Which release button a place shows: the grades dialog while grades can be
 * released, the correct-answers confirm once only the answers are left,
 * nothing once everything is out.
 */
export function releaseControl(
  test: Test,
  counts: { releasedTo: number; fullyGraded: number },
): "grades" | "correctAnswers" | null {
  if (gradesState(test, counts).canRelease) return "grades";
  if (correctAnswersState(test).canRelease) return "correctAnswers";
  return null;
}
