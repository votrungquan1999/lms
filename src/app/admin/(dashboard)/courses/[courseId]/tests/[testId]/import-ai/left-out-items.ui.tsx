"use client";

import { FormulaText } from "src/components/formula-text";
import { useImportAi } from "./import-ai-form.state";
import { LeftOutKind } from "./word-equations";

const KIND_NAMES: Record<LeftOutKind, string> = {
  [LeftOutKind.Equation]: "Equation",
  [LeftOutKind.Picture]: "Picture",
};

/**
 * The equations and pictures of the document that no question can have,
 * because they could not be read. Each names the words before it, so the
 * teacher finds the spot in the Word file and adds it by hand.
 */
export function LeftOutItems(): React.ReactNode {
  const { leftOut } = useImportAi();
  if (leftOut.length === 0) return null;

  return (
    <section
      aria-labelledby="left-out-heading"
      className="space-y-2 rounded-xl border bg-card p-4"
    >
      <h3 id="left-out-heading" className="text-sm font-semibold">
        Left out of the import
      </h3>
      <p className="text-xs text-muted-foreground">
        These could not be read from the Word file. Find each one there and add
        it to its question by hand.
      </p>
      <ul className="space-y-2 text-sm">
        {leftOut.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two items can follow the same words, and the list is read-only
          <li key={index} className="wrap-anywhere">
            {KIND_NAMES[item.kind]}{" "}
            {item.after ? (
              <>
                after “<FormulaText>{item.after}</FormulaText>”
              </>
            ) : (
              "at the start of the document"
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
