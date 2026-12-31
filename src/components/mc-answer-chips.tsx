import { FormulaText } from "src/components/formula-text";
import type { McOption } from "src/lib/question-service";

interface McAnswerChipsProps {
  /** IDs the student selected */
  selectedIds: string[];
  /** All options for the question, each with isCorrect */
  options: McOption[];
  /**
   * Whether a selected chip is coloured to show if that pick is right or
   * wrong. Required (no default) so a future caller can't silently fall
   * into the unsafe "reveal" path — when false, every selected chip renders
   * neutral regardless of showMissedCorrect.
   */
  colorPicks: boolean;
  /**
   * Whether an unselected-but-correct option also renders, as an outlined
   * "missed" chip under its own "Correct answer" label. Required for the same reason as colorPicks — independent
   * of it, since a caller may want picks coloured without also revealing
   * which correct option the student missed (e.g. a view that already shows
   * the full answer key elsewhere).
   */
  showMissedCorrect: boolean;
}

/**
 * Renders the student's MC selections as coloured chips. Each chip exposes a
 * semantic `data-state` attribute so tests can assert on the chip's meaning
 * rather than its visual classes:
 * - data-state="selected-correct" → solid green (selected and correct)
 * - data-state="selected-wrong"   → solid red   (selected but wrong)
 * - data-state="selected-neutral" → grey (selected; colorPicks is false)
 * - data-state="missed-correct"   → green outline (correct, not selected;
 *   only rendered when showMissedCorrect is true)
 *
 * Not-selected options are not rendered unless showMissedCorrect is true
 * (in which case unselected correct options are shown with an outline style,
 * under a "Correct answer" label so they never read as the student's picks).
 */
export function McAnswerChips({
  selectedIds,
  options,
  colorPicks,
  showMissedCorrect,
}: McAnswerChipsProps) {
  const selectedSet = new Set(selectedIds);

  const picks = options.filter((o) => selectedSet.has(o.id));
  const missed = showMissedCorrect
    ? options.filter((o) => o.isCorrect && !selectedSet.has(o.id))
    : [];

  if (picks.length === 0 && missed.length === 0) return null;

  return (
    <div className="space-y-2">
      {picks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picks.map((option) => (
            <Chip
              key={option.id}
              option={option}
              state={pickState(option, colorPicks)}
            />
          ))}
        </div>
      )}
      {missed.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls
        <div role="group" aria-label="Correct answer">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-green-800 dark:text-green-300">
            Correct answer
          </p>
          <div className="flex flex-wrap gap-1.5">
            {missed.map((option) => (
              <Chip key={option.id} option={option} state="missed-correct" />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type ChipState =
  | "selected-correct"
  | "selected-wrong"
  | "selected-neutral"
  | "missed-correct";

const CHIP_CLASS: Record<ChipState, string> = {
  "selected-correct":
    "bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300",
  "selected-wrong": "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300",
  "selected-neutral":
    "bg-muted text-muted-foreground dark:bg-muted dark:text-muted-foreground",
  "missed-correct":
    "border border-green-300 text-green-700 dark:border-green-700 dark:text-green-300",
};

/** A pick's state; with colours withheld it stays neutral, so nothing hints whether it was right. */
function pickState(option: McOption, colorPicks: boolean): ChipState {
  if (!colorPicks) return "selected-neutral";
  return option.isCorrect ? "selected-correct" : "selected-wrong";
}

function Chip({ option, state }: { option: McOption; state: ChipState }) {
  return (
    <span
      data-testid={`mc-chip-${option.id}`}
      data-state={state}
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${CHIP_CLASS[state]}`}
    >
      <FormulaText>{option.text}</FormulaText>
    </span>
  );
}
