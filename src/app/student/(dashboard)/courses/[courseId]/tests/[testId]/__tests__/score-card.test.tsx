// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { QuestionType } from "src/lib/question-service";
import { describe, expect, it } from "vitest";
import { buildQuestionResults, summarizeResults } from "../question-results";
import { ScoreCard } from "../score-card";

describe("Score card: how each question type went", () => {
  it("lists the types in the start page's order, says correct only for single choice, skips a zero partly right and leaves out a question not graded yet", () => {
    // Given questions of every type, listed out of order
    const questions: { id: string; order: number; type: QuestionType }[] = [
      { id: "photo", order: 1, type: "image_answer" },
      { id: "written-partial", order: 2, type: "free_text" },
      { id: "written-waiting", order: 3, type: "free_text" },
      { id: "single-full", order: 4, type: "single_select" },
      { id: "single-regraded", order: 5, type: "single_select" },
      { id: "single-blank", order: 6, type: "single_select" },
      { id: "multiple-full", order: 7, type: "multi_select" },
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
    ]);

    // When the card is drawn from those results
    render(
      <ScoreCard
        summary={summarizeResults(
          buildQuestionResults(questions, answered, scores),
        )}
        feedback={null}
        correctAnswersHeld={false}
      />,
    );

    // Then one clause per type, in the start page's order
    expect(
      screen.getByText(
        "Single choice: 1 of 3 correct · Multiple choice: 1 of 1 full marks · Written: 0 of 1 full marks, 1 partly right · Photo: 1 of 1 full marks",
      ),
    ).toBeInTheDocument();
  });
});
