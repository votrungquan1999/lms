"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useOptimistic,
} from "react";

interface AiGradingRequestValue {
  /** A Grade with AI or Regenerate all request is on its way to the server. */
  inFlight: boolean;
  /** Marks a request in flight; call it inside the transition that sends the request. */
  markInFlight: () => void;
}

const AiGradingRequestContext = createContext<AiGradingRequestValue>({
  inFlight: false,
  markInFlight: () => {},
});

/**
 * Shares, across the grade panel, whether an AI grading request is still on
 * its way, so the panel can show it is grading before the page knows the job.
 * The mark is optimistic: React drops it when the request's transition ends,
 * after the refreshed page (with its pending job, if any) has rendered.
 */
export function AiGradingRequestProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [inFlight, setInFlight] = useOptimistic(false);
  return (
    <AiGradingRequestContext.Provider
      value={{ inFlight, markInFlight: () => setInFlight(true) }}
    >
      {children}
    </AiGradingRequestContext.Provider>
  );
}

/** Whether an AI grading request from the grade panel is still on its way. */
export function useAiGradingRequestInFlight(): boolean {
  return useContext(AiGradingRequestContext).inFlight;
}

/**
 * Returns the function that marks an AI grading request in flight. Call it
 * inside the transition that sends the request; the mark ends with it.
 */
export function useMarkAiGradingRequest(): () => void {
  return useContext(AiGradingRequestContext).markInFlight;
}
