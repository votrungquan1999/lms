import { weightedMeanScore } from "src/lib/weighted-mean-score";
import { describe, expect, it } from "vitest";

describe("weightedMeanScore", () => {
  it("weights each question's score by its weight and rounds to a whole number", () => {
    const questions = [
      { id: "q1", weight: 3 },
      { id: "q2", weight: 1 },
    ];
    // (100 * 3 + 50 * 1) / 4 = 87.5, which rounds up
    expect(
      weightedMeanScore(
        questions,
        new Map([
          ["q1", 100],
          ["q2", 50],
        ]),
      ),
    ).toBe(88);
  });

  it("counts a question with no grade as 0 and a missing weight as 1", () => {
    const questions = [{ id: "q1" }, { id: "q2" }];
    expect(weightedMeanScore(questions, new Map([["q1", 90]]))).toBe(45);
  });

  it("is 0 when every weight is 0", () => {
    expect(
      weightedMeanScore([{ id: "q1", weight: 0 }], new Map([["q1", 100]])),
    ).toBe(0);
  });
});
