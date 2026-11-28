// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReleaseButton } from "../(tabs)/release-button";

const releaseTestAction = vi.fn();
const releaseCorrectAnswersAction = vi.fn();

vi.mock("../grading/actions", () => ({
  releaseTestAction: (...args: unknown[]) => releaseTestAction(...args),
  releaseCorrectAnswersAction: (...args: unknown[]) =>
    releaseCorrectAnswersAction(...args),
}));

const released = { success: true, message: "Released" };

describe("ReleaseButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("posts nothing until the teacher confirms, then posts one whole-test grades release with the test and course ids", async () => {
    const user = userEvent.setup();
    releaseTestAction.mockResolvedValue(released);
    render(<ReleaseButton kind="grades" testId="test-1" courseId="course-1" />);

    await user.click(screen.getByRole("button", { name: "Release…" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "including students graded later?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(releaseTestAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Release…" }));
    await user.click(screen.getByRole("button", { name: "Release" }));

    await waitFor(() => expect(releaseTestAction).toHaveBeenCalledTimes(1));
    const formData = releaseTestAction.mock.calls[0][1] as FormData;
    expect(formData.get("testId")).toBe("test-1");
    expect(formData.get("courseId")).toBe("course-1");
    expect(formData.get("mode")).toBe("whole");
    expect(formData.get("alsoCorrectAnswers")).toBe("false");
    expect(formData.getAll("studentId")).toEqual([]);
    expect(releaseCorrectAnswersAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("posts the correct answers release for the correct answers kind", async () => {
    const user = userEvent.setup();
    releaseCorrectAnswersAction.mockResolvedValue({
      success: true,
      message: "Correct answers released",
      releasedAt: "2026-03-04T10:00:00.000Z",
    });
    render(
      <ReleaseButton
        kind="correctAnswers"
        testId="test-1"
        courseId="course-1"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Release…" }));
    await user.click(screen.getByRole("button", { name: "Release" }));

    await waitFor(() =>
      expect(releaseCorrectAnswersAction).toHaveBeenCalledTimes(1),
    );
    const formData = releaseCorrectAnswersAction.mock.calls[0][1] as FormData;
    expect(formData.get("testId")).toBe("test-1");
    expect(formData.get("courseId")).toBe("course-1");
    expect(releaseTestAction).not.toHaveBeenCalled();
  });

  it("shows the refusal next to the button, which stays available", async () => {
    const user = userEvent.setup();
    releaseTestAction.mockResolvedValue({
      success: false,
      message: "Unauthorized: admin access required",
    });
    render(<ReleaseButton kind="grades" testId="test-1" courseId="course-1" />);

    await user.click(screen.getByRole("button", { name: "Release…" }));
    await user.click(screen.getByRole("button", { name: "Release" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unauthorized: admin access required",
    );
    expect(screen.getByRole("button", { name: "Release…" })).toBeEnabled();
  });
});
