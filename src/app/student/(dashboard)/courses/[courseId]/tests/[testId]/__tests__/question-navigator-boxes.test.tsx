// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NavigatorQuestionBoxes } from "../question-navigator.ui";

describe("NavigatorQuestionBoxes", () => {
  it("marks only the first question's box as current before the page reports a scroll position", () => {
    // Given three questions, the second one answered, in a browser with no observer
    render(
      <NavigatorQuestionBoxes
        questions={[
          { id: "a", order: 1 },
          { id: "b", order: 2 },
          { id: "c", order: 3 },
        ]}
        answeredIds={["b"]}
      />,
    );

    // Then box 1 is current and says so; the others are not
    const first = screen.getByRole("link", {
      name: "Question 1, not answered, current",
    });
    expect(first).toHaveAttribute("aria-current", "true");
    expect(
      screen.getByRole("link", { name: "Question 2, answered" }),
    ).toHaveAttribute("aria-current", "false");
    expect(
      screen.getByRole("link", { name: "Question 3, not answered" }),
    ).toHaveAttribute("aria-current", "false");
  });
});
