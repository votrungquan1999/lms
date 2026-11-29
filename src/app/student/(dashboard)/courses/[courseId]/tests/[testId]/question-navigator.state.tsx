"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useReducer,
  useState,
} from "react";
import { questionAnchorId } from "./question-anchor";

interface FoldState {
  open: boolean;
}

type FoldAction = { type: "TOGGLE" } | { type: "CLOSE" };

interface FoldContextValue {
  state: FoldState;
  dispatch: React.Dispatch<FoldAction>;
}

/**
 * Opens and closes the phone-size fold of the navigator's question boxes.
 * `createReducerContext` is not in this project, so this is the
 * Context + `useReducer` fallback other state files here use.
 * @param state - Whether the boxes are shown.
 * @param action - Flip the fold, or close it.
 * @returns The next fold state.
 */
function foldReducer(state: FoldState, action: FoldAction): FoldState {
  switch (action.type) {
    case "TOGGLE":
      return { open: !state.open };
    case "CLOSE":
      return { open: false };
  }
}

const FoldContext = createContext<FoldContextValue | null>(null);

/**
 * Holds the fold state for one navigator bar; starts folded.
 * @param children - The bar.
 */
export function NavigatorFoldProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(foldReducer, { open: false });
  return (
    <FoldContext.Provider value={{ state, dispatch }}>
      {children}
    </FoldContext.Provider>
  );
}

/**
 * The fold's state and actions, for the toggle button and the box panel.
 * @returns Whether the boxes are shown, plus toggle and close actions.
 */
export function useNavigatorFold() {
  const context = useContext(FoldContext);
  if (!context) {
    throw new Error(
      "useNavigatorFold must be used within NavigatorFoldProvider",
    );
  }
  const { state, dispatch } = context;
  return {
    isOpen: state.open,
    toggle: () => dispatch({ type: "TOGGLE" }),
    close: () => dispatch({ type: "CLOSE" }),
  };
}

// A card counts as on screen once this much of it is below the pinned bar.
const VISIBLE_BELOW_BAR_PX = 64;

/**
 * Tracks which question is on screen: the lowest-numbered card with at least
 * 64px below the bar, or the last one in view once the page is scrolled to the
 * bottom. The first question is current until the observer reports, and the
 * previous one stays current while no card qualifies, so exactly one is current.
 * @param orders - The question numbers, in display order.
 * @param topOffsetPx - How far down the pinned bar reaches.
 * @returns The current question's number.
 */
export function useCurrentQuestion(
  orders: number[],
  topOffsetPx: number,
): number | undefined {
  const [current, setCurrent] = useState<number | undefined>(orders[0]);
  // Keyed on the joined orders: a new array of the same questions keeps the observer.
  const ordersKey = orders.join(",");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const inView = new Set<number>();
    const elements = ordersKey
      .split(",")
      .filter(Boolean)
      .map((order) => ({
        order: Number(order),
        element: document.getElementById(questionAnchorId(Number(order))),
      }));

    const evaluate = () => {
      if (inView.size === 0) return;
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;
      const sorted = [...inView].sort((a, b) => a - b);
      setCurrent(atBottom ? sorted[sorted.length - 1] : sorted[0]);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const order = Number(entry.target.id.replace(/^question-/, ""));
          if (entry.isIntersecting) inView.add(order);
          else inView.delete(order);
        }
        evaluate();
      },
      { rootMargin: `-${topOffsetPx + VISIBLE_BELOW_BAR_PX}px 0px 0px 0px` },
    );
    for (const { element } of elements) {
      if (element) observer.observe(element);
    }
    window.addEventListener("scroll", evaluate, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", evaluate);
    };
  }, [ordersKey, topOffsetPx]);

  return current;
}
