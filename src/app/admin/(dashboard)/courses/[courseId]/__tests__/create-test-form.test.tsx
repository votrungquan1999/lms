// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createTestAction } from "../actions";
import { CreateTestDialog } from "../create-test-form";

vi.mock("../actions", () => ({
  createTestAction: vi.fn(),
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

function renderDialog() {
  render(<CreateTestDialog courseId="course-1" />);
}

/**
 * Feature: Create Test dialog keeps what the teacher entered
 */
describe("Feature: Create Test dialog", () => {
  describe("Scenario: The dialog points to the Settings tab", () => {
    it("shows the Settings tab line in the grey box", async () => {
      const user = userEvent.setup();
      renderDialog();

      await user.click(screen.getByRole("button", { name: "New test" }));

      expect(
        screen.getByText("More settings are in the test's Settings tab."),
      ).toBeInTheDocument();
    });
  });

  describe("Scenario: Admin's refused submit keeps what they typed", () => {
    it("keeps the typed title and the show-grades checkbox after a refused submit", async () => {
      // Setup — mock the server action to return a refusal.
      const user = userEvent.setup();
      vi.mocked(createTestAction).mockResolvedValue({
        success: false,
        message: "Unauthorized: admin access required",
      });
      renderDialog();
      await user.click(screen.getByRole("button", { name: "New test" }));

      // Action — type a title, untick "show grades on submit", and submit.
      await user.type(screen.getByLabelText("Test title"), "Midterm");
      await user.click(screen.getByLabelText("Show grades on submit"));
      await user.click(screen.getByRole("button", { name: "Create test" }));
      await screen.findByText("Unauthorized: admin access required");

      // Assert — both the title and the unticked checkbox survive, read
      // right after the error appears.
      expect(screen.getByLabelText("Test title")).toHaveValue("Midterm");
      expect(screen.getByLabelText("Show grades on submit")).not.toBeChecked();
    });
  });

  describe("Scenario: A successful create opens the new test", () => {
    it("navigates once to the new test's Questions tab and locks the form", async () => {
      // Setup — mock the server action to return success with the new id.
      const user = userEvent.setup();
      push.mockClear();
      vi.mocked(createTestAction).mockResolvedValue({
        success: true,
        message: 'Test "Midterm" created successfully',
        testId: "test-9",
      });
      renderDialog();
      await user.click(screen.getByRole("button", { name: "New test" }));

      // Action — fill the title and submit.
      await user.type(screen.getByLabelText("Test title"), "Midterm");
      await user.click(screen.getByRole("button", { name: "Create test" }));

      // Assert — one navigation to the Questions tab, and the form can no longer submit.
      await waitFor(() =>
        expect(push).toHaveBeenCalledWith(
          "/admin/courses/course-1/tests/test-9",
        ),
      );
      expect(push).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /Creating/ })).toBeDisabled();
      expect(screen.getByLabelText("Test title")).toBeDisabled();
    });
  });

  describe("Scenario: A second submit queued behind the first creates nothing", () => {
    it("runs the server action once when the form is submitted twice before it can lock", async () => {
      // Setup — mock a successful create and count only this scenario's calls.
      const user = userEvent.setup();
      push.mockClear();
      vi.mocked(createTestAction).mockClear();
      vi.mocked(createTestAction).mockResolvedValue({
        success: true,
        message: 'Test "Midterm" created successfully',
        testId: "test-9",
      });
      renderDialog();
      await user.click(screen.getByRole("button", { name: "New test" }));
      const titleInput = screen.getByLabelText<HTMLInputElement>("Test title");
      await user.type(titleInput, "Midterm");
      const form = titleInput.form;
      if (!form) throw new Error("Test title is not inside a form");

      // Action — two submits in one tick: the second is queued behind the first
      // and runs after it, with the form not yet disabled when it was dispatched.
      fireEvent.submit(form);
      fireEvent.submit(form);

      // Assert — one create, one navigation, and the form settles locked.
      await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Creating/ })).toBeDisabled(),
      );
      expect(createTestAction).toHaveBeenCalledTimes(1);
      expect(push).toHaveBeenCalledTimes(1);
    });
  });

  describe("Scenario: The server refuses the title itself", () => {
    it("marks the title field invalid and names the problem next to it", async () => {
      // Setup — mock the server action to return a title field error.
      const user = userEvent.setup();
      vi.mocked(createTestAction).mockResolvedValue({
        success: false,
        message: "Test title is required",
        fieldErrors: { title: "Test title is required" },
      });
      renderDialog();
      await user.click(screen.getByRole("button", { name: "New test" }));

      // Action — type a whitespace-only title and submit.
      await user.type(screen.getByLabelText("Test title"), "   ");
      await user.click(screen.getByRole("button", { name: "Create test" }));

      // Assert — the input itself carries the error, and the form-level
      // banner doesn't repeat it.
      const titleInput = await screen.findByLabelText("Test title");
      expect(titleInput).toHaveAttribute("aria-invalid", "true");
      expect(titleInput).toHaveAccessibleDescription("Test title is required");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("Scenario: Closing and reopening the dialog abandons the last attempt", () => {
    it("shows no stale title error after reopening", async () => {
      const user = userEvent.setup();
      vi.mocked(createTestAction).mockResolvedValue({
        success: false,
        message: "Test title is required",
        fieldErrors: { title: "Test title is required" },
      });
      renderDialog();
      await user.click(screen.getByRole("button", { name: "New test" }));
      await user.type(screen.getByLabelText("Test title"), "   ");
      await user.click(screen.getByRole("button", { name: "Create test" }));
      await screen.findByText("Test title is required");
      await user.keyboard("{Escape}");

      await user.click(screen.getByRole("button", { name: "New test" }));

      expect(
        screen.queryByText("Test title is required"),
      ).not.toBeInTheDocument();
    });
  });
});
