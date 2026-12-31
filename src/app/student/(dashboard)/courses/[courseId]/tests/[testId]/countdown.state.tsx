"use client";

import { useEffect, useState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { useNow } from "src/hooks/use-now";
import { EXPECTED_SCHOOL_FIELD } from "src/lib/expected-school";
import {
  catchFailedRequest,
  type FailedRequestReply,
} from "src/lib/failed-request";
import { type SubmitTestState, submitTestAction } from "./actions";

// Opening the page after the deadline hands in the saved answers, so a reload finishes the job.
const submitAtDeadline = catchFailedRequest(
  submitTestAction,
  "Time is up. Your saved answers are kept, but the server could not be reached.",
  "reload this page",
);

interface TestCountdownProps {
  deadlineMs: number;
  testId: string;
  courseId: string;
  schoolId: string;
  timeLimitMinutes: number;
}

/**
 * Formats a non-negative whole-second duration as `mm:ss`, rolling over to
 * `h:mm:ss` once the duration reaches an hour (a 90-minute test would
 * otherwise start at the unreadable "90:00").
 * @param totalSeconds - Remaining seconds (already floored at >= 0).
 * @returns The duration string, e.g. 600 -> "10:00", 5400 -> "1:30:00".
 */
export function formatRemaining(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mmSs = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return hours > 0 ? `${hours}:${mmSs}` : mmSs;
}

/**
 * Spells a count of seconds for a screen reader, e.g. 1880 -> "31 minutes 20 seconds",
 * 5400 -> "1 hour 30 minutes".
 * @param totalSeconds - Remaining seconds (already floored at >= 0).
 * @returns The spoken duration, leaving out parts that are zero.
 */
function speakRemaining(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts = [
    hours > 0 ? `${hours} ${hours === 1 ? "hour" : "hours"}` : "",
    minutes > 0 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "",
    seconds > 0 || totalSeconds === 0
      ? `${seconds} ${seconds === 1 ? "second" : "seconds"}`
      : "",
  ];
  return parts.filter(Boolean).join(" ");
}

/**
 * Live countdown to a server-computed true deadline (epoch ms). The visible
 * time re-renders each animation frame via `useNow()` (floored at 00:00).
 *
 * Auto-submit is driven by a single one-shot `setTimeout` scheduled to the true
 * deadline — an external-resource subscription (NOT a per-frame render-time
 * check), so it fires `submitTestAction` exactly once. The manual-vs-auto race
 * is de-duped server-side (a submit after the hand-in is a no-op success).
 * @param deadlineMs - The true deadline as epoch milliseconds.
 * @param testId - The test to auto-submit.
 * @param courseId - The course the test belongs to.
 * @param schoolId - The active school when the test page rendered.
 * @param timeLimitMinutes - The test's full time limit, spoken in the label.
 */
export function TestCountdown({
  deadlineMs,
  testId,
  courseId,
  schoolId,
  timeLimitMinutes,
}: TestCountdownProps) {
  const now = useNow();
  const remainingSeconds = Math.max(0, Math.ceil((deadlineMs - now) / 1000));
  const [handInReply, setHandInReply] = useState<
    SubmitTestState | FailedRequestReply | null
  >(null);

  useEffect(() => {
    const fire = () => {
      const formData = new FormData();
      formData.set("testId", testId);
      formData.set("courseId", courseId);
      formData.set(EXPECTED_SCHOOL_FIELD, schoolId);
      // Only a lost login or connection needs the student; other refusals are picked up on reload.
      submitAtDeadline(null, formData).then(setHandInReply);
    };
    const timer = setTimeout(fire, Math.max(0, deadlineMs - Date.now()));
    return () => clearTimeout(timer);
  }, [deadlineMs, testId, courseId, schoolId]);

  const requestFailed = handInReply && "requestFailed" in handInReply;

  return (
    <>
      <span
        role="timer"
        aria-label={`Time left ${speakRemaining(remainingSeconds)}, of ${speakRemaining(timeLimitMinutes * 60)}`}
        className="whitespace-nowrap font-medium"
      >
        <span className="font-mono tabular-nums">
          {formatRemaining(remainingSeconds)}
        </span>
        <span className="hidden md:inline"> left</span>
      </span>
      {(handInReply?.signedOut || requestFailed) && (
        // Pinned to the bottom of the screen so it never covers the question bar, scrolled or not.
        <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-lg bg-background shadow-lg">
          {handInReply.signedOut ? (
            <SignedOutMessage
              message={handInReply.message}
              signInHref="/student/login"
            />
          ) : (
            <div
              className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
            >
              {handInReply.message}
            </div>
          )}
        </div>
      )}
    </>
  );
}
