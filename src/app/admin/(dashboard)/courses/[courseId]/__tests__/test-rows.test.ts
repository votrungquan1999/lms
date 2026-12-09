import type {
  SchoolGradingCounts,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import type { Test } from "src/lib/test-service";
import { describe, expect, it } from "vitest";
import { buildTestRows, PillTone } from "../(tabs)/test-rows";

const NOW = new Date("2026-03-10T12:00:00Z");

const test = {
  id: "t1",
  courseId: "c1",
  title: "Quiz",
  description: "",
  showCorrectAnswerAfterSubmit: false,
  showGradeAfterSubmit: false,
  timeLimitMinutes: null,
  isPractice: false,
  answerRevealMode: "plain",
  correctAnswersReleasedAt: null,
  gradesReleasedAt: null,
  createdAt: NOW,
} as Test;

function countsFor(overrides: Partial<TestGradingCounts>): SchoolGradingCounts {
  return {
    waiting: 0,
    testsReadyToRelease: 0,
    courses: [
      {
        courseId: "c1",
        title: "Course",
        createdAt: NOW,
        students: 5,
        tests: 1,
        waiting: 0,
        testsWaiting: 0,
        testsReadyToRelease: 0,
        oldestWaitingAt: null,
      },
    ],
    tests: [
      {
        testId: "t1",
        title: "Quiz",
        courseId: "c1",
        createdAt: NOW,
        isPractice: false,
        timeLimitMinutes: null,
        showGradeAfterSubmit: false,
        gradesReleasedAt: null,
        questionCount: 4,
        typeCounts: {
          free_text: 4,
          single_select: 0,
          multi_select: 0,
          image_answer: 0,
        },
        statusCounts: {} as TestGradingCounts["statusCounts"],
        submitted: 2,
        waiting: 1,
        answersLeft: 3,
        redoWaiting: 0,
        fullyGraded: 1,
        oldestWaitingAt: new Date("2026-03-09T09:00:00Z"),
        oldestWaitingStudentId: "s1",
        oldestWaitingStudentName: "Olive",
        gradedHidden: 0,
        releasedTo: 0,
        readyToRelease: false,
        ...overrides,
      },
    ],
    pairs: [],
  };
}

describe("Feature: the Needs your action line on the Tests tab", () => {
  it("names who waited longest and when, without repeating the answer and question counts", () => {
    // Given a test where one student has waited since yesterday
    const [row] = buildTestRows([test], countsFor({}), NOW);

    // Then the line holds only the oldest waiting student and when they handed in
    expect(row.actionLine).toBe("Oldest: Olive, yesterday");
  });

  it("falls back to a plain word when no hand-in time is known", () => {
    const [row] = buildTestRows(
      [test],
      countsFor({ oldestWaitingAt: null }),
      NOW,
    );

    expect(row.actionLine).toBe("Oldest: Olive, earlier");
  });
});

describe("Feature: the Grading cell on the Tests tab", () => {
  it("shows a dash when nothing is submitted", () => {
    const [row] = buildTestRows(
      [test],
      countsFor({ submitted: 0, waiting: 0, fullyGraded: 0 }),
      NOW,
    );

    expect(row.grading.text).toBe("—");
    expect(row.grading.tone).toBe(PillTone.Plain);
  });
});
