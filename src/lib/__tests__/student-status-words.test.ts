import type {
  PairGradingResult,
  TestGradingCounts,
} from "src/lib/grading-count-service";
import {
  CourseRowGroup,
  courseRowWord,
  headerWord,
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

describe("courseRowWord", () => {
  const handedIn = { submittedAt: new Date("2026-11-01T08:00:00Z") };

  it("gives each kind of row its words, score cell, action and group", () => {
    const row = (
      p: Partial<PairGradingResult>,
      t: Partial<TestGradingCounts>,
      score: number | null = null,
    ) => courseRowWord(pair(p), test(t), score);

    expect(row({}, {})).toMatchObject({
      label: "To do",
      action: StudentAction.Start,
      score: "—",
      group: CourseRowGroup.ToDo,
    });
    expect(
      row(
        { status: TestStatus.InProgress, answeredCount: 5, started: true },
        {},
      ),
    ).toMatchObject({
      label: "In progress · 5 of 17",
      action: StudentAction.Continue,
      group: CourseRowGroup.ToDo,
    });
    expect(
      row({ status: TestStatus.Submitted, ...handedIn }, {}),
    ).toMatchObject({
      label: "Submitted — waiting for grades",
      action: StudentAction.Open,
      score: "—",
      group: CourseRowGroup.Waiting,
    });
    expect(
      row({ status: TestStatus.Graded, gradedHidden: true, ...handedIn }, {}),
    ).toMatchObject({ group: CourseRowGroup.Waiting, score: "—" });
    expect(
      row({ status: TestStatus.Graded, ...handedIn }, {}, 84),
    ).toMatchObject({
      label: "Graded",
      action: StudentAction.SeeResult,
      score: "84 / 100",
      group: CourseRowGroup.Graded,
    });
    expect(
      row({ status: TestStatus.Submitted, ...handedIn }, { isPractice: true }),
    ).toMatchObject({
      label: "Submitted · practice",
      score: "No grade",
      action: StudentAction.Open,
      group: null,
    });
    expect(row({}, { questionCount: 0 })).toMatchObject({
      action: StudentAction.Open,
      score: "—",
      group: null,
    });
  });

  it("lets an open redo beat every word, keeping a released score and offering Start only when the start page will show", () => {
    const redo = {
      status: TestStatus.InProgress,
      redoRequested: true,
      ...handedIn,
    };
    expect(courseRowWord(pair(redo), test(), 80)).toMatchObject({
      label: "Redo requested",
      score: "80 / 100",
      action: StudentAction.Continue,
      group: CourseRowGroup.ToDo,
    });
    expect(courseRowWord(pair(redo), test(), null).score).toBe("—");
    expect(
      courseRowWord(pair(redo), test({ timeLimitMinutes: 45 }), null).action,
    ).toBe(StudentAction.Start);
  });
});

describe("headerWord", () => {
  it("uses the course row words for the student-facing status", () => {
    expect(headerWord(TestStatus.NotStarted, false, 17).label).toBe("To do");
    expect(headerWord(TestStatus.Submitted, false, 17).label).toBe(
      "Submitted — waiting for grades",
    );
    expect(headerWord(TestStatus.Submitted, true, 17).label).toBe(
      "Submitted · practice",
    );
    expect(headerWord(TestStatus.Graded, false, 17).label).toBe("Graded");
  });

  it("reads a test with no questions as its course row does, never To do", () => {
    const row = courseRowWord(pair(), test({ questionCount: 0 }), null);
    expect(row.label).toBe("Not started");
    expect(headerWord(TestStatus.NotStarted, false, 0)).toEqual({
      label: row.label,
      tone: row.tone,
    });
  });
});
