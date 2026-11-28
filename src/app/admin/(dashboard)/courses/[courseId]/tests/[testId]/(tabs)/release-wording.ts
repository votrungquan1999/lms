import { formatVietnamDate } from "src/lib/format-date";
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
 * release date, matching the course page's Tests tab.
 */
export function gradesState(test: Test): ReleaseState {
  if (test.isPractice) {
    return { text: "None on a practice test", canRelease: false };
  }
  if (test.showGradeAfterSubmit) {
    return { text: "Shown on submit", canRelease: false };
  }
  if (test.gradesReleasedAt) {
    return { text: releasedText(test.gradesReleasedAt), canRelease: false };
  }
  return { text: "Not released", canRelease: true };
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

/** The header badge: the grades state without the date. */
export function gradesBadge(test: Test): string {
  if (test.isPractice) return "Practice test";
  if (test.showGradeAfterSubmit) return "Shown on submit";
  return test.gradesReleasedAt ? "Released" : "Not released";
}
