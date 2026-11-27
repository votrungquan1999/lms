// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { addQuestionAction } from "../actions";
import { QuestionCreatePanel } from "../question-edit.state";
import { requestUploadSlotsAction } from "../question-media-actions";

vi.mock("../actions", () => ({
  addQuestionAction: vi.fn(),
}));

vi.mock("../question-media-actions", () => ({
  requestUploadSlotsAction: vi.fn(),
}));

/**
 * Feature: New question form
 * As an admin
 * I want a form to add questions with markdown content
 * So that I can build tests with rich content
 */

describe("Feature: New question form", () => {
  describe("Scenario: Admin adds an image-answer question", () => {
    it("offers the image-answer type, hides the options builder, and submits type image_answer", async () => {
      // Given the add-question form
      const user = userEvent.setup();
      vi.mocked(addQuestionAction).mockResolvedValue({
        success: true,
        message: "Question added successfully",
      });
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);

      // When the admin selects the Photo answer type
      await user.click(screen.getByRole("radio", { name: "Photo answer" }));

      // Then no multiple-choice options builder is shown
      expect(
        screen.queryByRole("button", { name: "+ Add option" }),
      ).not.toBeInTheDocument();

      // And submitting creates an image_answer question
      await user.type(
        screen.getByLabelText("Title", { exact: true }),
        "Solve the integral",
      );
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      await waitFor(() => expect(addQuestionAction).toHaveBeenCalled());
      const formData = vi.mocked(addQuestionAction).mock.calls[0][1];
      expect(formData.get("type")).toBe("image_answer");
      expect(formData.get("options")).toBeNull();
    });
  });

  describe("Scenario: Admin chooses partial credit for a multi-select question", () => {
    it("shows the grading control only for Multiple choice, defaults to All or nothing, and submits the chosen strategy", async () => {
      // Given the add-question form, still on its default free_text type
      const user = userEvent.setup();
      vi.mocked(addQuestionAction).mockClear();
      vi.mocked(addQuestionAction).mockResolvedValue({
        success: true,
        message: "Question added successfully",
      });
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);

      // Then no grading control exists yet, nor for Single choice
      expect(
        screen.queryByRole("radio", { name: "All or nothing" }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole("radio", { name: "Single choice" }));
      expect(
        screen.queryByRole("radio", { name: "All or nothing" }),
      ).not.toBeInTheDocument();

      // When the admin switches to Multiple choice
      await user.click(screen.getByRole("radio", { name: "Multiple choice" }));

      // Then it appears, defaulting to All or nothing
      expect(
        screen.getByRole("radio", { name: "All or nothing" }),
      ).toBeChecked();

      // When the admin picks Partial credit and submits
      await user.click(screen.getByRole("radio", { name: "Partial credit" }));
      await user.type(screen.getByLabelText("Title", { exact: true }), "Q1");
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      await waitFor(() => expect(addQuestionAction).toHaveBeenCalled());
      const formData = vi.mocked(addQuestionAction).mock.calls[0][1];
      expect(formData.get("mcGradingStrategy")).toBe("partial");
    });

    it("hands the saved question's number to the caller so the list can scroll to it", async () => {
      // Given a save that stores the question as number 7
      const user = userEvent.setup();
      const onSaved = vi.fn();
      vi.mocked(addQuestionAction).mockResolvedValue({
        success: true,
        message: "Question added successfully",
        questionId: "q-7",
        order: 7,
      });
      render(
        <QuestionCreatePanel
          testId="test-1"
          courseId="course-1"
          onSaved={onSaved}
        />,
      );

      // When the teacher writes and saves it
      await user.type(screen.getByLabelText("Title", { exact: true }), "Q7");
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      // Then the caller hears which question was stored
      await waitFor(() =>
        expect(onSaved).toHaveBeenCalledWith(
          expect.objectContaining({ questionId: "q-7", order: 7 }),
        ),
      );
    });
  });

  describe("Scenario: Admin sees selected media files listed", () => {
    it("should display each chosen file's name after selection", async () => {
      // Given
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const file = new File(["data"], "photo.png", { type: "image/png" });

      // When
      await user.upload(
        screen.getByLabelText("Pictures and video (up to 3)"),
        file,
      );

      // Then
      expect(screen.getByText(/^photo\.png/)).toBeInTheDocument();
    });
  });

  describe("Scenario: Admin removes a selected media file", () => {
    it("should remove that file from the list while leaving others intact", async () => {
      // Given
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const fileA = new File(["a"], "photo-a.png", { type: "image/png" });
      const fileB = new File(["b"], "photo-b.png", { type: "image/png" });

      // When — select two files, then remove the first
      await user.upload(screen.getByLabelText("Pictures and video (up to 3)"), [
        fileA,
        fileB,
      ]);
      await user.click(
        screen.getByRole("button", { name: /remove photo-a\.png/i }),
      );

      // Then — fileA is gone, fileB remains
      expect(screen.queryByText(/^photo-a\.png/)).not.toBeInTheDocument();
      expect(screen.getByText(/^photo-b\.png/)).toBeInTheDocument();
    });
  });

  describe("Scenario: Admin selects an unsupported file type", () => {
    it("should show an inline error and not list the file", async () => {
      // Given
      // applyAccept:false lets the test deliver a file the input's `accept`
      // would normally filter — mirrors drag-drop / programmatic selection,
      // which the client-side validation must still catch.
      const user = userEvent.setup({ applyAccept: false });
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const gif = new File(["data"], "anim.gif", { type: "image/gif" });

      // When
      await user.upload(
        screen.getByLabelText("Pictures and video (up to 3)"),
        gif,
      );

      // Then
      expect(screen.getByText("Unsupported media type")).toBeInTheDocument();
      expect(screen.queryByText(/^anim\.gif/)).not.toBeInTheDocument();
    });
  });

  describe("Scenario: Admin selects a file larger than the size limit", () => {
    it("should show an inline error and not list the oversized file", async () => {
      // Given — a PNG just over the 10 MB cap (size faked, no real buffer)
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const big = new File(["x"], "big.png", { type: "image/png" });
      Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });

      // When
      await user.upload(
        screen.getByLabelText("Pictures and video (up to 3)"),
        big,
      );

      // Then
      expect(
        screen.getByText("Each media file must be 10 MB or smaller"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/^big\.png/)).not.toBeInTheDocument();
    });
  });

  describe("Scenario: Admin selects more than the allowed number of files", () => {
    it("should block the extra file with an inline error once 3 are selected", async () => {
      // Given — three valid files already selected
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const png = (n: number) =>
        new File(["x"], `p${n}.png`, { type: "image/png" });
      // Exact label avoids matching the list's "Selected media files" aria-label.
      const input = screen.getByLabelText("Pictures and video (up to 3)");
      await user.upload(input, [png(1), png(2), png(3)]);

      // When — attempt a fourth
      await user.upload(input, png(4));

      // Then — fourth blocked, error shown, the first three remain
      expect(
        screen.getByText("A question can have at most 3 media files"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/^p4\.png/)).not.toBeInTheDocument();
      expect(screen.getByText(/^p1\.png/)).toBeInTheDocument();
    });
  });

  describe("Scenario: Admin's submit is refused", () => {
    it("keeps the typed title, content and the ticked correct-answer marker on screen", async () => {
      const user = userEvent.setup();
      vi.mocked(addQuestionAction).mockResolvedValue({
        success: false,
        message: "Refused",
      });
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);

      await user.click(screen.getByRole("radio", { name: "Multiple choice" }));
      await user.type(screen.getByLabelText("Title", { exact: true }), "Q1");
      await user.type(
        screen.getByLabelText("Question text (Markdown)"),
        "Choose all that apply.",
      );
      await user.click(
        screen.getByRole("checkbox", { name: /mark option 1 correct/i }),
      );
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      await screen.findByRole("alert");

      // Read immediately after the refusal — retyping would append to
      // whatever a reset left behind, masking the bug this pins.
      expect(screen.getByLabelText("Title", { exact: true })).toHaveValue("Q1");
      expect(screen.getByLabelText("Question text (Markdown)")).toHaveValue(
        "Choose all that apply.",
      );
      expect(
        screen.getByRole("checkbox", { name: /mark option 1 correct/i }),
      ).toBeChecked();
    });
  });

  describe("Scenario: Admin submits without filling the title", () => {
    it("should not invoke the add action when the title is empty", async () => {
      // Setup
      const user = userEvent.setup();
      vi.mocked(addQuestionAction).mockClear();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);

      // Action — click submit without typing a title
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      // Assert — HTML5 form validation blocks submission, so the server
      // action is never invoked. This is the user-observable outcome:
      // nothing happens (no success banner, no error banner).
      expect(addQuestionAction).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
