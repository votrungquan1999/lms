// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginEntryState } from "src/lib/auth-service";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Forbidden from "../forbidden";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

vi.mock("src/lib/auth-client", () => ({
  authClient: { signOut: vi.fn() },
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

const resolveLoginEntryState = vi.hoisted(() => vi.fn());
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: async () => ({ resolveLoginEntryState }),
}));

beforeEach(() => {
  push.mockClear();
  resolveLoginEntryState.mockResolvedValue(LoginEntryState.Student);
});

/**
 * Feature: the 403 page's "Return Home" looks like a real button, matching
 * the "Sign Out" button beside it — a hand-rolled `<Link>` with its own
 * styling used to sit at a different height and corner radius.
 */
describe("Feature: the 403 page's Return Home matches Sign Out", () => {
  it("renders Return Home as a Button the same size as Sign Out", async () => {
    render(await Forbidden());

    const returnHome = screen.getByRole("link", { name: "Return Home" });
    const signOut = screen.getByRole("button", { name: "Sign Out" });

    expect(returnHome).toHaveAttribute("data-slot", "button");
    expect(returnHome).toHaveAttribute(
      "data-size",
      signOut.getAttribute("data-size"),
    );
  });
});

describe("Feature: signing out of the 403 page lands on the signed-in role's sign-in page", () => {
  it.each([
    [LoginEntryState.Student, "/student/login"],
    [LoginEntryState.Admin, "/admin/login"],
  ])("sends a %s to %s", async (entryState, loginPath) => {
    resolveLoginEntryState.mockResolvedValue(entryState);
    const user = userEvent.setup();
    render(await Forbidden());

    await user.click(screen.getByRole("button", { name: "Sign Out" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith(loginPath));
  });

  it("sends anyone else to the home page", async () => {
    resolveLoginEntryState.mockResolvedValue(LoginEntryState.SignedOut);
    const user = userEvent.setup();
    render(await Forbidden());

    await user.click(screen.getByRole("button", { name: "Sign Out" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });
});
