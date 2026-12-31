/** What a stretch of teacher-written text is. */
export enum TextPieceKind {
  Text = "text",
  /** A formula inside its sentence, `$…$`. */
  Inline = "inline",
  /** A formula on a line of its own, `$$…$$`. */
  Display = "display",
}

/** A stretch of teacher-written text: plain words, or one formula in LaTeX. */
export interface TextPiece {
  kind: TextPieceKind;
  value: string;
}

/** A pair of dollar signs and what surrounds it, before it is known to be a formula. */
interface DollarPair {
  /** The character right before the opening dollars; empty at the start. */
  before: string;
  open: string;
  body: string;
  close: string;
  /** The character right after the closing dollars; empty at the end. */
  after: string;
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** A script or a command: `_2` in H$_2$O, `^\circ` in 25$^\circ$C, `\sqrt{3}` in 5$\sqrt{3}$. */
const GLUED_FORMULA = /^[\\^_]/;

/**
 * Tells a formula from ordinary dollar signs: prices, shell and PHP variables,
 * `$(…)` and `${…}`.
 * @param pair - Two runs of dollar signs with no other dollar between them.
 * @returns True when the text between them is a formula.
 */
export function isFormula({
  before,
  open,
  body,
  close,
  after,
}: DollarPair): boolean {
  if (open !== close || open.length > 2) return false;
  if (before === "\\" || body.endsWith("\\") || body.trim() === "") {
    return false;
  }
  // `$$…$$` is rare outside formulas, so it may span lines and hold spaces.
  if (open === "$$") return !/\n[ \t]*\n/.test(body);
  // "$5 and $10" and "$a = $b" leave a space inside the pair.
  if (/^\s|\s$|\n|^["']/.test(body)) return false;
  // "$HOME/$_x", "${a}/${b}" and "$(a)/$(b)" open the next name at the second dollar.
  if (/[_{]/.test(after) || (body.startsWith("(") && after === "(")) {
    return false;
  }
  return (
    GLUED_FORMULA.test(body) ||
    !(LETTER_OR_DIGIT.test(before) || LETTER_OR_DIGIT.test(after))
  );
}

/** The next thing that matters: code in backticks (kept whole) or a run of dollars. */
const CODE_OR_DOLLARS = /(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|\$+/g;

/** A pair of dollar runs, read from the first one. */
const DOLLAR_PAIR = /(\$+)([^$]+)(\$+)/y;

/**
 * Splits plain text into words and formulas, so everything that is not a
 * formula shows exactly as typed.
 * @param text - The text as the teacher typed it.
 * @returns The pieces in order.
 */
export function splitFormulas(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  const scanner = new RegExp(CODE_OR_DOLLARS);
  let textStart = 0;
  for (let hit = scanner.exec(text); hit; hit = scanner.exec(text)) {
    if (hit[0].startsWith("`")) continue;
    DOLLAR_PAIR.lastIndex = hit.index;
    const pair = DOLLAR_PAIR.exec(text);
    if (!pair) continue;
    const [source, open, body, close] = pair;
    const end = hit.index + source.length;
    const before = text[hit.index - 1] ?? "";
    const after = text[end] ?? "";
    if (!isFormula({ before, open, body, close, after })) continue;
    if (hit.index > textStart) {
      pieces.push({
        kind: TextPieceKind.Text,
        value: text.slice(textStart, hit.index),
      });
    }
    pieces.push({
      kind: open === "$$" ? TextPieceKind.Display : TextPieceKind.Inline,
      value: body,
    });
    textStart = end;
    scanner.lastIndex = end;
  }
  if (textStart < text.length || pieces.length === 0) {
    pieces.push({ kind: TextPieceKind.Text, value: text.slice(textStart) });
  }
  return pieces;
}
