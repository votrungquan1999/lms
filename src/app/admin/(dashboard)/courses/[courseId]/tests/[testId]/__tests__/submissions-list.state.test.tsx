// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import type { SubmissionRow } from "src/lib/test-submissions-read";
import { describe, expect, it } from "vitest";
import {
  SubmissionsListProvider,
  useSubmissionsList,
  useSubmissionsListActions,
} from "../(tabs)/submissions/submissions-list.state";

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
