"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useId,
  useReducer,
} from "react";

/** The release that finished last, kept after its row leaves the list. */
export interface LastRelease {
  testId: string;
  courseId: string;
  testTitle: string;
  /** How many students can see their grade after it. */
  count: number;
}

interface GradedGroupState {
  open: boolean;
  lastRelease: LastRelease | null;
}

type GradedGroupAction =
  | { type: "TOGGLE" }
  | { type: "RELEASED"; release: LastRelease };

interface GradedGroupContextValue {
  state: GradedGroupState;
  dispatch: React.Dispatch<GradedGroupAction>;
  panelId: string;
}

/**
 * Opens and closes the "Graded, not released" group and remembers its last release.
 * @param state - Whether the rows are shown, and the last release.
 * @param action - Flip the group, or record a release.
 * @returns The next state.
 */
function gradedGroupReducer(
  state: GradedGroupState,
  action: GradedGroupAction,
): GradedGroupState {
  switch (action.type) {
    case "TOGGLE":
      return { ...state, open: !state.open };
    case "RELEASED":
      return { ...state, lastRelease: action.release };
  }
}

const GradedGroupContext = createContext<GradedGroupContextValue | null>(null);

/**
 * Holds the open state of one group and the last release made from it. It starts
 * open only when the page says there is something to release, and is not stored,
 * so the group stays open and the release notice stays only while the page
 * refreshes after a release.
 * @param initiallyOpen - Whether the rows are shown on first render.
 * @param children - The toggle and the panel.
 */
export function GradedGroupProvider({
  initiallyOpen = false,
  children,
}: {
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const [state, dispatch] = useReducer(gradedGroupReducer, {
    open: initiallyOpen,
    lastRelease: null,
  });
  const panelId = useId();
  return (
    <GradedGroupContext.Provider value={{ state, dispatch, panelId }}>
      {children}
    </GradedGroupContext.Provider>
  );
}

/**
 * The group's state and actions, for its toggle and its panel.
 * @returns Whether the rows are shown, the panel's id, a toggle action, the last release and a way to record one.
 */
export function useGradedGroup() {
  const context = useContext(GradedGroupContext);
  if (!context) {
    throw new Error("useGradedGroup must be used within GradedGroupProvider");
  }
  const { state, dispatch, panelId } = context;
  return {
    isOpen: state.open,
    panelId,
    toggle: () => dispatch({ type: "TOGGLE" }),
    lastRelease: state.lastRelease,
    recordRelease: (release: LastRelease) =>
      dispatch({ type: "RELEASED", release }),
  };
}
