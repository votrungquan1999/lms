// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { Grade } from "src/lib/grade-service";
import type { FreeTextQuestion } from "src/lib/question-service";
import { TestStatus } from "src/lib/test-status-service";
import { describe, expect, it } from "vitest";
import { GradedQuestion } from "../graded-question";

const question: FreeTextQuestion = {
  id: "q-1",
  testId: "test-1",
  title: "Reverse a string",
  content: "Write a function that reverses a string.",
  order: 1,
  createdAt: new Date("2026-01-01"),
  weight: 1,
  media: [],
  type: "free_text",
  explanation: "Walk the string from the end.",
};

const gradeOf = (score: number): Grade => ({
  id: "g-1",
  testId: "test-1",
  questionId: "q-1",
  studentId: "student-1",
  score,
  feedback: "Nice clean loop.",
  solution: null,
  gradedAt: new Date("2026-01-02"),
});

function renderCard(score: number) {
  return render(
    <GradedQuestion
      question={question}
      studentAnswer={{ type: "free_text", text: "my reversed string code" }}
      grade={gradeOf(score)}
      isMC={false}
      options={[]}
      mode="plain"
      correctAnswersVisible={true}
      testStatus={TestStatus.Graded}
    />,
  );
}

describe("GradedQuestion card", () => {
  it("on a full-marks card folds only the question and keeps the answer, feedback and explanation in that order", () => {
    renderCard(100);

    expect(screen.getByText("100 / 100")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show question" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByText("Write a function that reverses a string."),
    ).not.toBeInTheDocument();

    const text = document.body.textContent ?? "";
    const positions = ["Your answer", "Teacher feedback", "Explanation"].map(
      (label) => text.indexOf(label),
    );
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((x, y) => x - y));
    expect(screen.getByText("Nice clean loop.")).toBeInTheDocument();
    expect(
      screen.getByText("Walk the string from the end."),
    ).toBeInTheDocument();
  });

  it("on a partly-right card keeps the question open", () => {
    renderCard(60);

    expect(screen.getByText("60 / 100")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide question" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText("Write a function that reverses a string."),
    ).toBeInTheDocument();
  });
});
