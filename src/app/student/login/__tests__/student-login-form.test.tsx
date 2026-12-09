// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { authClient } from "src/lib/auth-client";
import { describe, expect, it, vi } from "vitest";
import { StudentLoginForm } from "../student-login-form";

// Mock next/navigation — not available in jsdom
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

// Mock the auth client — can't make real auth calls in jsdom
vi.mock("src/lib/auth-client", () => ({
  authClient: {
    signIn: {
      email: vi.fn(),
    },
  },
}));

/**
 * Feature: Student Login Form
 * As a student
 * I want a login form with username and password
 * So that I can sign in to access my courses
 */

describe("Feature: Student Login Form", () => {
  describe("Scenario: Student sees the login form", () => {
    it("should display username and password fields with a submit button", () => {
      // Setup & Action
      render(<StudentLoginForm />);

      // Assert - form fields are visible with correct labels
      expect(screen.getByLabelText("Username")).toBeInTheDocument();
      expect(screen.getByLabelText("Password")).toBeInTheDocument();

      // Assert - submit button is visible
      expect(
        screen.getByRole("button", { name: "Sign in" }),
      ).toBeInTheDocument();
    });
  });

  describe("Scenario: Student submits with empty fields", () => {
    it("shows the app's own message and never calls sign-in when fields are empty", async () => {
      // Setup
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockClear();
      render(<StudentLoginForm />);

      // Action — click Sign in without filling any field
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      // Assert — the app's red line shows, sign-in is never called
      expect(
        screen.getByText("Enter your username and password"),
      ).toBeVisible();
      expect(authClient.signIn.email).not.toHaveBeenCalled();
    });

    it("leaves blank-field checking to the app, not the browser's own bubbles", () => {
      // Setup & Action
      const { container } = render(<StudentLoginForm />);

      // Assert — the browser's native checks would swallow the submit; a short
      // password also reaches the server's own "Invalid username or password"
      expect(container.querySelector("form")).toHaveAttribute("novalidate");
      expect(screen.getByLabelText("Password")).not.toHaveAttribute(
        "minlength",
      );
    });
  });

  describe("Scenario: Student arrives from a link", () => {
    it("says the sign-in opens the link and goes there after a password sign-in", async () => {
      const user = userEvent.setup();
      push.mockClear();
      vi.mocked(authClient.signIn.email).mockResolvedValue({
        data: { user: { role: "student" } },
        error: null,
      } as never);
      render(<StudentLoginForm next="/student/courses/c1/tests/t1" />);

      expect(screen.getByText("Sign in to open this link.")).toBeVisible();
      await user.type(screen.getByLabelText("Username"), "alice");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      expect(push).toHaveBeenCalledWith("/student/courses/c1/tests/t1");
    });

    it("keeps the usual subtitle and opens the dashboard for a student when no link is waiting", async () => {
      const user = userEvent.setup();
      push.mockClear();
      vi.mocked(authClient.signIn.email).mockResolvedValue({
        data: { user: { role: "student" } },
        error: null,
      } as never);
      render(<StudentLoginForm />);

      expect(
        screen.getByText("Sign in to see your courses and tests."),
      ).toBeVisible();
      await user.type(screen.getByLabelText("Username"), "alice");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      expect(push).toHaveBeenCalledWith("/student/dashboard");
    });

    it("sends an admin who signs in here to the grading page, even with a link waiting", async () => {
      const user = userEvent.setup();
      push.mockClear();
      vi.mocked(authClient.signIn.email).mockResolvedValue({
        data: { user: { role: "admin" } },
        error: null,
      } as never);
      render(<StudentLoginForm next="/student/courses/c1/tests/t1" />);

      await user.type(screen.getByLabelText("Username"), "staff");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      expect(push).toHaveBeenCalledWith("/admin/grading");
    });
  });

  describe("Scenario: Student looks for the teacher sign-in", () => {
    it("links to the teacher sign-in page", () => {
      // Setup & Action
      render(<StudentLoginForm />);

      // Assert
      expect(
        screen.getByRole("link", { name: "Teacher sign in" }),
      ).toHaveAttribute("href", "/admin/login");
    });
  });

  describe("Scenario: username is only spaces", () => {
    it("names the username field, not the password, and never calls sign-in", async () => {
      // Setup — a whitespace-only username slips past `required` (only
      // .trim() catches it), with a real password so the failure can only
      // be about the username.
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockClear();
      render(<StudentLoginForm />);

      // Action
      await user.type(screen.getByLabelText("Username"), "   ");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      // Assert — the username field itself carries the error, not a
      // form-level banner naming a field that isn't the problem.
      const usernameInput = screen.getByLabelText("Username");
      expect(usernameInput).toHaveAttribute("aria-invalid", "true");
      const describedById = usernameInput.getAttribute("aria-describedby");
      expect(describedById).toBeTruthy();
      expect(
        document.getElementById(describedById as string),
      ).toHaveTextContent(/username/i);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(authClient.signIn.email).not.toHaveBeenCalled();
    });
  });

  describe("Scenario: password is only spaces", () => {
    it("names the password field, not the username, and never calls sign-in", async () => {
      // Setup — 8 spaces reach the handler and count as "blank".
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockClear();
      render(<StudentLoginForm />);

      // Action
      await user.type(screen.getByLabelText("Username"), "alice");
      await user.type(screen.getByLabelText("Password"), "        ");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      // Assert
      const passwordInput = screen.getByLabelText("Password");
      expect(passwordInput).toHaveAttribute("aria-invalid", "true");
      const describedById = passwordInput.getAttribute("aria-describedby");
      expect(describedById).toBeTruthy();
      expect(
        document.getElementById(describedById as string),
      ).toHaveTextContent(/password/i);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(authClient.signIn.email).not.toHaveBeenCalled();
    });
  });

  describe("Scenario: both username and password are only spaces", () => {
    it("shows one message naming both fields, attached to the username field, and marks both fields red", async () => {
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockClear();
      render(<StudentLoginForm />);

      await user.type(screen.getByLabelText("Username"), "   ");
      await user.type(screen.getByLabelText("Password"), "        ");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      const usernameInput = screen.getByLabelText("Username");
      expect(usernameInput).toHaveAttribute("aria-invalid", "true");
      const describedById = usernameInput.getAttribute("aria-describedby");
      expect(
        document.getElementById(describedById as string),
      ).toHaveTextContent("Enter your username and password");
      expect(screen.getByLabelText("Password")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      expect(screen.getByLabelText("Password")).toHaveAttribute(
        "aria-describedby",
        describedById,
      );
      expect(authClient.signIn.email).not.toHaveBeenCalled();
    });
  });

  describe("Scenario: the connection drops while signing in", () => {
    it("shows a connection message and re-enables the Sign in button", async () => {
      // Setup
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockRejectedValueOnce(
        new TypeError("Failed to fetch"),
      );
      render(<StudentLoginForm />);

      // Action
      await user.type(screen.getByLabelText("Username"), "some-student");
      await user.type(screen.getByLabelText("Password"), "password-123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      // Assert
      expect(
        await screen.findByText(
          "Can't connect right now. Check your internet and try again.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    });
  });

  describe("Scenario: a teacher types their email on the student page", () => {
    it("points them to Teacher sign in and never calls sign-in", async () => {
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockClear();
      render(<StudentLoginForm />);

      await user.type(screen.getByLabelText("Username"), "teacher@example.com");
      await user.type(screen.getByLabelText("Password"), "password-123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "Students sign in with a username, not an email. Teachers use Teacher sign in.",
      );
      expect(
        within(alert).getByRole("link", { name: "Teacher sign in" }),
      ).toHaveAttribute("href", "/admin/login");
      // The icon and one message block, so the sentence reads on one line.
      expect(alert.childNodes).toHaveLength(2);
      expect(authClient.signIn.email).not.toHaveBeenCalled();
    });
  });

  describe("Scenario: sign-in is refused for too many tries", () => {
    it("tells the student to wait instead of saying the password is wrong", async () => {
      const user = userEvent.setup();
      vi.mocked(authClient.signIn.email).mockResolvedValueOnce({
        data: null,
        error: { status: 429, statusText: "Too Many Requests" },
      } as never);
      render(<StudentLoginForm />);

      await user.type(screen.getByLabelText("Username"), "some-student");
      await user.type(screen.getByLabelText("Password"), "password-123");
      await user.click(screen.getByRole("button", { name: "Sign in" }));

      expect(
        await screen.findByText(
          "Too many tries. Wait 10 seconds and try again.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Invalid username or password"),
      ).not.toBeInTheDocument();
    });
  });
});
