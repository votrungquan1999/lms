// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EXPECTED_SCHOOL_FIELD } from "src/lib/expected-school";
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitTestAction } from "../actions";
import { SubmitCheck, SubmitTestTrigger } from "../submit-test-button";
import { TestTakingProvider } from "../test-taking.state";

vi.mock("../actions", () => ({ submitTestAction: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
});

const QUESTIONS = [
  { id: "q1", order: 1 },
  { id: "q2", order: 2 },
];

function renderCheck({
  isPractice = false,
  questions = QUESTIONS,
  answeredIds = ["q1"],
  deadlineMs = null,
}: {
  isPractice?: boolean;
  questions?: { id: string; order: number }[];
  answeredIds?: string[];
  deadlineMs?: number | null;
} = {}) {
  render(
    <TestTakingProvider
      studentId="stu-1"
      testId="test-1"
      questionIds={questions.map((q) => q.id)}
    >
      <SubmitTestTrigger />
      <SubmitCheck
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questions={questions}
        answeredIds={answeredIds}
        deadlineMs={deadlineMs}
        isPractice={isPractice}
      />
    </TestTakingProvider>,
  );
}

async function openCheck() {
  await userEvent.click(screen.getByRole("button", { name: "Submit test" }));
  return screen.findByRole("alertdialog");
}

describe("Feature: the submit check", () => {
  it("hands in once with the test, the course and the school the page was opened in", async () => {
    // Given a check that is open
    vi.mocked(submitTestAction).mockResolvedValue({
      success: true,
      message: "Test submitted for grading",
    });
    renderCheck();
    const check = await openCheck();

    // When the student presses Submit test in it
    await userEvent.click(
      within(check).getByRole("button", { name: "Submit test" }),
    );

    // Then the action ran once with the form's three fields
    expect(submitTestAction).toHaveBeenCalledTimes(1);
    const formData = vi.mocked(submitTestAction).mock.calls[0][1];
    expect(formData.get("testId")).toBe("test-1");
    expect(formData.get("courseId")).toBe("course-1");
    expect(formData.get(EXPECTED_SCHOOL_FIELD)).toBe("school-a");

    // And the check closes on success
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("hands in once when Submit test is pressed again while the hand-in is running", async () => {
    // Given a hand-in that has not answered yet
    let finishHandIn: (state: { success: boolean; message: string }) => void =
      () => {};
    vi.mocked(submitTestAction).mockReturnValue(
      new Promise((resolve) => {
        finishHandIn = resolve;
      }),
    );
    renderCheck();
    const check = await openCheck();

    // When the student presses Submit test twice
    await userEvent.click(
      within(check).getByRole("button", { name: "Submit test" }),
    );
    const pending = within(check).getByRole("button", {
      name: "Submitting...",
    });
    expect(pending).toBeDisabled();
    await userEvent.click(pending);

    // Then, once the hand-in finishes, it ran exactly once
    await act(async () =>
      finishHandIn({ success: true, message: "Test submitted for grading" }),
    );
    expect(submitTestAction).toHaveBeenCalledTimes(1);
  });

  it("stays open and shows the refusal inside the check when the hand-in is refused", async () => {
    // Given a hand-in the server refuses
    vi.mocked(submitTestAction).mockResolvedValue({
      success: false,
      message: "You are not enrolled in this course",
    });
    renderCheck();
    const check = await openCheck();

    // When the student presses Submit test in the check
    await userEvent.click(
      within(check).getByRole("button", { name: "Submit test" }),
    );

    // Then the check stays open and says why
    expect(await within(check).findByRole("alert")).toHaveTextContent(
      "You are not enrolled in this course",
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("on a practice test drops 'for grading' and the empty-answer line, and says so for one question", async () => {
    // Given a practice test with one unanswered question
    renderCheck({
      isPractice: true,
      questions: [{ id: "q1", order: 1 }],
      answeredIds: [],
    });

    // When the student opens the check
    const check = await openCheck();

    // Then the heading and the count line fit a practice test
    expect(
      within(check).getByRole("heading", { name: "Submit test?" }),
    ).toBeInTheDocument();
    expect(check).toHaveTextContent("You answered 0 of 1 question.");
    expect(check).not.toHaveTextContent("counts as 0");

    // And the unanswered question is still listed
    expect(
      within(check).getByRole("link", {
        name: "Go to question 1, not answered",
      }),
    ).toBeInTheDocument();
  });

  it("says how much time is left on a timed test", async () => {
    // Given a test whose timer ends in six minutes
    renderCheck({ deadlineMs: Date.now() + 6 * 60_000 + 15_000 });

    // When the student opens the check
    const check = await openCheck();

    // Then it names the time left
    expect(check).toHaveTextContent(/0[56]:\d\d left on the timer\./);
  });
});
