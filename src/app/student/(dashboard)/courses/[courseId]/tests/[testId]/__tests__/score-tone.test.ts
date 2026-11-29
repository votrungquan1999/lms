import { describe, expect, it } from "vitest";
import { getScoreTone, ScoreTone } from "../score-tone";

describe("getScoreTone", () => {
  it("maps full marks to success, zero to destructive and anything between, even 99.5, to warning", () => {
    expect(getScoreTone(100)).toBe(ScoreTone.Success);
    expect(getScoreTone(99.5)).toBe(ScoreTone.Warning);
    expect(getScoreTone(1)).toBe(ScoreTone.Warning);
    expect(getScoreTone(0)).toBe(ScoreTone.Destructive);
  });
});
