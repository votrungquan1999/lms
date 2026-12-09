"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

interface ApprovedNoticeValue {
  /** Whose request was approved last, or null before any. */
  approvedName: string | null;
  approve: (name: string) => void;
}

const ApprovedNoticeContext = createContext<ApprovedNoticeValue | null>(null);

/**
 * Keeps the name of the last approved student beside the list the request
 * leaves, so the confirmation outlives the row that held the button.
 * @param children - The requests and the page part that shows the notice.
 */
export function ApprovedNoticeProvider({ children }: { children: ReactNode }) {
  const [approvedName, setApprovedName] = useState<string | null>(null);
  const approve = useCallback((name: string) => setApprovedName(name), []);
  const value = useMemo(
    () => ({ approvedName, approve }),
    [approvedName, approve],
  );
  return (
    <ApprovedNoticeContext.Provider value={value}>
      {children}
    </ApprovedNoticeContext.Provider>
  );
}

/**
 * Tells the page a request was approved; does nothing where no notice is shown.
 * @returns A function taking the approved student's name.
 */
export function useOnApproved(): (name: string) => void {
  return useContext(ApprovedNoticeContext)?.approve ?? noop;
}

function noop() {}

/** The line saying the last approved student is in the course; nothing before an approval. */
export function ApprovedNotice() {
  const name = useContext(ApprovedNoticeContext)?.approvedName;
  if (!name) return null;
  return (
    <output className="block text-sm">{name} is in the course now.</output>
  );
}
