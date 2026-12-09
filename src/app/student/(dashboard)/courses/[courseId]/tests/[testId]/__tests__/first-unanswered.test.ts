import { describe, expect, it } from "vitest";
import { firstUnansweredOrder } from "../first-unanswered";

const questions = [
  { id: "a", order: 1 },
  { id: "b", order: 2 },
  { id: "c", order: 3 },
];

describe("firstUnansweredOrder", () => {
  it("picks the first question without a saved answer", () => {
    expect(firstUnansweredOrder(questions, ["a", "c"])).toBe(2);
  });

  it("stays at the top on a first visit", () => {
    expect(firstUnansweredOrder(questions, [])).toBeNull();
  });

  it("has nothing to resume once every question is answered", () => {
    expect(firstUnansweredOrder(questions, ["a", "b", "c"])).toBeNull();
  });
});
