// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { authClient } from "src/lib/auth-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { joinSignupAction } from "../actions";
import { SelfSignupCard, SelfSignupForm } from "../self-signup-form";

vi.mock("../actions", () => ({
  joinSignupAction: vi.fn(),
}));

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

vi.mock("src/lib/auth-client", () => ({
  authClient: { signIn: { email: vi.fn() }, signOut: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

/**
 * Feature: a refused self-signup keeps what the visitor typed
 * As a prospective student whose account creation was refused
 * I want my name, username and password to still be on screen
 * So that I don't have to retype everything for an unrelated refusal
 */
describe("Feature: a refused self-signup keeps what was typed", () => {
  it("keeps name, username and password, password included, after a refused submit", async () => {
    const user = userEvent.setup();
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: false,
      message:
        "This username already belongs to an account. Please sign in with your original method instead.",
    });

    render(<SelfSignupForm token="tok-1" onSignedUp={vi.fn()} />);

    await user.type(screen.getByLabelText("Full name"), "Alice Smith");
    await user.type(screen.getByLabelText("Username"), "alice");
    await user.type(screen.getByLabelText("Password"), "hunter2pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("alert");

    // Read right after the refusal — retyping into a stale value would
    // append rather than replace, masking a real reset.
    expect(screen.getByLabelText("Full name")).toHaveValue("Alice Smith");
    expect(screen.getByLabelText("Username")).toHaveValue("alice");
    expect(screen.getByLabelText("Password")).toHaveValue("hunter2pass");
  });
});

/**
 * Feature: a sign-up refused because the invite died mid-form is not a dead
 * end — it offers the same recovery links as the invalid-invite card.
 */
describe("Feature: a sign-up refused because the invite died mid-form offers a way forward", () => {
  it("offers 'Student sign in' and 'Home' links, like the invalid-invite card", async () => {
    const user = userEvent.setup();
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: false,
      message:
        "This join link is no longer valid. Ask whoever shared it with you for a new one.",
      invalidInvite: true,
    });

    render(<SelfSignupForm token="tok-1" onSignedUp={vi.fn()} />);

    await user.type(screen.getByLabelText("Full name"), "Alice Smith");
    await user.type(screen.getByLabelText("Username"), "alice");
    await user.type(screen.getByLabelText("Password"), "hunter2pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("alert");

    expect(
      screen.getByRole("link", { name: "Student sign in" }),
    ).toHaveAttribute("href", "/student/login");
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("offers no recovery links when the refusal is about the username, not the invite", async () => {
    const user = userEvent.setup();
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: false,
      message:
        "This username already belongs to an account. Please sign in with your original method instead.",
    });

    render(<SelfSignupForm token="tok-1" onSignedUp={vi.fn()} />);

    await user.type(screen.getByLabelText("Full name"), "Alice Smith");
    await user.type(screen.getByLabelText("Username"), "alice");
    await user.type(screen.getByLabelText("Password"), "hunter2pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("alert");

    expect(
      screen.queryByRole("link", { name: "Student sign in" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Home" }),
    ).not.toBeInTheDocument();
  });
});

/**
 * Feature: a new student goes straight in after signing up
 * As a new student who just created an account
 * I want to be signed in with it
 * So that I land on my courses, where the request waits for approval
 */
describe("Feature: a new student goes straight in after signing up", () => {
  async function signUp() {
    const user = userEvent.setup();
    render(
      <SelfSignupCard token="tok-1" courseTitle="Toán 10">
        <button type="button">Continue with Google</button>
      </SelfSignupCard>,
    );
    await user.type(screen.getByLabelText("Full name"), "Phương Thảo");
    await user.type(screen.getByLabelText("Username"), " PhuongThao ");
    await user.type(screen.getByLabelText("Password"), "hunter2pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("signs in with the new account and opens My courses", async () => {
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: true,
      message: "ignored",
      username: "phuongthao",
    });
    vi.mocked(authClient.signIn.email).mockResolvedValue({
      data: {},
      error: null,
    });

    await signUp();

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/student/dashboard"),
    );
    expect(authClient.signIn.email).toHaveBeenCalledExactlyOnceWith({
      email: "phuongthao@lms.internal",
      password: "hunter2pass",
    });
    expect(
      screen.getByRole("button", { name: "Signing you in…" }),
    ).toBeDisabled();
  });

  it("never signs in after a refused sign-up", async () => {
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: false,
      message: "That username is already taken.",
    });

    await signUp();

    await screen.findByRole("alert");
    expect(authClient.signIn.email).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    [
      "is refused",
      () =>
        vi.mocked(authClient.signIn.email).mockResolvedValue({
          data: null,
          error: { status: 429, statusText: "Too Many Requests" },
        }),
    ],
    [
      "can't connect",
      () =>
        vi
          .mocked(authClient.signIn.email)
          .mockRejectedValue(new TypeError("Failed to fetch")),
    ],
  ])(
    "says they are signed up and offers Sign in when signing in %s",
    async (_, failSignIn) => {
      vi.mocked(joinSignupAction).mockResolvedValue({
        success: true,
        message: "ignored",
        username: "phuongthao",
      });
      failSignIn();

      await signUp();

      expect(
        await screen.findByRole("heading", { name: "You're signed up" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Your request to join Toán 10 is waiting for your teacher to approve.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
        "href",
        "/student/login",
      );
      expect(
        screen.queryByRole("button", { name: "Continue with Google" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
    },
  );

  it("leaves another account signed in on this browser alone and asks to sign out first", async () => {
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: true,
      message: "ignored",
      username: "phuongthao",
      otherAccountSignedIn: true,
    });

    await signUp();

    expect(
      await screen.findByText(
        "Another account is still signed in on this browser. Sign out, then sign in as @phuongthao.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Sign in" }),
    ).not.toBeInTheDocument();
    expect(authClient.signIn.email).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

/**
 * Feature: the Create account button does not move when a refusal appears,
 * so the message sits after it.
 */
describe("Feature: a refusal shows below the Create account button", () => {
  it("places the refusal and the invite recovery links after the button", async () => {
    const user = userEvent.setup();
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: false,
      invalidInvite: true,
      message: "This invite link is no longer valid.",
    });

    render(<SelfSignupForm token="tok-1" onSignedUp={vi.fn()} />);

    await user.type(screen.getByLabelText("Full name"), "Alice Smith");
    await user.type(screen.getByLabelText("Username"), "alice");
    await user.type(screen.getByLabelText("Password"), "hunter2pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    const alert = await screen.findByRole("alert");

    const button = screen.getByRole("button", { name: "Create account" });
    const after = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(button.compareDocumentPosition(alert) & after).toBeTruthy();
    expect(
      button.compareDocumentPosition(
        screen.getByRole("link", { name: "Student sign in" }),
      ) & after,
    ).toBeTruthy();
  });
});
