// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ByQuestionStrip } from "../(tabs)/submissions/by-question-strip.ui";

/**
 * Feature: the By question strip's summary line
 * As a teacher whose test has one hand-in
 * I want the line to read in the singular
 * So that "1 submitted students" never shows.
 */
describe("Feature: By question strip wording", () => {
  it("reads one submitted student and one waiting answer in the singular, and sends a waiting box to grading by question", () => {
    // Given one student handed in a written question and nothing else
    render(
      <ByQuestionStrip
        courseId="course-1"
        testId="test-1"
        summary={{
          submittedCount: 1,
          waitingTotal: 1,
          questions: [
            {
              questionId: "q1",
              order: 1,
              type: "free_text",
              state: "waiting",
              waiting: 1,
              graded: 0,
            },
          ],
        }}
      />,
    );

    // Then the line counts one student and one answer
    expect(
      screen.getByText("Across the 1 submitted student · 1 answer waiting"),
    ).toBeInTheDocument();

    // And the waiting box says so and opens grading on its own question
    expect(
      screen.getByRole("link", { name: "Q1, 1 answer waiting" }),
    ).toHaveAttribute(
      "href",
      "/admin/courses/course-1/tests/test-1/grading?mode=question&questionId=q1",
    );
  });

  it("opens each written question's box on that question", () => {
    render(
      <ByQuestionStrip
        courseId="course-1"
        testId="test-1"
        summary={{
          submittedCount: 1,
          waitingTotal: 1,
          questions: [
            {
              questionId: "q1",
              order: 1,
              type: "free_text",
              state: "waiting",
              waiting: 1,
              graded: 0,
            },
            {
              questionId: "q2",
              order: 2,
              type: "free_text",
              state: "graded",
              waiting: 0,
              graded: 1,
            },
          ],
        }}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Q2, 1 of 1 answer graded" }),
    ).toHaveAttribute(
      "href",
      "/admin/courses/course-1/tests/test-1/grading?mode=question&questionId=q2",
    );
  });

  it("names the unit in its legend and leaves out states with no questions", () => {
    render(
      <ByQuestionStrip
        courseId="course-1"
        testId="test-1"
        summary={{
          submittedCount: 1,
          waitingTotal: 1,
          questions: [
            {
              questionId: "q1",
              order: 1,
              type: "free_text",
              state: "waiting",
              waiting: 1,
              graded: 0,
            },
          ],
        }}
      />,
    );

    expect(screen.getByText("Questions with answers waiting 1")).toBeVisible();
    expect(screen.queryByText(/Auto-graded/)).not.toBeInTheDocument();
    expect(screen.queryByText(/All answers graded/)).not.toBeInTheDocument();
  });
});
