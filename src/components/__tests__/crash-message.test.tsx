// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { CrashMessage } from "../crash-message";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

it("Try again fetches the page again as well as redrawing it, and Return Home leads out", async () => {
  const reset = vi.fn();
  render(<CrashMessage reset={reset} />);

  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(refresh).toHaveBeenCalledOnce();
  expect(reset).toHaveBeenCalledOnce();
  expect(screen.getByRole("link", { name: "Return Home" })).toHaveAttribute(
    "href",
    "/",
  );
});
