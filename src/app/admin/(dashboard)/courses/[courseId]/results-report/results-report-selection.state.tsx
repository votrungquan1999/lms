"use client";

import { createContext, useContext, useReducer } from "react";
import { matchesSearch } from "src/lib/search-text";
import type { Test } from "src/lib/test-service";

/** The student fields the export picker needs; nothing else reaches the browser. */
export interface ExportStudent {
  id: string;
  storedName: string;
  username: string;
}

/**
 * Selection state for the results-report export view: which single student and
 * which set of tests the admin has picked, plus the source lists.
 */
interface SelectionContextValue {
  courseId: string;
  students: ExportStudent[];
  /** The students the search leaves. */
  visibleStudents: ExportStudent[];
  studentQuery: string;
  tests: Test[];
  selectedStudentId: string | null;
  selectedTestIds: string[];
  setStudentQuery: (query: string) => void;
  selectStudent: (studentId: string) => void;
  toggleTest: (testId: string) => void;
}

interface SelectionState {
  studentQuery: string;
  selectedStudentId: string | null;
  selectedTestIds: string[];
}

type SelectionAction =
  | { type: "SET_STUDENT_QUERY"; query: string }
  | { type: "SELECT_STUDENT"; studentId: string }
  | { type: "TOGGLE_TEST"; testId: string };

/**
 * Reduces selection actions: applies the search text, picks the single student, toggles a test in/out
 * of the selected set (preserving the tests' source order).
 */
function selectionReducer(
  state: SelectionState,
  action: SelectionAction,
): SelectionState {
  switch (action.type) {
    case "SET_STUDENT_QUERY":
      return { ...state, studentQuery: action.query };
    case "SELECT_STUDENT":
      return { ...state, selectedStudentId: action.studentId };
    case "TOGGLE_TEST": {
      const isSelected = state.selectedTestIds.includes(action.testId);
      return {
        ...state,
        selectedTestIds: isSelected
          ? state.selectedTestIds.filter((id) => id !== action.testId)
          : [...state.selectedTestIds, action.testId],
      };
    }
    default:
      return state;
  }
}

const SelectionContext = createContext<SelectionContextValue | null>(null);

/**
 * Provides results-report selection state to the export view.
 */
export function ResultsReportSelectionProvider({
  courseId,
  students,
  tests,
  children,
}: {
  courseId: string;
  students: ExportStudent[];
  tests: Test[];
  children: React.ReactNode;
}): React.ReactNode {
  const [state, dispatch] = useReducer(selectionReducer, {
    studentQuery: "",
    selectedStudentId: null,
    selectedTestIds: [],
  });

  const value: SelectionContextValue = {
    courseId,
    students,
    visibleStudents: students.filter(
      (student) =>
        matchesSearch(student.storedName, state.studentQuery) ||
        matchesSearch(`@${student.username}`, state.studentQuery),
    ),
    studentQuery: state.studentQuery,
    tests,
    selectedStudentId: state.selectedStudentId,
    selectedTestIds: state.selectedTestIds,
    setStudentQuery: (query) => dispatch({ type: "SET_STUDENT_QUERY", query }),
    selectStudent: (studentId) =>
      dispatch({ type: "SELECT_STUDENT", studentId }),
    toggleTest: (testId) => dispatch({ type: "TOGGLE_TEST", testId }),
  };

  return (
    <SelectionContext.Provider value={value}>
      {children}
    </SelectionContext.Provider>
  );
}

/**
 * Reads the results-report selection state. Throws outside the provider.
 */
export function useResultsReportSelection(): SelectionContextValue {
  const value = useContext(SelectionContext);
  if (!value) {
    throw new Error(
      "useResultsReportSelection must be used within ResultsReportSelectionProvider",
    );
  }
  return value;
}
