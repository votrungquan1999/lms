// @vitest-environment jsdom
import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { ReleaseMode } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
import type { SubmissionRow } from "src/lib/test-submissions-read";
import { describe, expect, it, vi } from "vitest";
import {
  SubmissionsListProvider,
  useSubmissionsList,
  useSubmissionsListActions,
} from "../(tabs)/submissions/submissions-list.state";
import { SubmissionsList } from "../(tabs)/submissions/submissions-list.ui";
import { releaseTestAction } from "../grading/actions";

vi.mock("../grading/actions", () => ({ releaseTestAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function row(
  studentId: string,
  status: SubmissionRow["status"],
  releasable: boolean,
): SubmissionRow {
  return {
    studentId,
    name: studentId.toUpperCase(),
    storedName: studentId.toUpperCase(),
    username: studentId,
    status,
    note: "",
    choice: "—",
    handGraded: "—",
    total: "—",
    studentsSee: "—",
    action: null,
    releasable,
  };
}

const ROWS = [
  row("a", "graded", true),
  row("b", "graded", true),
  row("c", "waiting", false),
];

/** Mounts the list state over `rows`; `setRows` stands for a server refresh that hands the provider new rows. */
function mount(rows: SubmissionRow[] = ROWS) {
  let current = rows;
  const view = renderHook(
    () => ({
      list: useSubmissionsList(),
      actions: useSubmissionsListActions(),
    }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SubmissionsListProvider rows={current}>
          {children}
        </SubmissionsListProvider>
      ),
    },
  );
  return {
    result: view.result,
    setRows(next: SubmissionRow[]) {
      current = next;
      view.rerender();
    },
  };
}

describe("Feature: ticking students on the Submissions list", () => {
  it("select all ticks every releasable row of the whole list, also the rows a chip hides", () => {
    // Given a Waiting chip that hides both graded rows
    const view = mount();
    act(() => view.result.current.actions.setChip("waiting"));
    expect(view.result.current.list.visible.map((r) => r.studentId)).toEqual([
      "c",
    ]);

    // When the teacher selects all
    act(() => view.result.current.actions.selectAllReleasable());

    // Then both graded students are selected although the chip hides them
    expect([...view.result.current.list.effectiveSelected].sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("a search finds a student by the name the teacher typed as well as by the nickname shown", () => {
    // Given a student shown by nickname whose typed name differs
    const nicknamed: SubmissionRow = {
      ...row("o", "graded", true),
      name: "Olive",
      storedName: "Nguyen Thi Olive",
    };
    const view = mount([nicknamed, row("z", "graded", true)]);

    // When the teacher searches the typed name, without accents or case
    act(() => view.result.current.actions.setQuery("NGUYEN"));

    // Then only Olive stays
    expect(view.result.current.list.visible.map((r) => r.studentId)).toEqual([
      "o",
    ]);
  });

  it("a tick survives a search that hides the row", () => {
    // Given Alice is ticked
    const view = mount();
    act(() => view.result.current.actions.toggleSelected("a"));

    // When the teacher types a search that matches nobody
    act(() => view.result.current.actions.setQuery("zzz"));

    // Then no row is visible and Alice still counts
    expect(view.result.current.list.visible).toHaveLength(0);
    expect([...view.result.current.list.effectiveSelected]).toEqual(["a"]);
  });

  it("the header box reads unticked, part-ticked and ticked, and a press when all are ticked clears them", () => {
    const view = mount();
    const list = () => view.result.current.list;
    const actions = () => view.result.current.actions;

    // Given nothing is ticked
    expect(list().selectAllState).toBe(false);
    expect(list().releasableCount).toBe(2);

    // When one of two releasable students is ticked
    act(() => actions().toggleSelected("a"));
    expect(list().selectAllState).toBe("indeterminate");

    // When both are
    act(() => actions().toggleSelected("b"));
    expect(list().selectAllState).toBe(true);

    // Then pressing select all clears them
    act(() => actions().selectAllReleasable());
    expect(list().effectiveSelected.size).toBe(0);
    expect(list().selectAllState).toBe(false);
  });

  it("a ticked student who stops being releasable after a refresh leaves the selection", () => {
    // Given Alice and Bob are ticked
    const view = mount();
    act(() => view.result.current.actions.selectAllReleasable());

    // When a refresh hands in rows that mark Bob not releasable
    view.setRows([
      row("a", "graded", true),
      row("b", "graded", false),
      row("c", "waiting", false),
    ]);

    // Then only Alice counts
    expect([...view.result.current.list.effectiveSelected]).toEqual(["a"]);
  });

  it("the result line of a release goes away on the next tick, chip or search", () => {
    const view = mount();
    const list = () => view.result.current.list;
    const actions = () => view.result.current.actions;
    for (const change of [
      () => actions().toggleSelected("a"),
      () => actions().setChip("graded"),
      () => actions().setQuery("a"),
    ]) {
      // Given a release just reported 2 students
      act(() => actions().markReleased(2));
      expect(list().releasedCount).toBe(2);

      // When the teacher changes a tick, the chip or the search
      act(change);

      // Then the line is gone
      expect(list().releasedCount).toBeNull();
    }
  });

  it("counts a Redo requested row, and a pressed Redo requested chip with no such row behaves as All", () => {
    // Given a refresh that leaves one open redo
    const view = mount([...ROWS, row("d", "redoRequested", false)]);
    expect(view.result.current.list.counts.redoRequested).toBe(1);
    act(() => view.result.current.actions.setChip("redoRequested"));
    expect(view.result.current.list.visible.map((r) => r.studentId)).toEqual([
      "d",
    ]);

    // When another refresh hands in rows without a redo
    view.setRows(ROWS);

    // Then the pressed chip reads as All instead of hiding every row
    expect(view.result.current.list.chip).toBe("all");
    expect(view.result.current.list.visible).toHaveLength(3);
  });
});

describe("Feature: releasing one student's grade from the Submissions table", () => {
  function renderList(rows: SubmissionRow[]) {
    render(
      <SubmissionsListProvider rows={rows}>
        <SubmissionsList
          isPractice={false}
          offerSelection
          courseId="course-1"
          testId="test-1"
          testTitle="Midterm"
        />
      </SubmissionsListProvider>,
    );
  }

  it("a Graded row whose grade is hidden has a Release button that releases that student alone with one request", async () => {
    // Given Alice is graded and not released, Bob is graded and Cara is waiting
    vi.mocked(releaseTestAction).mockResolvedValue({
      success: true,
      message: "",
    });
    renderList([
      row("a", "graded", true),
      row("b", "graded", false),
      row("c", "waiting", false),
    ]);

    // Then only Alice's row offers a Release button
    expect(
      screen.getAllByRole("button", { name: /^Release grade to/ }),
    ).toHaveLength(1);

    // When the teacher presses it
    await userEvent.click(
      screen.getByRole("button", { name: "Release grade to A" }),
    );

    // Then one request carries the Chosen mode and Alice only
    expect(releaseTestAction).toHaveBeenCalledTimes(1);
    const form = vi.mocked(releaseTestAction).mock.calls[0][1];
    expect(form.get("mode")).toBe(ReleaseMode.Chosen);
    expect(form.get("testId")).toBe("test-1");
    expect(form.get("courseId")).toBe("course-1");
    expect(form.getAll("studentId")).toEqual(["a"]);
    expect(form.get("alsoCorrectAnswers")).toBeNull();

    // And the table says so
    expect(await screen.findByText("Released to 1 student.")).toBeVisible();
  });

  it("releasing one row keeps the teacher's other ticks", async () => {
    // Given Alice and Bob are ticked and Cara is graded and not ticked
    vi.mocked(releaseTestAction).mockResolvedValue({
      success: true,
      message: "",
    });
    renderList([
      row("a", "graded", true),
      row("b", "graded", true),
      row("c", "graded", true),
    ]);
    await userEvent.click(screen.getByRole("checkbox", { name: "Select A" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Select B" }));

    // When the teacher presses Release on Cara's row
    await userEvent.click(
      screen.getByRole("button", { name: "Release grade to C" }),
    );

    // Then the result line shows and Alice and Bob stay ticked
    expect(await screen.findByText("Released to 1 student.")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Select A" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select B" })).toBeChecked();
  });

  it("a refused release shows its reason beside the row and no result line", async () => {
    vi.mocked(releaseTestAction).mockResolvedValue({
      success: false,
      message: "Her redo is open.",
    });
    renderList([row("a", "graded", true)]);

    await userEvent.click(
      screen.getByRole("button", { name: "Release grade to A" }),
    );

    expect(await screen.findByText("Her redo is open.")).toBeVisible();
    expect(screen.queryByText(/^Released to/)).toBeNull();
  });
});
