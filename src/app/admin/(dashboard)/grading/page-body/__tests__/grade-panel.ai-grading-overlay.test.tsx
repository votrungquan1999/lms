// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  type AutoGradeSubmissionState,
  autoGradeSubmissionAction,
  type RegenerateSubmissionState,
  regenerateSubmissionAction,
} from "../../../courses/[courseId]/tests/[testId]/grading/ai-grade-actions";
import { AiGradingRequestProvider } from "../ai-grading-request.state";
import { GradePanelShell } from "../grade-panel.ui";
import { MoreMenu } from "../more-menu";

vi.mock(
  "../../../courses/[courseId]/tests/[testId]/grading/ai-grade-actions",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    autoGradeSubmissionAction: vi.fn(),
    regenerateSubmissionAction: vi.fn(),
  }),
);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

/** A promise the test settles by hand, so the request stays in flight until it does. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** The grade panel for Ada, with the Grade with AI button in its header. */
function renderPanel({
  aiGradingStartedAt = null,
  hasSuggestions = false,
}: {
  aiGradingStartedAt?: Date | null;
  hasSuggestions?: boolean;
} = {}) {
  return render(
    <AiGradingRequestProvider>
      <GradePanelShell
        questionOrder={1}
        studentName="Ada Lovelace"
        studentUsername="ada"
        aiGradingStartedAt={aiGradingStartedAt}
        headerAction={
          <MoreMenu
            testId="test-1"
            courseId="course-1"
            studentId="student-1"
            offerAutoGrade={!hasSuggestions}
            offerRegenerateAll={hasSuggestions}
            aiGradingStartedAt={aiGradingStartedAt}
          />
        }
      >
        <p>Score form</p>
      </GradePanelShell>
    </AiGradingRequestProvider>,
  );
}

describe("Feature: the grade panel shows it is grading as soon as Grade with AI is pressed", () => {
  it("covers the panel while the request is on its way, then lifts and shows the refusal when the request fails", async () => {
    // Given a request that answers only when the test says so
    const request = deferred<AutoGradeSubmissionState>();
    vi.mocked(autoGradeSubmissionAction).mockReturnValue(request.promise);
    renderPanel();

    // When the teacher presses Grade with AI
    await userEvent.click(
      screen.getByRole("button", { name: "Grade with AI" }),
    );

    // Then the panel says AI is grading Ada, before the page knows of any job
    const panel = screen.getByTestId("grade-card");
    expect(await within(panel).findByRole("status")).toHaveTextContent(
      "AI is grading Ada Lovelace's answers…",
    );

    // When the server refuses
    await act(async () => {
      request.resolve({
        success: false,
        message: "AI grading is already in progress for this submission.",
      });
    });

    // Then the overlay is gone and the refusal is readable
    expect(within(panel).queryByRole("status")).toBeNull();
    expect(
      within(panel).getByText(
        "AI grading is already in progress for this submission.",
      ),
    ).toBeVisible();
  });
});

describe("Feature: the grade panel shows it is grading as soon as Regenerate all is sent", () => {
  it("covers the panel while the regenerate request is on its way", async () => {
    // Given a student with suggestions and a regenerate request that never answers
    vi.mocked(regenerateSubmissionAction).mockReturnValue(
      new Promise<RegenerateSubmissionState>(() => {}),
    );
    renderPanel({ hasSuggestions: true });

    // When the teacher sends Regenerate all with a reason
    await userEvent.click(screen.getByRole("button", { name: /More/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Regenerate all with AI…" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(
      within(dialog).getByLabelText(/reason/i),
      "Too lenient on partial credit",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Regenerate all" }),
    );

    // Then the grade panel says AI is grading Ada (hidden from screen readers only while the modal is open)
    expect(
      await within(screen.getByTestId("grade-card")).findByRole("status", {
        hidden: true,
      }),
    ).toHaveTextContent("AI is grading Ada Lovelace's answers…");
  });
});
