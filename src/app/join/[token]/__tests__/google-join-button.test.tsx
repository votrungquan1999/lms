// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { authClient } from "src/lib/auth-client";
import { describe, expect, it, vi } from "vitest";
import { GoogleJoinButton } from "../google-join-button";

vi.mock("src/lib/auth-client", () => ({
  authClient: { signIn: { social: vi.fn() } },
}));

describe("GoogleJoinButton", () => {
  it("sends a cancelled Google sign-in back to the join link", async () => {
    vi.mocked(authClient.signIn.social).mockResolvedValueOnce({
      data: null,
    } as never);
    render(<GoogleJoinButton token="abc123" />);

    await userEvent.click(
      screen.getByRole("button", { name: "Continue with Google" }),
    );

    expect(authClient.signIn.social).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCallbackURL: "/join/abc123?error=google",
      }),
    );
  });
});
