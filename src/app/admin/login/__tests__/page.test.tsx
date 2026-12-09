// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginEntryState } from "src/lib/auth-service";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminLoginPage from "../page";

/**
 * Regression guard for BUG-4's routing wiring (D39 tested only the resolver;
 * nothing proved the login page actually routes on its output). Mirrors the
 * mocking harness in src/lib/__tests__/page-guard.test.ts.
 */

const push = vi.hoisted(() => vi.fn());
const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => {
    mockRedirect(...args);
    throw new Error("REDIRECT");
  },
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

const mockHeaders = vi.fn();
vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));

const mockResolveLoginEntryState = vi.fn();
const mockResolveSignedInEmail = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: () =>
    Promise.resolve({
      resolveLoginEntryState: mockResolveLoginEntryState,
      resolveSignedInEmail: mockResolveSignedInEmail,
    }),
}));

vi.mock("src/lib/auth-client", () => ({
  authClient: {
    signIn: { social: vi.fn() },
    signOut: vi.fn(),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockHeaders.mockResolvedValue(new Headers());
  mockResolveSignedInEmail.mockResolvedValue("someone@example.com");
});

describe("AdminLoginPage", () => {
  it("redirects to /admin/grading when the caller is already an admin", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Admin);

    await expect(
      AdminLoginPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/admin/grading");
  });

  it("sends an already signed-in admin to the page in next", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Admin);

    await expect(
      AdminLoginPage({
        searchParams: Promise.resolve({ next: "/admin/courses/c1?tab=tests" }),
      }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/admin/courses/c1?tab=tests");
  });

  it("ignores a next outside the admin area for a signed-in admin", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Admin);

    await expect(
      AdminLoginPage({
        searchParams: Promise.resolve({ next: "//evil.com" }),
      }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/admin/grading");
  });

  it("sends a signed-in student to their dashboard, not to next", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Student);

    await expect(
      AdminLoginPage({
        searchParams: Promise.resolve({ next: "/admin/courses/c1" }),
      }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/student/dashboard");
  });

  it("shows Account not set up with a Sign out button and no Google button when unclassified", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Unclassified);

    const ui = await AdminLoginPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(
      screen.getByRole("heading", { name: "Account not set up" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out and use another account" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /sign in with google/i }),
    ).not.toBeInTheDocument();
  });

  it("names the signed-in email in the Account not set up message", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Unclassified);
    mockResolveSignedInEmail.mockResolvedValue("teacher@example.com");

    render(await AdminLoginPage({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByText("teacher@example.com isn't set up for this school yet."),
    ).toBeInTheDocument();
  });

  it("sends an unclassified user back to the admin sign-in after Sign out", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Unclassified);
    const user = userEvent.setup();
    render(await AdminLoginPage({ searchParams: Promise.resolve({}) }));

    await user.click(
      screen.getByRole("button", { name: "Sign out and use another account" }),
    );

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/admin/login"));
  });

  it("shows the Teacher sign in heading, app name, subtitle and Google sign-in button when signed out", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.SignedOut);

    const ui = await AdminLoginPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(
      screen.getByRole("heading", { name: "Teacher sign in" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("LMS Admin")).not.toBeInTheDocument();
    expect(screen.getAllByText("STEM Venture")).toHaveLength(1);
    expect(
      screen.getByText(
        "Sign in with your Google account to manage students and courses.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /sign in with google/i }),
    ).toBeInTheDocument();
  });

  it("links the logo and name to the home page and the footer to the student sign-in", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.SignedOut);

    const ui = await AdminLoginPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(screen.getByRole("link", { name: /STEM Venture/ })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      screen.getByRole("link", { name: "Student sign in" }),
    ).toHaveAttribute("href", "/student/login");
  });

  it("tells a teacher sent back by Google with an error that sign-in didn't finish", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.SignedOut);

    const ui = await AdminLoginPage({
      searchParams: Promise.resolve({ error: "google" }),
    });
    render(ui);

    expect(
      screen.getByText("Google sign-in didn't finish. Please try again."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /sign in with google/i }),
    ).toBeInTheDocument();
  });

  it("shows no Google failure line on a plain visit", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.SignedOut);

    const ui = await AdminLoginPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(
      screen.queryByText("Google sign-in didn't finish. Please try again."),
    ).not.toBeInTheDocument();
  });
});
