import { Lightbulb } from "lucide-react";
import { FormulaText } from "src/components/formula-text";

interface ExplanationBoxProps {
  /** Explanation text; the caller passes it only once the reveal gate is open. */
  text: string | undefined;
}

/**
 * Blue "Explanation" box with the authored text as plain text, formulas shown. Renders nothing
 * when there is no text, so a closed gate or an unauthored explanation leaves
 * no empty box.
 * @param props - See {@link ExplanationBoxProps}.
 */
export function ExplanationBox({ text }: ExplanationBoxProps) {
  if (!text) return null;

  return (
    <div className="min-w-0 rounded-md border border-blue-200 bg-blue-50 p-3 text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
        <Lightbulb className="size-3.5" aria-hidden="true" />
        Explanation
      </p>
      <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
        <FormulaText>{text}</FormulaText>
      </p>
    </div>
  );
}
