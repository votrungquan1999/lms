// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  QuestionsPageProvider,
  useQuestionsPage,
} from "../(tabs)/questions-page.state";
import { QuestionsToolbar } from "../(tabs)/questions-toolbar";
import {
  addQuestionAction,
  deleteQuestionAction,
  importQuestionsAction,
} from "../actions";
import { DeleteQuestionButton } from "../question-edit.state";

vi.mock("../actions", () => ({
  addQuestionAction: vi.fn(),
  deleteQuestionAction: vi.fn(),
  importQuestionsAction: vi.fn(),
}));

vi.mock("../question-media-actions", () => ({
  requestUploadSlotsAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

/** Stands in for the Add question menu, which opens the dialogs. */
function DialogOpeners() {
  const { setCreateOpen, setJsonOpen } = useQuestionsPage();
  return (
    <>
      <button type="button" onClick={() => setJsonOpen(true)}>
        open import
      </button>
      <button type="button" onClick={() => setCreateOpen(true)}>
        open create
      </button>
    </>
  );
}

/** Renders the toolbar with a delete button beside it and imports a file, so the result line shows. */
async function renderWithImportResultShowing() {
  const user = userEvent.setup();
  vi.mocked(importQuestionsAction).mockResolvedValue({
    success: true,
    message: "Successfully imported 3 questions",
  });
  render(
    <QuestionsPageProvider>
      <DialogOpeners />
      <QuestionsToolbar testId="test-1" courseId="course-1" questionCount={3} />
      <DeleteQuestionButton
        questionId="q-1"
        testId="test-1"
        courseId="course-1"
        answeredCount={0}
      />
    </QuestionsPageProvider>,
  );
  await user.click(screen.getByRole("button", { name: "open import" }));
  await user.upload(
    screen.getByLabelText("Questions file"),
    new File(["[]"], "questions.json", { type: "application/json" }),
  );
  const form = screen
    .getByRole("button", { name: "Import Questions" })
    .closest("form");
  if (!form) throw new Error("Import form not found");
  fireEvent.submit(form);
  await screen.findByText("Successfully imported 3 questions");
  return user;
}

/**
 * Feature: the JSON import result line on the Questions tab
 * As a teacher who just imported a JSON file
 * I want the result line gone once I change the questions another way
 * So that it never reports a count that no longer matches the list.
 */
describe("Feature: JSON import result line", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clears after the teacher adds a question", async () => {
    // Given the result line shows after an import
    vi.mocked(addQuestionAction).mockResolvedValue({
      success: true,
      message: "Question added successfully",
      order: 4,
    });
    const user = await renderWithImportResultShowing();

    // When the teacher writes and saves a new question
    await user.click(screen.getByRole("button", { name: "open create" }));
    await user.type(
      screen.getByLabelText("Title", { exact: true }),
      "Another question",
    );
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    await waitFor(() => expect(addQuestionAction).toHaveBeenCalled());

    // Then the import result line is gone
    await waitFor(() =>
      expect(
        screen.queryByText("Successfully imported 3 questions"),
      ).not.toBeInTheDocument(),
    );
  });

  it("clears after the teacher deletes a question", async () => {
    // Given the result line shows after an import
    vi.mocked(deleteQuestionAction).mockResolvedValue({
      success: true,
      message: "Question deleted",
    });
    const user = await renderWithImportResultShowing();

    // When the teacher deletes a question
    await user.click(screen.getByRole("button", { name: "Delete question" }));
    const confirm = screen.getByRole("button", { name: "Delete" });
    expect(confirm).toHaveClass("text-destructive");
    expect(confirm).not.toHaveClass("bg-primary");
    await user.click(confirm);
    await waitFor(() => expect(deleteQuestionAction).toHaveBeenCalled());

    // Then the import result line is gone
    await waitFor(() =>
      expect(
        screen.queryByText("Successfully imported 3 questions"),
      ).not.toBeInTheDocument(),
    );
  });
});
