// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { joinSignupAction } from "../actions";
import { SelfSignupCard, SelfSignupForm } from "../self-signup-form";

vi.mock("../actions", () => ({
  joinSignupAction: vi.fn(),
}));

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
 * Feature: after a successful sign-up the whole join card says so
 * As a new student who just created an account
 * I want the page to stop asking me to sign up
 * So that I know the request is sent and what to do next
 */
describe("Feature: a successful sign-up replaces the whole join card", () => {
  it("swaps the form, Google button and footer for a success card with a Sign in button", async () => {
    const user = userEvent.setup();
    vi.mocked(joinSignupAction).mockResolvedValue({
      success: true,
      message: "ignored",
    });

    render(
      <SelfSignupCard token="tok-1" courseTitle="Intro to Algorithms">
        <button type="button">Continue with Google</button>
      </SelfSignupCard>,
    );
    expect(
      screen.getByText("Create an account to ask to join."),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Full name"), "Alice Smith");
    await user.type(screen.getByLabelText("Username"), "alice");
    await user.type(screen.getByLabelText("Password"), "hunter2pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      await screen.findByRole("heading", { name: "You're signed up" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Your request to join Intro to Algorithms is waiting for your teacher to approve.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/student/login",
    );
    expect(
      screen.queryByText("Create an account to ask to join."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Continue with Google" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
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
