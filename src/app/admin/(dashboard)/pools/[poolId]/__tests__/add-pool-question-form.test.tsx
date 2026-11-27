// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { addPoolQuestionAction } from "../../pool-question-actions";
import { AddPoolQuestionForm } from "../add-pool-question-form";

vi.mock("../../pool-question-actions", () => ({
  addPoolQuestionAction: vi.fn(),
}));

vi.mock(
  "../../../courses/[courseId]/tests/[testId]/question-media-actions",
  () => ({
    requestUploadSlotsAction: vi.fn(),
  }),
);

/**
 * Feature: Add Pool Question Form
 * As an admin
 * I want a form to author questions inside a pool
 * So that I can build a reusable question bank.
 */

describe("Feature: Add Pool Question Form", () => {
  it("displays title field, content textarea, and submit button", () => {
    render(<AddPoolQuestionForm poolId="pool-1" />);

    expect(screen.getByLabelText("Question Title")).toBeInTheDocument();
    expect(screen.getByLabelText("Content (Markdown)")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add Question" }),
    ).toBeInTheDocument();
  });

  it("reveals the MC options builder when a select type is chosen", async () => {
    const user = userEvent.setup();
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.click(screen.getByRole("button", { name: /single choice/i }));

    expect(screen.getByPlaceholderText("Option 1")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Option 2")).toBeInTheDocument();
  });

  it("keeps the typed title, content and the ticked correct-answer marker on screen when the submit is refused", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockClear();
    vi.mocked(addPoolQuestionAction).mockResolvedValue({
      success: false,
      message: "Refused",
    });
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.click(screen.getByRole("button", { name: /multiple choice/i }));
    await user.type(screen.getByLabelText("Question Title"), "Closures");
    await user.type(
      screen.getByLabelText("Content (Markdown)"),
      "Choose all that apply.",
    );
    await user.click(
      screen.getByRole("checkbox", { name: /mark option 1 correct/i }),
    );
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    await screen.findByRole("alert");

    // Read immediately after the refusal — retyping would append to
    // whatever a reset left behind, masking the bug this pins.
    expect(screen.getByLabelText("Question Title")).toHaveValue("Closures");
    expect(screen.getByLabelText("Content (Markdown)")).toHaveValue(
      "Choose all that apply.",
    );
    expect(
      screen.getByRole("checkbox", { name: /mark option 1 correct/i }),
    ).toBeChecked();
  });

  it("does not invoke the add action when the title is empty", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockClear();
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.click(screen.getByRole("button", { name: "Add Question" }));

    expect(addPoolQuestionAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a success message after a question is added", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question added to pool",
    });
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.type(screen.getByLabelText("Question Title"), "Closures");
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    expect(
      await screen.findByText("Question added to pool"),
    ).toBeInTheDocument();
  });

  it("submits the picked answer-reveal choice, and omits it when left untouched", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockClear();
    vi.mocked(addPoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question added to pool",
    });
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.type(screen.getByLabelText("Question Title"), "Closures");
    await user.click(
      screen.getByRole("radio", {
        name: /correct answer written out plainly/i,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    expect(
      await screen.findByText("Question added to pool"),
    ).toBeInTheDocument();
    const submittedForm = vi.mocked(addPoolQuestionAction).mock
      .calls[0][1] as FormData;
    expect(submittedForm.get("answerRevealMode")).toBe("plain");
  });

  it("sends the explicit 'use the test's setting' choice when the control is left untouched", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockClear();
    vi.mocked(addPoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question added to pool",
    });
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.type(screen.getByLabelText("Question Title"), "Closures");
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    expect(
      await screen.findByText("Question added to pool"),
    ).toBeInTheDocument();
    const submittedForm = vi.mocked(addPoolQuestionAction).mock
      .calls[0][1] as FormData;
    expect(submittedForm.get("answerRevealMode")).toBe("inherit");
  });

  it("hides the answer-reveal control once the question type is no longer free_text", async () => {
    const user = userEvent.setup();
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.click(screen.getByRole("button", { name: /single choice/i }));

    expect(
      screen.queryByRole("radio", {
        name: /correct answer written out plainly/i,
      }),
    ).not.toBeInTheDocument();
  });

  it("shows the grading control only for Multiple choice, defaults to All or nothing, and submits the chosen strategy", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockClear();
    vi.mocked(addPoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question added to pool",
    });
    render(<AddPoolQuestionForm poolId="pool-1" />);

    expect(
      screen.queryByRole("radio", { name: "All or nothing" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /single choice/i }));
    expect(
      screen.queryByRole("radio", { name: "All or nothing" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /multiple choice/i }));

    expect(screen.getByRole("radio", { name: "All or nothing" })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Partial credit" }));
    await user.type(screen.getByLabelText("Question Title"), "Closures");
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    expect(
      await screen.findByText("Question added to pool"),
    ).toBeInTheDocument();
    const submittedForm = vi.mocked(addPoolQuestionAction).mock
      .calls[0][1] as FormData;
    expect(submittedForm.get("mcGradingStrategy")).toBe("partial");
  });

  it("keeps the chosen grading strategy after a successful add, like the type", async () => {
    const user = userEvent.setup();
    vi.mocked(addPoolQuestionAction).mockClear();
    vi.mocked(addPoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question added to pool",
    });
    render(<AddPoolQuestionForm poolId="pool-1" />);

    await user.click(screen.getByRole("button", { name: /multiple choice/i }));
    await user.click(screen.getByRole("radio", { name: "Partial credit" }));
    await user.type(screen.getByLabelText("Question Title"), "Closures");
    await user.click(screen.getByRole("button", { name: "Add Question" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Question Title")).toHaveValue(""),
    );

    expect(
      screen.getByRole("button", { name: /multiple choice/i }),
    ).toHaveClass("bg-background");
    expect(screen.getByRole("radio", { name: "Partial credit" })).toBeChecked();
  });
});
