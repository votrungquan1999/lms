// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderReleaseButton } from "../(tabs)/header-release-button";

const usePathname = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => usePathname(),
}));

const releaseTestAction = vi.fn();
const releaseCorrectAnswersAction = vi.fn();

vi.mock("../grading/actions", () => ({
  releaseTestAction: (...args: unknown[]) => releaseTestAction(...args),
  releaseCorrectAnswersAction: (...args: unknown[]) =>
    releaseCorrectAnswersAction(...args),
}));

const TEST_PATH = "/admin/courses/course-1/tests/test-1";

/**
 * Feature: the header's grades Release… button
 * As a teacher on the Settings tab
 * I want only the card's Release… to show
 * So that a second confirm in the same tab cannot re-stamp the release date.
 */
describe("Feature: header grades Release… button", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows on the Questions tab", () => {
    usePathname.mockReturnValue(TEST_PATH);
    render(<HeaderReleaseButton courseId="course-1" testId="test-1" />);

    expect(screen.getByRole("button", { name: "Release…" })).toBeVisible();
  });

  it("is hidden on the Settings tab, where the card has its own", () => {
    usePathname.mockReturnValue(`${TEST_PATH}/settings`);
    render(<HeaderReleaseButton courseId="course-1" testId="test-1" />);

    expect(
      screen.queryByRole("button", { name: "Release…" }),
    ).not.toBeInTheDocument();
  });

  it("confirms Release grades? and posts the grades release, not the correct answers one", async () => {
    const user = userEvent.setup();
    usePathname.mockReturnValue(TEST_PATH);
    releaseTestAction.mockResolvedValue({ success: true, message: "Released" });
    render(<HeaderReleaseButton courseId="course-1" testId="test-1" />);

    await user.click(screen.getByRole("button", { name: "Release…" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Release grades?",
    );
    await user.click(screen.getByRole("button", { name: "Release" }));

    await waitFor(() => expect(releaseTestAction).toHaveBeenCalledTimes(1));
    expect((releaseTestAction.mock.calls[0][1] as FormData).get("mode")).toBe(
      "whole",
    );
    expect(releaseCorrectAnswersAction).not.toHaveBeenCalled();
  });
});
