import { formatVietnamDayMonth } from "src/lib/format-date";

interface RedoNoticeProps {
  /** When the newest open redo request was made. */
  requestedAt: Date;
  /** Whether the student handed the test in before the redo was requested. */
  handedIn: boolean;
  /** The timed start page says the time limit applies (only to a student who handed in before); the test page says what to do with the answers. */
  onStartPage: boolean;
}

/** Tells a student their teacher asked for a redo, and what to do next. */
export function RedoNotice({
  requestedAt,
  handedIn,
  onStartPage,
}: RedoNoticeProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: <output> holds phrasing content only; the notice has a heading and paragraph
    <div
      role="status"
      aria-labelledby="redo-notice-heading"
      className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"
    >
      <h2 id="redo-notice-heading" className="text-base font-semibold">
        Your teacher asked you to redo this test
      </h2>
      <p>
        Requested on {formatVietnamDayMonth(requestedAt)}.{" "}
        {onStartPage
          ? handedIn && "You get the full time limit again."
          : handedIn
            ? "Change any answer, then hand the test in again."
            : "Finish your answers, then hand the test in."}
      </p>
    </div>
  );
}
