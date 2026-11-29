import type {
  PairGradingResult,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import {
  isToDo,
  StudentAction,
  StudentWordTone,
  toDoWord,
} from "src/lib/student-status-words";
import { TestStatus } from "src/lib/test-status-service";
import { describe, expect, it } from "vitest";

function pair(overrides: Partial<PairGradingResult> = {}): PairGradingResult {
  return {
    testId: "t1",
    studentId: "s1",
    status: TestStatus.NotStarted,
    answersLeft: 0,
    submittedAt: null,
    gradedHidden: false,
    assumedHandIn: false,
    redoRequested: false,
    answeredCount: 0,
    started: false,
    ...overrides,
  };
}

function test(overrides: Partial<TestGradingCounts> = {}): TestGradingCounts {
  return {
    questionCount: 17,
    timeLimitMinutes: null,
    ...overrides,
  } as TestGradingCounts;
}

describe("toDoWord", () => {
  it("says To do with Start for a test not begun", () => {
    expect(toDoWord(pair(), test())).toEqual({
      label: "To do",
      tone: StudentWordTone.Grey,
      action: StudentAction.Start,
    });
  });

  it("says how many questions are answered, with Continue, for a test in progress", () => {
    expect(
      toDoWord(
        pair({
          status: TestStatus.InProgress,
          answeredCount: 5,
          started: true,
        }),
        test(),
      ),
    ).toEqual({
      label: "In progress · 5 of 17 answered",
      tone: StudentWordTone.Blue,
      action: StudentAction.Continue,
    });
  });

  it("offers Start, not Continue, when a timed test's start page will show", () => {
    const word = toDoWord(
      pair({ status: TestStatus.InProgress, answeredCount: 2, started: false }),
      test({ timeLimitMinutes: 45 }),
    );
    expect(word.action).toBe(StudentAction.Start);
  });
});

describe("isToDo", () => {
  it("leaves out a test with no questions and a handed-in test", () => {
    expect(isToDo(pair(), test({ questionCount: 0 }))).toBe(false);
    expect(isToDo(pair({ status: TestStatus.Submitted }), test())).toBe(false);
    expect(isToDo(pair({ status: TestStatus.Graded }), test())).toBe(false);
    expect(isToDo(pair({ status: TestStatus.InProgress }), test())).toBe(true);
  });
});
