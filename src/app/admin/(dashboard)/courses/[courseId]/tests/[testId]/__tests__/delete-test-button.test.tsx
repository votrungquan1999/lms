// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SignedOutError } from "src/lib/signed-out";
import { TEST_SCHOOL } from "src/tests/create-test-db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteTestButton } from "../delete-test-button";

const mockRequireAdminSession = vi.fn();
const mockDeleteTest = vi.fn();

vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn().mockResolvedValue({
    requireAdminSession: (...args: unknown[]) =>
      mockRequireAdminSession(...args),
  }),
}));

vi.mock("src/lib/services-singleton", () => ({
  getTestService: vi.fn().mockResolvedValue({
    getTest: vi.fn().mockResolvedValue({ id: "test-1", courseId: "course-1" }),
    deleteTest: (...args: unknown[]) => mockDeleteTest(...args),
  }),
  getQuestionService: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

/**
 * Feature: Delete Test Button
 * As an admin
 * I want to be able to delete a test
 * So that I can remove tests that are no longer needed
 */

describe("Feature: Delete Test Button", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Scenario: Admin sees the delete button", () => {
    it("should display a delete button", () => {
      render(<DeleteTestButton testId="test-1" courseId="course-1" />);

      expect(
        screen.getByRole("button", { name: /delete test/i }),
      ).toBeInTheDocument();
    });
  });

  describe("Scenario: Admin clicks delete without confirming", () => {
    it("should show a confirmation dialog", async () => {
      const user = userEvent.setup();
      render(<DeleteTestButton testId="test-1" courseId="course-1" />);

      const deleteBtn = screen.getByRole("button", { name: /delete test/i });
      await user.click(deleteBtn);

      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByText("Delete this test?")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Students won't see it or be able to hand it in. Their answers and grades are kept.",
        ),
      ).toBeInTheDocument();
      expect(mockDeleteTest).not.toHaveBeenCalled();
    });
  });

  describe("Scenario: Admin confirms deletion", () => {
    it("should not show an error message after successful deletion", async () => {
      const user = userEvent.setup();

      mockRequireAdminSession.mockResolvedValue({
        userId: "admin1",
        school: TEST_SCHOOL,
      });
      mockDeleteTest.mockResolvedValue(undefined);

      render(<DeleteTestButton testId="test-1" courseId="course-1" />);

      const deleteBtn = screen.getByRole("button", { name: /delete test/i });
      await user.click(deleteBtn);

      const confirmBtn = screen.getByRole("button", { name: "Delete test" });
      await user.click(confirmBtn);

      await waitFor(() => {
        expect(mockDeleteTest).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(mockRedirect).toHaveBeenCalledWith("/admin/courses/course-1");
      });

      // User-observable outcome: after a successful deletion, no error
      // banner is rendered to the admin (the component only renders a
      // destructive message when `state.success` is false).
      expect(
        screen.queryByText(/failed to delete test/i),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/unauthorized: admin access required/i),
      ).not.toBeInTheDocument();
    });
  });

  describe("Scenario: the confirm button looks destructive", () => {
    it("uses the destructive style, not the teal default", async () => {
      const user = userEvent.setup();
      render(<DeleteTestButton testId="test-1" courseId="course-1" />);

      await user.click(screen.getByRole("button", { name: /delete test/i }));

      const confirm = screen.getByRole("button", { name: "Delete test" });
      expect(confirm).toHaveClass("text-destructive");
      expect(confirm).not.toHaveClass("bg-primary");
    });
  });

  describe("Scenario: the login ended before the delete", () => {
    it("tells the admin to sign in again, with a Sign in link, and deletes nothing", async () => {
      const user = userEvent.setup();
      mockRequireAdminSession.mockRejectedValue(new SignedOutError("admin"));

      render(<DeleteTestButton testId="test-1" courseId="course-1" />);

      await user.click(screen.getByRole("button", { name: /delete test/i }));
      await user.click(screen.getByRole("button", { name: "Delete test" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "You were signed out. Sign in again to delete the test.",
      );
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/admin/login",
      );
      expect(mockDeleteTest).not.toHaveBeenCalled();
    });
  });
});
