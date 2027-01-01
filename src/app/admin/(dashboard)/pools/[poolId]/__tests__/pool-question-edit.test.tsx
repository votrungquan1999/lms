// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  PoolFreeTextQuestion,
  PoolMultiSelectQuestion,
  PoolQuestion,
  PoolSingleSelectQuestion,
} from "src/lib/pool-question-service";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestUploadSlotsAction } from "../../../courses/[courseId]/tests/[testId]/question-media-actions";
import {
  deletePoolQuestionAction,
  updatePoolQuestionAction,
} from "../../pool-question-actions";
import {
  DeletePoolQuestionButton,
  PoolQuestionEditButton,
} from "../pool-question-edit.state";

beforeEach(() => {
  vi.clearAllMocks();
});

vi.mock(
  "../../../courses/[courseId]/tests/[testId]/question-media-actions",
  () => ({ requestUploadSlotsAction: vi.fn() }),
);

vi.mock("../../pool-question-actions", () => ({
  updatePoolQuestionAction: vi.fn(),
  deletePoolQuestionAction: vi.fn(),
}));

/** Renders the question's Edit button, opens its modal and returns the dialog. */
async function openEditModal(question: PoolQuestion): Promise<HTMLElement> {
  render(<PoolQuestionEditButton question={question} poolId="pool-1" />);
  await userEvent.click(screen.getByRole("button", { name: /^edit$/i }));
  return screen.findByRole("dialog", { name: /edit question/i });
}

/** Builds a minimal free_text pool question for the edit-panel tests. */
function freeTextQuestion(
  overrides: Partial<PoolFreeTextQuestion> = {},
): PoolFreeTextQuestion {
  return {
    id: "pq-1",
    poolId: "pool-1",
    title: "Explain gravity",
    content: "In your own words.",
    order: 1,
    createdAt: new Date(0),
    weight: 1,
    media: [],
    type: "free_text",
    ...overrides,
  };
}

/** Builds a minimal single_select pool question for the options-editor tests. */
function singleSelectQuestion(
  options: { text: string; isCorrect: boolean }[],
): PoolSingleSelectQuestion {
  return {
    id: "pq-2",
    poolId: "pool-1",
    title: "Pick the capital",
    content: "Choose one.",
    order: 1,
    createdAt: new Date(0),
    weight: 1,
    media: [],
    type: "single_select",
    mcGradingStrategy: "all_or_nothing",
    options: options.map((o, i) => ({ id: `opt-${i}`, ...o })),
  };
}

describe("Feature: Pool question edit panel (Step 30)", () => {
  it("shows the pool question's current title and body, and saves a correction to them", async () => {
    const user = userEvent.setup();
    vi.mocked(updatePoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question updated",
    });
    const question = freeTextQuestion();

    const dialog = await openEditModal(question);

    expect(
      within(dialog).getByDisplayValue("Explain gravity"),
    ).toBeInTheDocument();

    await user.clear(within(dialog).getByDisplayValue("Explain gravity"));
    await user.type(
      within(dialog).getByLabelText(/title/i),
      "Explain gravity (revised)",
    );
    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const submitted = vi.mocked(updatePoolQuestionAction).mock
      .calls[0][1] as FormData;
    expect(submitted.get("title")).toBe("Explain gravity (revised)");
    expect(submitted.get("poolQuestionId")).toBe("pq-1");
  });

  it("shows and edits a single_select pool question's options, preserving the kept option's id", async () => {
    const user = userEvent.setup();
    vi.mocked(updatePoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question updated",
    });
    const question = singleSelectQuestion([
      { text: "Paris", isCorrect: true },
      { text: "London", isCorrect: false },
    ]);

    const dialog = await openEditModal(question);

    expect(within(dialog).getByDisplayValue("Paris")).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("London")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const submitted = vi.mocked(updatePoolQuestionAction).mock
      .calls[0][1] as FormData;
    const submittedOptions = JSON.parse(submitted.get("options") as string) as {
      id?: string;
      text: string;
      isCorrect: boolean;
    }[];
    expect(submittedOptions).toEqual([
      { id: "opt-0", text: "Paris", isCorrect: true },
      { id: "opt-1", text: "London", isCorrect: false },
    ]);
  });

  it("shows the same answer-display heading and wording as the test settings panel, without a pool-specific suffix", async () => {
    const question = freeTextQuestion();

    const dialog = await openEditModal(question);

    expect(
      within(dialog).getByText("How students see their answer"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("radio", { name: "Use test setting" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("radio", { name: "Side-by-side comparison" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("radio", {
        name: "Correct answer written out plainly",
      }),
    ).toBeInTheDocument();
  });
});

describe("Feature: Pool question edit panel — grading strategy", () => {
  it("starts on the question's stored grading strategy and submits a changed choice", async () => {
    const user = userEvent.setup();
    vi.mocked(updatePoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question updated",
    });
    const question: PoolMultiSelectQuestion = {
      id: "pq-3",
      poolId: "pool-1",
      title: "Pick the prime numbers",
      content: "Choose all that apply.",
      order: 1,
      createdAt: new Date(0),
      weight: 1,
      media: [],
      type: "multi_select",
      // Stored as partial, not the control's own All or nothing fallback.
      mcGradingStrategy: "partial",
      options: [
        { id: "opt-0", text: "2", isCorrect: true },
        { id: "opt-1", text: "3", isCorrect: true },
        { id: "opt-2", text: "4", isCorrect: false },
      ],
    };

    const dialog = await openEditModal(question);

    expect(
      within(dialog).getByRole("radio", { name: "Partial credit" }),
    ).toBeChecked();

    await user.click(
      within(dialog).getByRole("radio", { name: "All or nothing" }),
    );
    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const submitted = vi.mocked(updatePoolQuestionAction).mock
      .calls[0][1] as FormData;
    expect(submitted.get("mcGradingStrategy")).toBe("all_or_nothing");
  });

  it("hides the grading control for a single_select pool question", async () => {
    const question = singleSelectQuestion([
      { text: "Paris", isCorrect: true },
      { text: "London", isCorrect: false },
    ]);

    const dialog = await openEditModal(question);

    expect(
      within(dialog).queryByRole("radio", { name: "All or nothing" }),
    ).not.toBeInTheDocument();
  });
});

describe("Feature: Pool question edit panel — a refused save keeps what's on screen", () => {
  it("keeps the typed title, content and a newly-ticked correct-answer marker on screen", async () => {
    const user = userEvent.setup();
    vi.mocked(updatePoolQuestionAction).mockResolvedValue({
      success: false,
      message: "Refused",
    });
    const question = singleSelectQuestion([
      { text: "Paris", isCorrect: true },
      { text: "London", isCorrect: false },
    ]);

    const dialog = await openEditModal(question);

    await user.clear(within(dialog).getByDisplayValue("Pick the capital"));
    await user.type(
      within(dialog).getByLabelText(/title/i),
      "Pick the capital (revised)",
    );
    const optionCheckbox = within(dialog).getByRole("radio", {
      name: /mark option 2 correct/i,
    });
    await user.click(optionCheckbox);
    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    await within(dialog).findByRole("alert");

    // Read immediately after the refusal — retyping would append to
    // whatever a reset left behind, masking the bug this pins.
    expect(within(dialog).getByLabelText(/title/i)).toHaveValue(
      "Pick the capital (revised)",
    );
    expect(optionCheckbox).toBeChecked();
  });
});

describe("Feature: a lost login on the pool question forms shows a Sign in link", () => {
  it("shows the Sign in link in the edit panel when the save finds the login ended", async () => {
    const user = userEvent.setup();
    vi.mocked(updatePoolQuestionAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to save the question.",
    });

    const dialog = await openEditModal(freeTextQuestion());
    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to save the question.",
    );
    expect(
      within(dialog).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/admin/login");
  });

  it("shows the Sign in link in the edit panel when the login ended while a picture was uploading", async () => {
    const user = userEvent.setup();
    vi.mocked(requestUploadSlotsAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to upload the picture.",
    });

    const dialog = await openEditModal(freeTextQuestion());
    await user.upload(
      within(dialog).getByLabelText("Pictures and video"),
      new File(["png"], "a.png", { type: "image/png" }),
    );
    await user.click(within(dialog).getByRole("button", { name: /^save$/i }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to upload the picture.",
    );
    expect(
      within(dialog).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/admin/login");
    expect(updatePoolQuestionAction).not.toHaveBeenCalled();
  });

  it("shows the Sign in link by the delete button when the delete finds the login ended", async () => {
    const user = userEvent.setup();
    vi.mocked(deletePoolQuestionAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to delete the question.",
    });

    render(<DeletePoolQuestionButton poolQuestionId="pq-1" poolId="pool-1" />);
    await user.click(screen.getByRole("button", { name: /delete question/i }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: /^delete$/i,
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to delete the question.",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });
});

describe("Feature: Delete pool question button (Step 30)", () => {
  it("deletes the pool question on confirm", async () => {
    const user = userEvent.setup();
    vi.mocked(deletePoolQuestionAction).mockResolvedValue({
      success: true,
      message: "Question deleted",
    });

    render(<DeletePoolQuestionButton poolQuestionId="pq-1" poolId="pool-1" />);

    await user.click(screen.getByRole("button", { name: /delete question/i }));
    const confirm = within(await screen.findByRole("alertdialog")).getByRole(
      "button",
      { name: /^delete$/i },
    );
    expect(confirm).toHaveClass("text-destructive");
    expect(confirm).not.toHaveClass("bg-primary");
    await user.click(confirm);

    await waitFor(() => {
      expect(deletePoolQuestionAction).toHaveBeenCalled();
    });
    const submitted = vi.mocked(deletePoolQuestionAction).mock
      .calls[0][1] as FormData;
    expect(submitted.get("poolQuestionId")).toBe("pq-1");
    expect(submitted.get("poolId")).toBe("pool-1");
  });
});
