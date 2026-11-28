// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReleaseButton } from "../(tabs)/release-button";

const releaseCorrectAnswersAction = vi.fn();

vi.mock("../grading/actions", () => ({
  releaseCorrectAnswersAction: (...args: unknown[]) =>
    releaseCorrectAnswersAction(...args),
}));

describe("ReleaseButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("posts nothing until the teacher confirms, then posts one correct-answers release with the test and course ids", async () => {
    const user = userEvent.setup();
    releaseCorrectAnswersAction.mockResolvedValue({
      success: true,
      message: "Correct answers released",
      releasedAt: "2026-03-04T10:00:00.000Z",
    });
    render(<ReleaseButton testId="test-1" courseId="course-1" />);

    await user.click(
      screen.getByRole("button", { name: "Release correct answers…" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "Release the correct answers to every student in this course?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(releaseCorrectAnswersAction).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Release correct answers…" }),
    );
    await user.click(screen.getByRole("button", { name: "Release" }));

    await waitFor(() =>
      expect(releaseCorrectAnswersAction).toHaveBeenCalledTimes(1),
    );
    const formData = releaseCorrectAnswersAction.mock.calls[0][1] as FormData;
    expect(formData.get("testId")).toBe("test-1");
    expect(formData.get("courseId")).toBe("course-1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the refusal next to the button, which stays available", async () => {
    const user = userEvent.setup();
    releaseCorrectAnswersAction.mockResolvedValue({
      success: false,
      message: "Unauthorized: admin access required",
    });
    render(<ReleaseButton testId="test-1" courseId="course-1" />);

    await user.click(
      screen.getByRole("button", { name: "Release correct answers…" }),
    );
    await user.click(screen.getByRole("button", { name: "Release" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unauthorized: admin access required",
    );
    expect(
      screen.getByRole("button", { name: "Release correct answers…" }),
    ).toBeEnabled();
  });
});
