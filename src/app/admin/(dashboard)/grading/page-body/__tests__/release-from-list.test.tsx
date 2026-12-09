// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { releaseTestAction } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GradedGroupProvider } from "../../graded-group.state";
import { ReleasedNotice } from "../../to-grade.ui";
import { ReleaseMode } from "../grading-page-body.type";
import { ReleaseFromGradedGroup } from "../release-from-graded-group";
import { ReleaseFromList } from "../release-from-list";

vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions",
  () => ({ releaseTestAction: vi.fn() }),
);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function rosterWith(graded: number) {
  return {
    counts: {
      graded,
      waiting: 0,
      stillWriting: 0,
      redoRequested: 0,
      notStarted: 0,
    },
    students: [],
    offerCorrectAnswers: false,
    choiceQuestionCount: 0,
  };
}

/** A fetch whose answers the test sends by hand, one per call. */
function manualFetch() {
  const answers: Array<(roster: unknown) => void> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise((resolve) => {
          answers.push((roster) =>
            resolve({ ok: true, json: async () => roster }),
          );
        }),
    ),
  );
  return answers;
}

describe("Feature: the Release button on a list row", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("ignores a roster answer that belongs to an earlier opening", async () => {
    // Given the teacher opened the dialog, closed it before the roster came back, and opened it again
    const answers = manualFetch();
    render(<ReleaseFromList testId="t1" courseId="c1" testTitle="Midterm" />);
    await userEvent.click(screen.getByRole("button", { name: "Release…" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Release…" }));
    expect(answers).toHaveLength(2);

    // When the first opening's answer arrives late
    answers[0]?.(rosterWith(9));

    // Then the second opening still waits for its own answer instead of showing the old counts
    await waitFor(() =>
      expect(screen.getByText("Loading students…")).toBeInTheDocument(),
    );
    expect(screen.queryByText(/9 graded/)).not.toBeInTheDocument();

    // When the second opening's answer arrives
    answers[1]?.(rosterWith(2));

    // Then its counts show
    expect(await screen.findByText(/2 graded/)).toBeInTheDocument();
  });

  it("shows the given label, can be disabled and opens the dialog pre-ticked", async () => {
    // Given a button labelled Release to selected, disabled
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          ...rosterWith(1),
          students: [
            {
              id: "a",
              name: "Alice",
              storedName: "Alice",
              username: "alice",
              status: "graded",
            },
          ],
        }),
      })),
    );
    const { rerender } = render(
      <ReleaseFromList
        testId="t1"
        courseId="c1"
        testTitle="Midterm"
        disabled
        initialMode={ReleaseMode.Chosen}
        initialChosenIds={new Set(["a"])}
      >
        Release to selected
      </ReleaseFromList>,
    );

    // Then it reads that and cannot be pressed
    expect(
      screen.getByRole("button", { name: "Release to selected" }),
    ).toBeDisabled();

    // When it is enabled and pressed
    rerender(
      <ReleaseFromList
        testId="t1"
        courseId="c1"
        testTitle="Midterm"
        initialMode={ReleaseMode.Chosen}
        initialChosenIds={new Set(["a"])}
      >
        Release to selected
      </ReleaseFromList>,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Release to selected" }),
    );

    // Then the dialog opens in chosen mode with Alice ticked
    expect(
      await screen.findByRole("button", { name: "Release to 1 student" }),
    ).toBeEnabled();
  });

  it.each([
    [3, "Midterm: released to 3 students."],
    [1, "Midterm: released to 1 student."],
  ])(
    "says the test's name and who can see their grade after a release of %i, and links to its Submissions tab",
    async (graded, line) => {
      // Given a test with graded students, and a release the server accepts
      vi.mocked(releaseTestAction).mockResolvedValue({
        success: true,
        message: "Released",
      });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ok: true, json: async () => rosterWith(graded) })),
      );
      render(
        <GradedGroupProvider>
          <ReleasedNotice />
          <ReleaseFromGradedGroup
            testId="t1"
            courseId="c1"
            testTitle="Midterm"
          />
        </GradedGroupProvider>,
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      // When the teacher releases the whole test
      await userEvent.click(screen.getByRole("button", { name: "Release…" }));
      await userEvent.click(
        await screen.findByRole("button", { name: "Release" }),
      );

      // Then the notice names the test and the number, and links to its Submissions tab
      expect(await screen.findByRole("status")).toHaveTextContent(line);
      expect(screen.getByRole("link", { name: "Midterm" })).toHaveAttribute(
        "href",
        "/admin/courses/c1/tests/t1/submissions",
      );
      expect(releaseTestAction).toHaveBeenCalledTimes(1);
    },
  );
});
