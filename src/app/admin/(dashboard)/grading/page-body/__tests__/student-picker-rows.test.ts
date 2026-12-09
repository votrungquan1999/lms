import type { PairGradingResult } from "src/lib/grading-count-service";
import { TestStatus } from "src/lib/test-status-service";
import { describe, expect, it } from "vitest";
import {
  buildStudentPickerRows,
  handedInIdsInOrder,
  matchesPickerSearch,
} from "../student-picker-rows";

describe("Feature: the grading picker lists students by nickname", () => {
  const rows = buildStudentPickerRows({
    students: [
      { id: "s-zed", name: "Zed", storedName: "Anh Tran", username: "zed" },
      {
        id: "s-olive",
        name: "Olive",
        storedName: "Nguyen Thi Olive",
        username: "olive",
      },
    ],
    pairs: new Map(),
    answers: new Map(),
    questionCount: 1,
    isPractice: false,
  });

  it("sorts by the shown name", () => {
    expect(rows.map((row) => row.name)).toEqual(["Olive", "Zed"]);
  });

  it("finds a student by the typed name, ignoring case and accents, as well as by nickname and @username", () => {
    const [olive] = rows;
    expect(matchesPickerSearch(olive, "NGUYEN")).toBe(true);
    expect(matchesPickerSearch(olive, "oli")).toBe(true);
    expect(matchesPickerSearch(olive, "@olive")).toBe(true);
    expect(matchesPickerSearch(olive, "zed")).toBe(false);
  });
});

describe("Feature: the arrows step through students in hand-in order", () => {
  const pair = (status: TestStatus, submittedAt: string): PairGradingResult =>
    ({
      status,
      submittedAt: new Date(submittedAt),
      answersLeft: 0,
      redoRequested: false,
    }) as unknown as PairGradingResult;

  const students = ["a", "b", "c", "d"].map((id) => ({
    id,
    name: id,
    storedName: id,
    username: id,
  }));

  const idsFor = (pairs: Map<string, PairGradingResult>) => {
    const rows = buildStudentPickerRows({
      students,
      pairs,
      answers: new Map(),
      questionCount: 1,
      isPractice: false,
    });
    return handedInIdsInOrder(rows, pairs);
  };

  it("keeps each student's place when a grade moves them from Needs grading to Graded", () => {
    const waiting = new Map([
      ["a", pair(TestStatus.Submitted, "2026-01-01T10:00:00Z")],
      ["b", pair(TestStatus.Submitted, "2026-01-01T11:00:00Z")],
      ["c", pair(TestStatus.Submitted, "2026-01-01T12:00:00Z")],
    ]);
    const bGraded = new Map(waiting);
    bGraded.set("b", pair(TestStatus.Graded, "2026-01-01T11:00:00Z"));

    expect(idsFor(waiting)).toEqual(["a", "b", "c"]);
    expect(idsFor(bGraded)).toEqual(["a", "b", "c"]);
  });

  it("breaks a tie on hand-in time by id and leaves out students who have not handed in", () => {
    const pairs = new Map([
      ["d", pair(TestStatus.Submitted, "2026-01-01T10:00:00Z")],
      ["c", pair(TestStatus.Graded, "2026-01-01T10:00:00Z")],
      ["a", pair(TestStatus.InProgress, "2026-01-01T09:00:00Z")],
    ]);

    expect(idsFor(pairs)).toEqual(["c", "d"]);
  });
});
