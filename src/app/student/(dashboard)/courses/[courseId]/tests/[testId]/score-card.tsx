import { FormulaText } from "src/components/formula-text";
import { questionTypeWord } from "src/lib/question-type-words";
import { cn } from "src/lib/utils";
import type { ResultSummary, TypeSummary } from "./question-results";

interface ScoreCardProps {
  summary: ResultSummary;
  /** The teacher's comment on the whole test, if they wrote one. */
  feedback: string | null;
  /** Whether the teacher still holds the correct answers back. */
  correctAnswersHeld: boolean;
  className?: string;
}

/**
 * Score card under the result bar of a graded result: how each question type
 * went, a note on held-back correct answers and the teacher's comment.
 * @param summary - Result and per-type counts of the graded questions.
 * @param feedback - The teacher's comment on the whole test.
 * @param correctAnswersHeld - Whether the correct answers are held back.
 * @param className - Extra classes for the card's root.
 */
export function ScoreCard({
  summary,
  feedback,
  correctAnswersHeld,
  className,
}: ScoreCardProps) {
  return (
    <section
      aria-label="Your score"
      className={cn("rounded-lg border bg-card p-4", className)}
    >
      <p className="text-sm wrap-anywhere text-muted-foreground">
        {summary.byType.map(typeLine).join(" · ")}
      </p>
      {/* Only a result with a missed mark has a correct answer to wait for. */}
      {correctAnswersHeld && summary.partial + summary.wrong > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          Your teacher hasn&apos;t shared the correct answers yet.
        </p>
      )}
      {feedback && (
        <div className="mt-3 border-t pt-3">
          <h2 className="text-sm font-semibold">Feedback from your teacher</h2>
          <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">
            <FormulaText>{feedback}</FormulaText>
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * One type's line, e.g. "Written: 7 of 10 full marks, 3 partly right".
 * @param entry - The type's counts.
 */
function typeLine({ type, graded, full, partial }: TypeSummary): string {
  const word = questionTypeWord(type);
  const label = word.charAt(0).toUpperCase() + word.slice(1);
  if (type === "single_select") return `${label}: ${full} of ${graded} correct`;
  const partly = partial > 0 ? `, ${partial} partly right` : "";
  return `${label}: ${full} of ${graded} full marks${partly}`;
}
