"use client";

import { createContext, type ReactNode, useContext, useReducer } from "react";
import { matchesSearch } from "src/lib/search-text";
import type { SubmissionRow } from "src/lib/test-submissions-read";

export type SubmissionsChip = "all" | SubmissionRow["status"];

interface SubmissionsListState {
  query: string;
  chip: SubmissionsChip;
}

type SubmissionsListAction =
  | { type: "SET_QUERY"; query: string }
  | { type: "SET_CHIP"; chip: SubmissionsChip };

/** Applies the search box and chip choices; each changes only its own field. */
function submissionsListReducer(
  state: SubmissionsListState,
  action: SubmissionsListAction,
): SubmissionsListState {
  switch (action.type) {
    case "SET_QUERY":
      return { ...state, query: action.query };
    case "SET_CHIP":
      return { ...state, chip: action.chip };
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
 * Holds the test's submission rows with the teacher's search text and chip.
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

/** The teacher may type the "@" the row shows, which the stored username lacks; name and username are checked one at a time so a query cannot span both. */
function matchesQuery(row: SubmissionRow, query: string): boolean {
  const needle = query.trim().replace(/^@/, "");
  return matchesSearch(row.name, needle) || matchesSearch(row.username, needle);
}

/** The rows the search and chip leave, each status's whole-list count, and the current choices. */
export function useSubmissionsList() {
  const { state, rows } = useSubmissionsListContext();
  const counts: Record<SubmissionsChip, number> = {
    all: rows.length,
    waiting: 0,
    graded: 0,
    writing: 0,
    notStarted: 0,
    submitted: 0,
  };
  for (const row of rows) counts[row.status] += 1;
  return {
    query: state.query,
    chip: state.chip,
    total: rows.length,
    counts,
    visible: rows.filter(
      (row) =>
        (state.chip === "all" || row.status === state.chip) &&
        matchesQuery(row, state.query),
    ),
  };
}

/** What the search box and chips do. */
export function useSubmissionsListActions() {
  const { dispatch } = useSubmissionsListContext();
  return {
    setQuery: (query: string) => dispatch({ type: "SET_QUERY", query }),
    setChip: (chip: SubmissionsChip) => dispatch({ type: "SET_CHIP", chip }),
  };
}
