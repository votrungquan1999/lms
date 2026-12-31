import { FormulaText } from "src/components/formula-text";
import type { McOption } from "src/lib/question-service";

/**
 * A choice question's options as a student sees them, without the controls:
 * a round marker for single choice, a square one for multiple choice. The
 * markers are decorative, so no input, id or name collides with Student view.
 * @param options - The options in display order.
 * @param multiple - Whether more than one option can be picked.
 * @param markCorrect - Whether a right answer carries a "Correct" mark (for screens only teachers see).
 */
export function ReadOnlyOptions({
  options,
  multiple,
  markCorrect = false,
}: {
  options: McOption[];
  multiple: boolean;
  markCorrect?: boolean;
}) {
  return (
    <ul className="space-y-2">
      {options.map((option) => (
        <li key={option.id} className="flex items-start gap-2 text-sm">
          <span
            aria-hidden
            className={`mt-0.5 size-4 shrink-0 border border-input ${
              multiple ? "rounded-sm" : "rounded-full"
            }`}
          />
          <span className="min-w-0 wrap-anywhere">
            <FormulaText>{option.text}</FormulaText>
          </span>
          {markCorrect && option.isCorrect && (
            <span className="shrink-0 text-xs font-semibold text-success">
              Correct
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
