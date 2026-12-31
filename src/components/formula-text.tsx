import katex from "katex";
import { splitFormulas, TextPieceKind } from "src/lib/formula-text";

/**
 * Plain teacher-written text (a title, a choice, an explanation) with its
 * LaTeX formulas shown as formulas and everything else exactly as typed.
 * Student answers never go through this: they show as the student typed them.
 * @param children - The text as stored; a question without one shows nothing.
 */
export function FormulaText({ children = "" }: { children?: string }) {
  const pieces = splitFormulas(children);
  if (pieces.every((piece) => piece.kind === TextPieceKind.Text))
    return children;

  return (
    <span className="formula-text">
      {pieces.map((piece, index) =>
        piece.kind === TextPieceKind.Text ? (
          piece.value
        ) : (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: pieces come from one string and never move
            key={index}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX escapes the text it is given and, untrusted by default, refuses links and HTML
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(piece.value, {
                displayMode: piece.kind === TextPieceKind.Display,
                // A broken formula shows as its own text instead of crashing the page.
                throwOnError: false,
                strict: "ignore",
              }),
            }}
          />
        ),
      )}
    </span>
  );
}
