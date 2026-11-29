"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { z } from "zod";

const NO_FLAGS: ReadonlySet<string> = new Set();

const storedFlagsSchema = z.array(z.string());

/**
 * The browser's storage, or null where it cannot be reached (private mode
 * throws on access).
 * @returns The storage, or null.
 */
function getStorage(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads the question ids saved under a key; anything unreadable counts as none.
 * @param key - The storage key.
 * @returns The saved ids.
 */
function readSaved(key: string): string[] {
  try {
    const raw = getStorage()?.getItem(key);
    if (!raw) return [];
    const parsed = storedFlagsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/**
 * Saves the flagged ids under a key, or removes the key when none are left.
 * A storage that refuses is skipped: the flags still work for this visit.
 * @param key - The storage key.
 * @param ids - The flagged question ids.
 */
function writeSaved(key: string, ids: string[]) {
  try {
    const storage = getStorage();
    if (ids.length === 0) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(ids));
  } catch {}
}

/** Flags set by the student on this page, shared by the bar and every card. */
interface FlagStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ReadonlySet<string>;
  /** Merges the ids saved in this browser into the flags. */
  load: () => void;
  /** Drops every flag, here and in this browser. */
  clear: () => void;
  /** Flips one flag and saves the flags that are still questions of the test. */
  toggle: (questionId: string, liveIds: ReadonlySet<string>) => void;
}

/**
 * Builds the page's flag store: an immutable set that is replaced on every
 * change, so `useSyncExternalStore` re-renders only when a flag flips.
 * @param storageKey - Where this browser keeps the student's flags for the test.
 * @returns The store's subscribe, read, load, clear and toggle functions.
 */
function createFlagStore(storageKey: string): FlagStore {
  let flagged: ReadonlySet<string> = NO_FLAGS;
  const listeners = new Set<() => void>();
  const publish = (next: ReadonlySet<string>) => {
    flagged = next;
    for (const listener of listeners) listener();
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => flagged,
    load() {
      publish(new Set([...flagged, ...readSaved(storageKey)]));
    },
    clear() {
      publish(NO_FLAGS);
      writeSaved(storageKey, []);
    },
    toggle(questionId, liveIds) {
      const next = new Set(flagged);
      if (!next.delete(questionId)) next.add(questionId);
      publish(next);
      writeSaved(
        storageKey,
        [...next].filter((id) => liveIds.has(id)),
      );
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
 * cards below it. Flags are saved in this browser under the student and the
 * test, and read back once the page has hydrated.
 * @param studentId - The signed-in student, so a shared computer keeps each student's flags apart.
 * @param testId - The test being taken.
 * @param questionIds - Ids of the test's questions as the page rendered them.
 * @param children - The bar and the questions section.
 */
export function TestTakingProvider({
  studentId,
  testId,
  questionIds,
  children,
}: {
  studentId: string;
  testId: string;
  questionIds: string[];
  children: ReactNode;
}) {
  const [flagStore] = useState(() =>
    createFlagStore(`lms.flags.${studentId}.${testId}`),
  );
  useEffect(() => flagStore.load(), [flagStore]);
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
    toggle: (questionId: string) =>
      context?.flagStore.toggle(questionId, live ?? NO_FLAGS),
  };
}

function noopSubscribe() {
  return () => {};
}

function getNoFlags() {
  return NO_FLAGS;
}

/**
 * Renders nothing; once mounted, drops the student's flags. The page mounts it
 * when the test is handed in with no redo open, so flags never outlive a hand-in
 * (by the student, the timer or the server).
 */
export function ClearFlagsOnMount() {
  const context = useContext(TestTakingContext);
  const flagStore = context?.flagStore;
  useEffect(() => flagStore?.clear(), [flagStore]);
  return null;
}
