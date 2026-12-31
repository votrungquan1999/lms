import type { ReactNode } from "react";
import { FormulaText } from "src/components/formula-text";

/** A written answer under its label; `children` sit under it. */
export function FreeTextAnswerBlock({
  text,
  children,
}: {
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">
        Student answer
      </p>
      <pre className="whitespace-pre-wrap wrap-anywhere rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">
        {text}
      </pre>
      {children}
    </div>
  );
}

/** A photo answer under its label. */
export function PhotoAnswerBlock({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">
        Student answer
      </p>
      {children}
    </div>
  );
}

/** The model answer, folded away until opened. */
export function ModelAnswerFold({ text }: { text: string }) {
  return (
    <details data-testid="model-answer" className="rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">
        Model answer
      </summary>
      <p className="mt-2 whitespace-pre-wrap text-sm">
        <FormulaText>{text}</FormulaText>
      </p>
    </details>
  );
}
