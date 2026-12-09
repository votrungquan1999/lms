"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { ScreenSize, useScreenSize } from "src/hooks/use-screen-size";
import { firstUnansweredOrder } from "./first-unanswered";
import { questionAnchorId } from "./question-anchor";

type SheetFollowUp = { type: "jump"; order: number } | { type: "submit" };

interface SheetState {
  open: boolean;
  /** What to do once the sheet has finished closing (focus has moved on). */
  followUp: SheetFollowUp | null;
}

type SheetAction =
  | { type: "OPEN" }
  | { type: "SET_OPEN"; open: boolean }
  | { type: "CLOSE_THEN"; followUp: SheetFollowUp }
  | { type: "FOLLOW_UP_DONE" };

interface SheetContextValue {
  state: SheetState;
  dispatch: React.Dispatch<SheetAction>;
}

/**
 * Opens and closes the phone-size Questions sheet. A pick or the submit
 * button closes the sheet first and records what to do next, so the next
 * layer (a jump, the submit check) starts only once the sheet is gone.
 * @param state - Whether the sheet is open and what follows its closing.
 * @param action - Open or close the sheet, close it with a follow-up, or clear the follow-up.
 * @returns The next sheet state.
 */
function sheetReducer(state: SheetState, action: SheetAction): SheetState {
  switch (action.type) {
    case "OPEN":
      return { open: true, followUp: null };
    case "SET_OPEN":
      return { ...state, open: action.open };
    case "CLOSE_THEN":
      return { open: false, followUp: action.followUp };
    case "FOLLOW_UP_DONE":
      return { ...state, followUp: null };
  }
}

const SheetContext = createContext<SheetContextValue | null>(null);

/**
 * Holds the Questions sheet state for one navigator bar; starts closed.
 * @param children - The bar.
 */
export function NavigatorSheetProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(sheetReducer, {
    open: false,
    followUp: null,
  });
  return (
    <SheetContext.Provider value={{ state, dispatch }}>
      {children}
    </SheetContext.Provider>
  );
}

/**
 * The sheet's state and actions, for the trigger, the sheet and its boxes.
 * Closes the sheet when the screen grows past the phone width.
 * @returns Whether the sheet is open, plus the open, pick and submit actions.
 */
export function useNavigatorSheet() {
  const context = useContext(SheetContext);
  if (!context) {
    throw new Error(
      "useNavigatorSheet must be used within NavigatorSheetProvider",
    );
  }
  const { state, dispatch } = context;
  const { open } = state;
  const isPhone = useScreenSize() === ScreenSize.Phone;
  useEffect(() => {
    if (open && !isPhone) dispatch({ type: "SET_OPEN", open: false });
  }, [open, isPhone, dispatch]);
  return {
    isOpen: open,
    followUp: state.followUp,
    setOpen: (next: boolean) =>
      dispatch(next ? { type: "OPEN" } : { type: "SET_OPEN", open: false }),
    pick: (order: number) =>
      dispatch({ type: "CLOSE_THEN", followUp: { type: "jump", order } }),
    submit: () =>
      dispatch({ type: "CLOSE_THEN", followUp: { type: "submit" } }),
    followUpDone: () => dispatch({ type: "FOLLOW_UP_DONE" }),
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
 * @param firstWhenUnscrollable - On a page too short to scroll, keep the first
 * question current instead of the last one in view (the result and waiting bars).
 * @returns The current question's number.
 */
export function useCurrentQuestion(
  orders: number[],
  topOffsetPx: number,
  firstWhenUnscrollable = false,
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
      const scrollHeight = document.documentElement.scrollHeight;
      const canScroll = scrollHeight > window.innerHeight + 2;
      const atBottom =
        (canScroll || !firstWhenUnscrollable) &&
        window.innerHeight + window.scrollY >= scrollHeight - 2;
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
  }, [ordersKey, topOffsetPx, firstWhenUnscrollable]);

  return current;
}

// Give up if the card never shows up (a deleted question).
const RESUME_GIVE_UP_MS = 2000;

/**
 * Once on load, scrolls to the question a returning student has left to
 * answer and focuses its card. Never runs again, so it cannot jump while the
 * student types.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 */
export function useResumeAtFirstUnanswered(
  questions: { id: string; order: number }[],
  answeredIds: string[],
) {
  // Props at first render only; later saves must not move the page.
  const initial = useRef({ questions, answeredIds });
  useEffect(() => {
    const order = firstUnansweredOrder(
      initial.current.questions,
      initial.current.answeredIds,
    );
    if (order === null) return;
    const startedAt = Date.now();
    let frame = 0;
    const look = () => {
      const card = document.getElementById(questionAnchorId(order));
      if (card) {
        card.scrollIntoView({ block: "start" });
        card.focus({ preventScroll: true });
        return;
      }
      if (Date.now() - startedAt < RESUME_GIVE_UP_MS) {
        frame = requestAnimationFrame(look);
      }
    };
    // After the bar has published its height, so the card clears it.
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, []);
}
