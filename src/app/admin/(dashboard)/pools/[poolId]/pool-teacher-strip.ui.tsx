import type { PoolQuestion } from "src/lib/pool-question-service";
import {
  ANSWER_REVEAL_MODE_HEADING,
  ANSWER_REVEAL_MODE_LABELS,
  MC_GRADING_STRATEGY_LABELS,
} from "src/lib/question-labels";
import { isBlank } from "src/lib/question-readiness";

const STRIP_HEADING = "Answer key · only teachers see this";
const KEY_PREFIX = "Correct:";
const BLANK_VALUE = "None yet";
// A pool question has no test yet, so an unset reveal mode defers to the test it is composed into.
const REVEAL_MODE_INHERIT = "Use the test's setting";

/** The text of a teacher-written field, or the "None yet" placeholder when it is blank. */
function fieldValue(text: string | undefined) {
  return isBlank(text) ? (
    <span className="text-muted-foreground">{BLANK_VALUE}</span>
  ) : (
    text
  );
}

/**
 * The teacher-only strip under a pool question: its answer key and settings,
 * which the student's card never shows. A choice question with no option
 * marked correct shows no key line.
 * @param question - The pool question, with picture references already resolved for display.
 */
export function PoolTeacherStrip({ question }: { question: PoolQuestion }) {
  const correct =
    question.type === "free_text"
      ? []
      : question.options.filter((option) => option.isCorrect);

  return (
    <aside
      aria-label={STRIP_HEADING}
      className="space-y-2 border-t pt-3 text-sm"
    >
      <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {STRIP_HEADING}
      </span>
      {question.type === "free_text" ? (
        <>
          <p className="wrap-anywhere">
            <span className="font-medium">Model answer:</span>{" "}
            {fieldValue(question.referenceAnswer)}
          </p>
          <p className="wrap-anywhere">
            <span className="font-medium">Explanation:</span>{" "}
            {fieldValue(question.explanation)}
          </p>
          <p>
            <span className="font-medium">{ANSWER_REVEAL_MODE_HEADING}:</span>{" "}
            {question.answerRevealMode === undefined
              ? REVEAL_MODE_INHERIT
              : ANSWER_REVEAL_MODE_LABELS[question.answerRevealMode]}
          </p>
        </>
      ) : (
        <>
          {correct.length > 0 && (
            <p className="font-mono text-success wrap-anywhere">
              {KEY_PREFIX} {correct.map((option) => option.text).join(", ")}
            </p>
          )}
          {question.type === "multi_select" && (
            <p>
              <span className="font-medium">Grading:</span>{" "}
              {MC_GRADING_STRATEGY_LABELS[question.mcGradingStrategy]}
            </p>
          )}
          <p className="wrap-anywhere">
            <span className="font-medium">Explanation:</span>{" "}
            {fieldValue(question.explanation)}
          </p>
        </>
      )}
    </aside>
  );
}
