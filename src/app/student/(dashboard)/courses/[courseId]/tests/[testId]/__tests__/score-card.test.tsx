// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildQuestionResults, summarizeResults } from "../question-results";
import { ScoreCard } from "../score-card";

describe("Score card: how each question type went", () => {
  it("lists the types in the start page's order, says correct only for single choice, skips a zero partly right and leaves out a question not graded yet", () => {
    // Given questions of every type, listed out of order, plus a type the words do not know
    const questions = [
      { id: "photo", order: 1, type: "image_answer" },
      { id: "written-partial", order: 2, type: "free_text" },
      { id: "written-waiting", order: 3, type: "free_text" },
      { id: "single-full", order: 4, type: "single_select" },
      { id: "single-regraded", order: 5, type: "single_select" },
      { id: "single-blank", order: 6, type: "single_select" },
      { id: "multiple-full", order: 7, type: "multi_select" },
      { id: "legacy", order: 8, type: "legacy_type" },
    ];
    const answered = new Set(
      questions.map((q) => q.id).filter((id) => id !== "single-blank"),
    );
    const scores = new Map([
      ["photo", 100],
      ["written-partial", 60],
      ["single-full", 100],
      ["single-regraded", 50],
      ["multiple-full", 100],
      ["legacy", 100],
    ]);

    // When the card is drawn from those results
    render(
      <ScoreCard
        score={70}
        summary={summarizeResults(
          buildQuestionResults(questions, answered, scores),
        )}
        feedback={null}
      />,
    );

    // Then one clause per type, known types first in their order, the unknown one last by its raw name
    expect(
      screen.getByText(
        "Single choice: 1 of 3 correct · Multiple choice: 1 of 1 full marks · Written: 0 of 1 full marks, 1 partly right · Photo: 1 of 1 full marks · Legacy_type: 1 of 1 full marks",
      ),
    ).toBeInTheDocument();
    // And the regraded single choice counts as partly right, the blank one as wrong, the waiting one in none
    expect(screen.getByText("4 full marks")).toBeInTheDocument();
    expect(screen.getByText("2 partly right")).toBeInTheDocument();
    expect(screen.getByText("1 wrong")).toBeInTheDocument();
  });
});
