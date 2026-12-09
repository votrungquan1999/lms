// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { LoginEntryState } from "src/lib/auth-service";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StudentLoginPage from "../page";

const mockRedirect = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => {
    mockRedirect(...args);
    throw new Error("REDIRECT");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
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
  authClient: { signIn: { social: vi.fn() }, signOut: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Student);
});

describe("StudentLoginPage", () => {
  it("sends a signed-in student to the page in next", async () => {
    await expect(
      StudentLoginPage({
        searchParams: Promise.resolve({ next: "/student/courses/abc" }),
      }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/student/courses/abc");
  });

  it("sends a signed-in student to their dashboard when next points off-site", async () => {
    await expect(
      StudentLoginPage({
        searchParams: Promise.resolve({ next: "//evil.com" }),
      }),
    ).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/student/dashboard");
  });

  it("names the signed-in email and offers to sign out when the account isn't set up", async () => {
    mockResolveLoginEntryState.mockResolvedValue(LoginEntryState.Unclassified);
    mockResolveSignedInEmail.mockResolvedValue("someone@example.com");

    render(await StudentLoginPage({ searchParams: Promise.resolve({}) }));

    expect(
      screen.getByText("someone@example.com isn't set up for this school yet."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out and use another account" }),
    ).toBeInTheDocument();
  });
});
