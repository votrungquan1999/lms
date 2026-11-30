import { describe, expect, it } from "vitest";
import { buildQuestionResults } from "../question-results";

describe("buildQuestionResults", () => {
  it("lets a grade decide, counts a blank question as wrong and leaves an answer with no grade not graded yet", () => {
    // Given five questions: graded 100, 99.5 and 0, one blank, one answered without a grade
    const questions = [1, 2, 3, 4, 5].map((order) => ({
      id: `q${order}`,
      order,
      type: "free_text" as const,
    }));
    const answered = new Set(["q1", "q2", "q3", "q5"]);
    const scores = new Map([
      ["q1", 100],
      ["q2", 99.5],
      ["q3", 0],
    ]);

    // When the results are built
    const results = buildQuestionResults(questions, answered, scores);

    // Then each question lands on its own result
    expect(results.map((r) => [r.order, r.score, r.result])).toEqual([
      [1, 100, "full"],
      [2, 99.5, "partial"],
      [3, 0, "wrong"],
      [4, 0, "wrong"],
      [5, null, "not-graded-yet"],
    ]);
  });

  it("lets a grade win over a missing answer, as when the teacher graded a question the student left blank", () => {
    const results = buildQuestionResults(
      [{ id: "q1", order: 1, type: "free_text" }],
      new Set(),
      new Map([["q1", 40]]),
    );
    expect(results[0]).toMatchObject({ score: 40, result: "partial" });
  });
});
