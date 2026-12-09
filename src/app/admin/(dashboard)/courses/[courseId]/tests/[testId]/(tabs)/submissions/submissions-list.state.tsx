"use client";

import { createContext, type ReactNode, useContext, useReducer } from "react";
import { matchesSearch } from "src/lib/search-text";
import type { SubmissionRow } from "src/lib/test-submissions-read";

export type SubmissionsChip = "all" | SubmissionRow["status"];

interface SubmissionsListState {
  query: string;
  chip: SubmissionsChip;
  /** Ticked students; rows that stopped being releasable are filtered out when read. */
  selected: ReadonlySet<string>;
  /** Students released from the table in the last chosen release, null when there is no result to show. */
  releasedCount: number | null;
}

type SubmissionsListAction =
  | { type: "SET_QUERY"; query: string }
  | { type: "SET_CHIP"; chip: SubmissionsChip }
  | { type: "TOGGLE_SELECTED"; studentId: string }
  | { type: "SELECT_ALL_RELEASABLE"; studentIds: string[] }
  | { type: "CLEAR_SELECTED" }
  | { type: "RELEASED"; count: number }
  | { type: "ROW_RELEASED"; studentId: string };

/** Applies the search box, chip and tick choices; any change to them retires the last release's result line. */
function submissionsListReducer(
  state: SubmissionsListState,
  action: SubmissionsListAction,
): SubmissionsListState {
  switch (action.type) {
    case "SET_QUERY":
      return { ...state, query: action.query, releasedCount: null };
    case "SET_CHIP":
      return { ...state, chip: action.chip, releasedCount: null };
    case "TOGGLE_SELECTED": {
      const selected = new Set(state.selected);
      if (selected.has(action.studentId)) selected.delete(action.studentId);
      else selected.add(action.studentId);
      return { ...state, selected, releasedCount: null };
    }
    case "SELECT_ALL_RELEASABLE":
      return {
        ...state,
        selected: new Set(action.studentIds),
        releasedCount: null,
      };
    case "CLEAR_SELECTED":
      return { ...state, selected: new Set() };
    case "RELEASED":
      return { ...state, selected: new Set(), releasedCount: action.count };
    case "ROW_RELEASED": {
      // The row's own button releases that student only, so the other ticks stay
      const selected = new Set(state.selected);
      selected.delete(action.studentId);
      return { ...state, selected, releasedCount: 1 };
    }
    default:
      return state;
  }
}

interface SubmissionsListContextValue {
  state: SubmissionsListState;
  rows: SubmissionRow[];
  dispatch: (action: SubmissionsListAction) => void;
}

const SubmissionsListContext =
  createContext<SubmissionsListContextValue | null>(null);

/**
 * Holds the test's submission rows with the teacher's search text, chip, ticks and the last release's result.
 * @param rows - Every enrolled student's row, in table order.
 */
export function SubmissionsListProvider({
  rows,
  children,
}: {
  rows: SubmissionRow[];
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(submissionsListReducer, {
    query: "",
    chip: "all",
    selected: new Set<string>(),
    releasedCount: null,
  });
  return (
    <SubmissionsListContext.Provider value={{ state, rows, dispatch }}>
      {children}
    </SubmissionsListContext.Provider>
  );
}

function useSubmissionsListContext(): SubmissionsListContextValue {
  const value = useContext(SubmissionsListContext);
  if (!value) {
    throw new Error(
      "useSubmissionsList must be used within SubmissionsListProvider",
    );
  }
  return value;
}

/** The teacher may type the "@" the row shows, which the stored username lacks; each name is checked one at a time so a query cannot span two. */
function matchesQuery(row: SubmissionRow, query: string): boolean {
  const needle = query.trim().replace(/^@/, "");
  return (
    matchesSearch(row.name, needle) ||
    matchesSearch(row.storedName, needle) ||
    matchesSearch(row.username, needle)
  );
}

/** The rows the search and chip leave, each status's whole-list count, the ticked students and the current choices. */
export function useSubmissionsList() {
  const { state, rows } = useSubmissionsListContext();
  const counts: Record<SubmissionsChip, number> = {
    all: rows.length,
    waiting: 0,
    graded: 0,
    writing: 0,
    redoRequested: 0,
    notStarted: 0,
    submitted: 0,
  };
  for (const row of rows) counts[row.status] += 1;
  // A tick survives a server refresh, so a student the refresh marked not releasable must not count
  const effectiveSelected = new Set(
    rows
      .filter((row) => row.releasable && state.selected.has(row.studentId))
      .map((row) => row.studentId),
  );
  const releasableCount = rows.filter((row) => row.releasable).length;
  let selectAllState: boolean | "indeterminate" = false;
  if (effectiveSelected.size > 0) {
    selectAllState =
      effectiveSelected.size === releasableCount ? true : "indeterminate";
  }
  // A refresh can leave no redo behind the pressed chip, which then reads as All instead of hiding every row
  const chip: SubmissionsChip =
    state.chip === "redoRequested" && counts.redoRequested === 0
      ? "all"
      : state.chip;
  return {
    query: state.query,
    chip,
    total: rows.length,
    counts,
    effectiveSelected,
    releasableCount,
    selectAllState,
    releasedCount: state.releasedCount,
    visible: rows.filter(
      (row) =>
        (chip === "all" || row.status === chip) &&
        matchesQuery(row, state.query),
    ),
  };
}

/** What the search box, chips, tick boxes and a finished release do to the list state. */
export function useSubmissionsListActions() {
  const { dispatch, rows, state } = useSubmissionsListContext();
  return {
    setQuery: (query: string) => dispatch({ type: "SET_QUERY", query }),
    setChip: (chip: SubmissionsChip) => dispatch({ type: "SET_CHIP", chip }),
    toggleSelected: (studentId: string) =>
      dispatch({ type: "TOGGLE_SELECTED", studentId }),
    // Over the whole list, not only the rows the chip and search leave; a second press clears
    selectAllReleasable: () => {
      const releasable = rows.filter((row) => row.releasable);
      const allTicked =
        releasable.length > 0 &&
        releasable.every((row) => state.selected.has(row.studentId));
      if (allTicked) dispatch({ type: "CLEAR_SELECTED" });
      else {
        dispatch({
          type: "SELECT_ALL_RELEASABLE",
          studentIds: releasable.map((row) => row.studentId),
        });
      }
    },
    clearSelected: () => dispatch({ type: "CLEAR_SELECTED" }),
    markReleased: (count: number) => dispatch({ type: "RELEASED", count }),
    markRowReleased: (studentId: string) =>
      dispatch({ type: "ROW_RELEASED", studentId }),
  };
}
