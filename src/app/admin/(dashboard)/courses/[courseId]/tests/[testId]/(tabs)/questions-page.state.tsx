"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { QuestionListView } from "src/components/student-view-toggle";
import { questionAnchorId } from "src/lib/question-anchor";

interface QuestionsPageValue {
  view: QuestionListView;
  setView: (view: QuestionListView) => void;
  isCreateOpen: boolean;
  setCreateOpen: (open: boolean) => void;
  /** Shows the teacher list and scrolls to this question once its card is on the page. */
  revealQuestion: (order: number) => void;
}

const QuestionsPageContext = createContext<QuestionsPageValue | null>(null);

/** Stops waiting for a new card after this long, e.g. when the refresh failed. */
const SCROLL_GIVE_UP_MS = 10_000;

/**
 * State shared by everything on the Questions tab: which view shows, whether
 * the New question dialog is open, and a question waiting to be scrolled to.
 * It sits above the empty-versus-list branch so the first saved question does
 * not remount the dialog host mid-save.
 */
export function QuestionsPageProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<QuestionListView>("teacher");
  const [isCreateOpen, setCreateOpen] = useState(false);
  const [pendingScrollOrder, setPendingScrollOrder] = useState<number | null>(
    null,
  );

  const revealQuestion = useCallback((order: number) => {
    setView("teacher");
    setPendingScrollOrder(order);
  }, []);

  // The refreshed list arrives after the save, so wait for the card to exist
  useEffect(() => {
    if (pendingScrollOrder === null) return;
    const startedAt = Date.now();
    let frame = 0;
    const look = () => {
      const card = document.getElementById(
        questionAnchorId(pendingScrollOrder),
      );
      // A hidden card (Student view still showing) has no layout boxes
      if (card && card.getClientRects().length > 0) {
        card.scrollIntoView({ block: "start" });
        setPendingScrollOrder(null);
        return;
      }
      if (Date.now() - startedAt > SCROLL_GIVE_UP_MS) {
        setPendingScrollOrder(null);
        return;
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [pendingScrollOrder]);

  const value = useMemo(
    () => ({ view, setView, isCreateOpen, setCreateOpen, revealQuestion }),
    [view, isCreateOpen, revealQuestion],
  );

  return (
    <QuestionsPageContext.Provider value={value}>
      {children}
    </QuestionsPageContext.Provider>
  );
}

/** Reads the Questions tab state; throws outside `QuestionsPageProvider`. */
export function useQuestionsPage(): QuestionsPageValue {
  const value = useContext(QuestionsPageContext);
  if (!value) throw new Error("Missing QuestionsPageProvider");
  return value;
}
