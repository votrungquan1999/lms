// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { LogoutButton } from "../logout-button";

const { push, signOut } = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("src/lib/auth-client", () => ({ authClient: { signOut } }));

it("says the person may still be signed in when Sign Out cannot reach the server", async () => {
  signOut.mockRejectedValue(new TypeError("Failed to fetch"));
  render(<LogoutButton />);

  await userEvent.click(screen.getByRole("button", { name: "Sign Out" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "You may still be signed in. Check your internet and try again.",
  );
  expect(push).not.toHaveBeenCalled();
});
