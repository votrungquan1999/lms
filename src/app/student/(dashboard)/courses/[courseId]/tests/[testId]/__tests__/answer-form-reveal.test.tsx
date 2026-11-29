// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitAnswerAction } from "../actions";
import { AnswerForm } from "../answer-form";

vi.mock("../actions", () => ({ submitAnswerAction: vi.fn() }));
vi.mock("../answer-image-actions", () => ({
  requestAnswerImageUploadSlotsAction: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(submitAnswerAction).mockResolvedValue({
    success: true,
    message: "Answer submitted successfully",
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

const OPTIONS = [
  { id: "opt-1", text: "A" },
  { id: "opt-2", text: "B" },
];

const reveal = <section aria-label="Answer for question 1">Not quite</section>;

function renderChoiceForm() {
  return render(
    <AnswerForm
      testId="test-1"
      courseId="course-1"
      schoolId="school-a"
      questionId="q-1"
      questionType="single_select"
      options={OPTIONS}
      existingSelectedIds={["opt-1"]}
      reveal={reveal}
    />,
  );
}

describe("Feature: the practice reveal hides while the student edits", () => {
  it("shows no verdict for a pick that was saved a moment ago, before the page brings the new reveal", async () => {
    // Given a saved pick of A whose reveal is on screen
    const user = userEvent.setup();
    renderChoiceForm();
    expect(
      screen.getByRole("region", { name: "Answer for question 1" }),
    ).toBeInTheDocument();

    // When the student edits, picks B and saves
    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    await user.click(screen.getByRole("radio", { name: "B" }));
    await user.click(screen.getByRole("button", { name: "Submit answer" }));

    // Then the old verdict (built for A) is gone until the page refreshes
    expect(
      await screen.findByRole("button", { name: "Edit answer" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Answer for question 1" }),
    ).toBeNull();
  });

  it("hides the reveal while editing a choice answer and brings it back on Cancel", async () => {
    const user = userEvent.setup();
    renderChoiceForm();

    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    expect(
      screen.queryByRole("region", { name: "Answer for question 1" }),
    ).toBeNull();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("region", { name: "Answer for question 1" }),
    ).toBeInTheDocument();
  });

  it("hides the reveal of a written answer while editing and after a save of new text, and shows it again on Cancel", async () => {
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer="first try"
        reveal={reveal}
      />,
    );
    expect(
      screen.getByRole("region", { name: "Answer for question 1" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    expect(
      screen.queryByRole("region", { name: "Answer for question 1" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("region", { name: "Answer for question 1" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    await user.type(
      screen.getByPlaceholderText("Type your answer here..."),
      " and more",
    );
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(
      await screen.findByRole("button", { name: "Edit answer" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Answer for question 1" }),
    ).toBeNull();
  });

  it("shows the written reveal again when the student types a change and then presses Cancel", async () => {
    // Given a saved written answer whose reveal is on screen
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer="first try"
        reveal={reveal}
      />,
    );

    // When the student edits, types more and cancels
    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    await user.type(
      screen.getByPlaceholderText("Type your answer here..."),
      " and more",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Then the saved answer and its reveal are back
    expect(screen.getByText("first try")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Answer for question 1" }),
    ).toBeInTheDocument();
  });
});

describe("Feature: a saved written answer shows in the code style", () => {
  it("shows the saved text in the answer font, keeping indentation and scrolling long lines sideways", () => {
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer={"def f():\n    return 1"}
      />,
    );

    const saved = screen.getByText(/def f\(\):/);
    expect(saved.style.fontFamily).toContain("JetBrains Mono");
    expect(saved).toHaveClass("whitespace-pre", "overflow-x-auto");
  });
});
