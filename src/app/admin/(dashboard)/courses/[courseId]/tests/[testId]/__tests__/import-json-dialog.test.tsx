// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ImportJsonDialog } from "../(tabs)/import-json-dialog";
import { importQuestionsAction } from "../actions";

vi.mock("../actions", () => ({
  importQuestionsAction: vi.fn(),
}));

/**
 * Feature: Import a questions file dialog
 * As an admin
 * I want the import form in a small dialog
 * So that the Questions tab has no always-visible import card
 */

async function pickFileAndImport(): Promise<{
  onImported: ReturnType<typeof vi.fn>;
  onOpenChange: ReturnType<typeof vi.fn>;
}> {
  const user = userEvent.setup();
  const onImported = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ImportJsonDialog
      testId="test-1"
      courseId="course-1"
      open
      onOpenChange={onOpenChange}
      onImported={onImported}
    />,
  );
  await user.upload(
    screen.getByLabelText("Questions file"),
    new File(["[]"], "questions.json", { type: "application/json" }),
  );
  // jsdom does not count a file set by upload() for the required check, so the form is submitted directly
  const form = screen
    .getByRole("button", { name: "Import Questions" })
    .closest("form");
  if (!form) throw new Error("Import form not found");
  fireEvent.submit(form);
  return { onImported, onOpenChange };
}

describe("Feature: Import a questions file dialog", () => {
  it("reports the result line once and closes after a successful import", async () => {
    // Given the import succeeds
    vi.mocked(importQuestionsAction).mockResolvedValue({
      success: true,
      message: "Successfully imported 2 questions",
    });

    // When the admin picks a file and imports it
    const { onImported, onOpenChange } = await pickFileAndImport();

    // Then the dialog reports the message once and asks to close
    await waitFor(() =>
      expect(onImported).toHaveBeenCalledExactlyOnceWith(
        "Successfully imported 2 questions",
      ),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays open and shows the refusal when the import fails", async () => {
    // Given the import is refused
    vi.mocked(importQuestionsAction).mockResolvedValue({
      success: false,
      message:
        "This is not a questions file, or it is damaged. Choose another file.",
    });

    // When the admin picks a file and imports it
    const { onImported, onOpenChange } = await pickFileAndImport();

    // Then the refusal shows inside the dialog and nothing is reported or closed
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This is not a questions file, or it is damaged. Choose another file.",
    );
    expect(onImported).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
