// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EXPECTED_SCHOOL_FIELD } from "src/lib/expected-school";
import { setScreenWidth } from "src/tests/screen-width";
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitTestAction } from "../actions";
import { FlagButton } from "../flag-button";
import { SubmitCheck, SubmitTestTrigger } from "../submit-test-button";
import { TestTakingProvider } from "../test-taking.state";

vi.mock("../actions", () => ({ submitTestAction: vi.fn() }));

let restoreScreen: (() => void) | undefined;

afterEach(() => {
  restoreScreen?.();
  restoreScreen = undefined;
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
  flaggableIds = [],
}: {
  isPractice?: boolean;
  questions?: { id: string; order: number }[];
  answeredIds?: string[];
  deadlineMs?: number | null;
  /** Questions whose flag buttons are drawn beside the trigger, in this order. */
  flaggableIds?: string[];
} = {}) {
  render(
    <TestTakingProvider
      studentId="stu-1"
      testId="test-1"
      questionIds={questions.map((q) => q.id)}
    >
      <SubmitTestTrigger />
      {flaggableIds.map((id) => (
        <FlagButton key={id} questionId={id} />
      ))}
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
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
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

  it("offers a Sign in link in a new tab inside the check when the login ended", async () => {
    vi.mocked(submitTestAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to hand in your test.",
    });
    renderCheck();
    const check = await openCheck();

    await userEvent.click(
      within(check).getByRole("button", { name: "Submit test" }),
    );

    const link = await within(check).findByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/student/login");
    expect(link).toHaveAttribute("target", "_blank");
    expect(within(check).getByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to hand in your test.",
    );
  });

  it("does not show an earlier refusal when the check is reopened", async () => {
    // Given a hand-in the server refused, and the student closed the check with Keep working
    vi.mocked(submitTestAction).mockResolvedValue({
      success: false,
      message: "You are not enrolled in this course",
    });
    renderCheck();
    const check = await openCheck();
    await userEvent.click(
      within(check).getByRole("button", { name: "Submit test" }),
    );
    await within(check).findByRole("alert");
    await userEvent.click(
      within(check).getByRole("button", { name: "Keep working" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );

    // When the student opens the check again
    const reopened = await openCheck();

    // Then the old refusal is gone
    expect(within(reopened).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("on a practice test drops 'for grading' and the empty-answer line, and says so for one question", async () => {
    // Given a practice test with one unanswered question, on a computer
    restoreScreen = setScreenWidth(1280);
    renderCheck({
      isPractice: true,
      questions: [{ id: "q1", order: 1 }],
      answeredIds: [],
    });

    // When the student opens the check
    const check = await openCheck();

    // Then the heading fits a practice test and the unanswered count is not repeated
    expect(
      within(check).getByRole("heading", { name: "Submit test?" }),
    ).toBeInTheDocument();
    expect(check).toHaveTextContent(
      "You can't change your answers after you submit.",
    );
    expect(check).not.toHaveTextContent("You answered");

    // And the unanswered question is still listed
    expect(
      within(check).getByRole("link", {
        name: "Go to question 1, not answered",
      }),
    ).toBeInTheDocument();
  });

  it("says how much time is left on a timed test", async () => {
    // Given a test whose timer ends in six minutes, on a computer
    restoreScreen = setScreenWidth(1280);
    renderCheck({ deadlineMs: Date.now() + 6 * 60_000 + 15_000 });

    // When the student opens the check
    const check = await openCheck();

    // Then it names the time left
    expect(check).toHaveTextContent(/0[56]:\d\d left on the timer\./);
  });

  it("on a phone is a bottom sheet with the phone words, stacked Submit test and Keep working, and no outside-tap close", async () => {
    // Given a phone-width screen (the test setup's default), a timed test with one of two answered, and the answered one flagged
    renderCheck({
      answeredIds: ["q1"],
      deadlineMs: Date.now() + 6 * 60_000,
      flaggableIds: ["q1"],
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Flag for review" }),
    );

    // When the student opens the check
    const check = await openCheck();

    // Then it speaks in the phone words, with the unanswered count in amber and no time line
    expect(check).toHaveTextContent("You've answered 1 out of 2 questions.");
    expect(within(check).getByText("1 question unanswered.")).toBeVisible();
    expect(check).toHaveTextContent(
      "You won't be able to edit your answers after submission.",
    );
    expect(check).not.toHaveTextContent("on the timer");

    // And the flagged group says flags don't block the hand-in
    expect(
      within(check).getByRole("region", { name: "Flagged for review · 1" }),
    ).toHaveTextContent(
      "It is answered. Flags don't stop you submitting. Flags stay on this device and clear when you submit the test.",
    );

    // And Keep working replaces Cancel
    expect(
      within(check).getByRole("button", { name: "Keep working" }),
    ).toBeVisible();
    expect(
      within(check).queryByRole("button", { name: "Cancel" }),
    ).not.toBeInTheDocument();

    // And a tap outside does not close it, but Keep working does
    // (Radix marks the page behind the sheet pointer-events: none, so the tap is dispatched without that check)
    const overlay = document.querySelector(
      '[data-slot="alert-dialog-overlay"]',
    );
    expect(overlay).not.toBeNull();
    await userEvent.setup({ pointerEventsCheck: 0 }).click(overlay as Element);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.click(
      within(check).getByRole("button", { name: "Keep working" }),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(submitTestAction).not.toHaveBeenCalled();
  });

  it("does not say the flagged questions are answered when one of two flagged questions has no answer", async () => {
    // Given two flagged questions, one answered and one not, on a computer
    restoreScreen = setScreenWidth(1280);
    renderCheck({ answeredIds: ["q1"], flaggableIds: ["q1", "q2"] });
    for (const flag of screen.getAllByRole("button", {
      name: "Flag for review",
    })) {
      await userEvent.click(flag);
    }

    // When the student opens the check
    const check = await openCheck();

    // Then both are listed as flagged, without any claim that they are answered
    const flagged = within(check).getByRole("region", {
      name: "Flagged for review · 2",
    });
    expect(flagged).toHaveTextContent(
      "Flags stay on this device and clear when you submit the test.",
    );
    expect(flagged).not.toHaveTextContent("Both are answered.");
  });

  it("stays open and says so when the hand-in request fails, and hands in on the next press", async () => {
    // Given a hand-in that loses its connection
    vi.mocked(submitTestAction).mockRejectedValueOnce(
      new TypeError("Failed to fetch"),
    );
    renderCheck();
    const check = await openCheck();
    const submit = within(check).getByRole("button", { name: "Submit test" });
    await userEvent.click(submit);

    // Then the check says what is known, without claiming either way
    expect(await within(check).findByRole("alert")).toHaveTextContent(
      "Your test may not be submitted yet. Check your internet and try again.",
    );

    // And pressing again hands it in
    vi.mocked(submitTestAction).mockResolvedValueOnce({
      success: true,
      message: "Test submitted for grading",
    });
    await userEvent.click(submit);
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
  });
});
