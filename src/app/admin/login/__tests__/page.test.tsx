// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { LoginEntryState } from "src/lib/auth-service";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminLoginPage from "../page";

/**
 * Regression guard for BUG-4's routing wiring (D39 tested only the resolver;
 * nothing proved the login page actually routes on its output). Mirrors the
 * mocking harness in src/lib/__tests__/page-guard.test.ts.
 */

const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => {
    mockRedirect(...args);
    throw new Error("REDIRECT");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const mockHeaders = vi.fn();
vi.mock("next/headers", () => ({
  headers: () => mockHeaders(),
}));

const mockResolveLoginEntryState = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: () =>
    Promise.resolve({
      resolveLoginEntryState: mockResolveLoginEntryState,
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
});

describe("AdminLoginPage", () => {
  it("redirects to /admin/grading when the caller is already an admin", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Admin);

    await expect(
      AdminLoginPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/admin/grading");
  });

  it("shows Account not set up with a Sign out button and no Google button when unclassified", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Unclassified);

    const ui = await AdminLoginPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(
      screen.getByRole("heading", { name: "Account not set up" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /sign in with google/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the Admin login heading, kicker, subtitle and Google sign-in button when signed out", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.SignedOut);

    const ui = await AdminLoginPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(
      screen.getByRole("heading", { name: "Admin login" }),
    ).toBeInTheDocument();
    expect(screen.getByText("LMS Admin")).toBeInTheDocument();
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
