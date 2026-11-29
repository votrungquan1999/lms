import { formatVietnamDayMonth } from "src/lib/format-date";

interface RedoNoticeProps {
  /** When the newest open redo request was made. */
  requestedAt: Date;
  /** Whether the student handed the test in before the redo was requested. */
  handedIn: boolean;
  /** The timed start page says how to begin; the test page says how to answer. */
  onStartPage: boolean;
  /** How many live questions have a saved answer; their cards show Edit Answer, blank ones show Submit Answer. */
  answeredCount: number;
  questionCount: number;
}

/** Tells a student their teacher asked for a redo, and what to press. */
export function RedoNotice({
  requestedAt,
  handedIn,
  onStartPage,
  answeredCount,
  questionCount,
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
        {onStartPage ? (
          <>
            Press <strong>Start test</strong> to begin
            {handedIn ? " again" : ""} with the full time limit.
          </>
        ) : handedIn ? (
          <>
            Your answers from last time are kept. To change one, press{" "}
            <strong>Edit Answer</strong>, then <strong>Submit Answer</strong>.
            When you are done, press <strong>Submit Test for Grading</strong>{" "}
            again. Your teacher grades the new answers.
          </>
        ) : (
          <>
            {answeredCount < questionCount && (
              <>
                To answer a question, press <strong>Submit Answer</strong>.{" "}
              </>
            )}
            {answeredCount > 0 && (
              <>
                To change an answer you saved, press{" "}
                <strong>Edit Answer</strong>, then{" "}
                <strong>Submit Answer</strong>.{" "}
              </>
            )}
            When you are done, press <strong>Submit Test for Grading</strong>.
            Your teacher grades your answers.
          </>
        )}
      </p>
    </div>
  );
}
