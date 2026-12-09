// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { autoGradeSubmissionAction } from "../../../courses/[courseId]/tests/[testId]/grading/ai-grade-actions";
import { MoreMenu } from "../more-menu";

vi.mock(
  "../../../courses/[courseId]/tests/[testId]/grading/ai-grade-actions",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    autoGradeSubmissionAction: vi.fn(),
  }),
);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("Feature: the Grade with AI button on the grade panel", () => {
  it("cannot be pressed again while its request is still running", async () => {
    // Given a request that never answers
    vi.mocked(autoGradeSubmissionAction).mockReturnValue(new Promise(() => {}));
    render(
      <MoreMenu
        testId="test-1"
        courseId="course-1"
        studentId="student-1"
        offerAutoGrade
        offerRegenerateAll={false}
        aiGradingStartedAt={null}
      />,
    );

    // When the teacher presses Grade with AI
    await userEvent.click(
      screen.getByRole("button", { name: "Grade with AI" }),
    );

    // Then the button is locked and the request went out once
    expect(
      await screen.findByRole("button", { name: "Grade with AI" }),
    ).toBeDisabled();
    expect(autoGradeSubmissionAction).toHaveBeenCalledTimes(1);
  });
});
