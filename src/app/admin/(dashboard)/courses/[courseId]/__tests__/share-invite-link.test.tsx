// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  disableInviteLinkAction,
  getInviteLinkAction,
  regenerateInviteLinkAction,
} from "../actions";
import { ShareInviteLink } from "../share-invite-link";

vi.mock("../actions", () => ({
  getInviteLinkAction: vi.fn(),
  regenerateInviteLinkAction: vi.fn(),
  disableInviteLinkAction: vi.fn(),
}));

/**
 * Regression guard: this ternary is the ONLY thing deciding whether an admin
 * ever sees a link. Every action-level test mocks the actions and never
 * renders the component, so an inverted condition (or broken prop wiring)
 * would leave the admin clicking "Get join link" forever with no error and
 * no test catching it.
 */
describe("Feature: an admin gets a shareable join link for a course", () => {
  it("shows only the Get join link control when no token exists yet", () => {
    render(<ShareInviteLink courseId="course-1" inviteToken={null} />);

    expect(
      screen.getByRole("button", { name: "Get join link" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Make a new link" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "Turn off link" })).toBeNull();
  });

  it("shows the join path in a code element, Copy, Make a new link, Turn off link and the helper text once a token exists", () => {
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    expect(screen.getByText("/join/abc-123").tagName).toBe("CODE");
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Make a new link" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Turn off link" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Anyone with this link can ask to join."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Get join link" })).toBeNull();
  });
});

describe("Feature: the join link asks before it changes", () => {
  beforeEach(() => {
    vi.mocked(regenerateInviteLinkAction).mockReset();
    vi.mocked(disableInviteLinkAction).mockReset();
  });

  it("asks before making a new link and sends one request once confirmed", async () => {
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    await user.click(screen.getByRole("button", { name: "Make a new link" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Make a new link?");
    expect(dialog).toHaveTextContent("The old link stops working.");
    expect(regenerateInviteLinkAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Make a new link" }));

    await waitFor(() =>
      expect(regenerateInviteLinkAction).toHaveBeenCalledTimes(1),
    );
    expect(disableInviteLinkAction).not.toHaveBeenCalled();
  });

  it("sends nothing when making a new link is cancelled", async () => {
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    await user.click(screen.getByRole("button", { name: "Make a new link" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(regenerateInviteLinkAction).not.toHaveBeenCalled();
  });

  it("asks before turning the link off and sends one request once confirmed", async () => {
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    await user.click(screen.getByRole("button", { name: "Turn off link" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Turn off this link?");
    expect(dialog).toHaveTextContent(
      "It stops working for good. To let students join again, get a new link.",
    );
    expect(disableInviteLinkAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Turn off" }));

    await waitFor(() =>
      expect(disableInviteLinkAction).toHaveBeenCalledTimes(1),
    );
    expect(regenerateInviteLinkAction).not.toHaveBeenCalled();
  });

  it("sends nothing when turning the link off is cancelled", async () => {
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    await user.click(screen.getByRole("button", { name: "Turn off link" }));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(disableInviteLinkAction).not.toHaveBeenCalled();
  });
});

describe("Feature: a lost login on the join link shows a Sign in link", () => {
  const signedOut = (ending: string) => ({
    success: false as const,
    signedOut: true as const,
    message: `You were signed out. Sign in again to ${ending}.`,
  });

  function expectSignInLink(text: string) {
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  }

  it("shows the Sign in link when getting the link finds the login ended", async () => {
    vi.mocked(getInviteLinkAction).mockResolvedValue(
      signedOut("get the join link"),
    );
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken={null} />);

    await user.click(screen.getByRole("button", { name: "Get join link" }));

    await screen.findByRole("alert");
    expectSignInLink(
      "You were signed out. Sign in again to get the join link.",
    );
  });

  it("shows the Sign in link when making a new link finds the login ended", async () => {
    vi.mocked(regenerateInviteLinkAction).mockResolvedValue(
      signedOut("make a new join link"),
    );
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    await user.click(screen.getByRole("button", { name: "Make a new link" }));
    await user.click(
      await screen.findByRole("button", { name: "Make a new link" }),
    );

    await screen.findByRole("alert");
    expectSignInLink(
      "You were signed out. Sign in again to make a new join link.",
    );
  });

  it("shows the Sign in link when turning the link off finds the login ended", async () => {
    vi.mocked(disableInviteLinkAction).mockResolvedValue(
      signedOut("turn off the join link"),
    );
    const user = userEvent.setup();
    render(<ShareInviteLink courseId="course-1" inviteToken="abc-123" />);

    await user.click(screen.getByRole("button", { name: "Turn off link" }));
    await user.click(await screen.findByRole("button", { name: "Turn off" }));

    await screen.findByRole("alert");
    expectSignInLink(
      "You were signed out. Sign in again to turn off the join link.",
    );
  });
});
