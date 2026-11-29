"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";

const NO_FLAGS: ReadonlySet<string> = new Set();

/** Flags set by the student on this page, shared by the bar and every card. */
interface FlagStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ReadonlySet<string>;
  toggle: (questionId: string) => void;
}

/**
 * Builds the page's flag store: an immutable set that is replaced on every
 * change, so `useSyncExternalStore` re-renders only when a flag flips.
 * @returns The store's subscribe, read and toggle functions.
 */
function createFlagStore(): FlagStore {
  let flagged: ReadonlySet<string> = NO_FLAGS;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => flagged,
    toggle(questionId) {
      const next = new Set(flagged);
      if (!next.delete(questionId)) next.add(questionId);
      flagged = next;
      for (const listener of listeners) listener();
    },
  };
}

interface TestTakingContextValue {
  flagStore: FlagStore;
  /** Ids of the questions the test has now; flags on any other id are ignored. */
  liveQuestionIds: ReadonlySet<string>;
}

const TestTakingContext = createContext<TestTakingContextValue | null>(null);

/**
 * Holds what the student marks while taking the test, for the bar and the
 * cards below it.
 * @param questionIds - Ids of the test's questions as the page rendered them.
 * @param children - The bar and the questions section.
 */
export function TestTakingProvider({
  questionIds,
  children,
}: {
  questionIds: string[];
  children: ReactNode;
}) {
  const [flagStore] = useState(createFlagStore);
  const liveQuestionIds = new Set(questionIds);
  return (
    <TestTakingContext.Provider value={{ flagStore, liveQuestionIds }}>
      {children}
    </TestTakingContext.Provider>
  );
}

/**
 * Which questions the student flagged and how to flip one. Outside the
 * provider nothing is flagged and flipping does nothing, so a card rendered on
 * its own still works.
 * @returns `isFlagged`, `toggle` and the flagged ids that are still questions of the test.
 */
export function useFlags() {
  const context = useContext(TestTakingContext);
  const flagged = useSyncExternalStore(
    context?.flagStore.subscribe ?? noopSubscribe,
    context?.flagStore.getSnapshot ?? getNoFlags,
    getNoFlags,
  );
  const live = context?.liveQuestionIds;
  return {
    flaggedIds: [...flagged].filter((id) => live?.has(id)),
    isFlagged: (questionId: string) =>
      flagged.has(questionId) && !!live?.has(questionId),
    toggle: (questionId: string) => context?.flagStore.toggle(questionId),
  };
}

function noopSubscribe() {
  return () => {};
}

function getNoFlags() {
  return NO_FLAGS;
}
