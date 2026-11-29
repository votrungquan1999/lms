import { describe, expect, it } from "vitest";
import {
  buildStudentPickerRows,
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
