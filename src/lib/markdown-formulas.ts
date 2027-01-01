import type { Options } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { isFormula } from "src/lib/formula-text";

type PluggableList = NonNullable<Options["remarkPlugins"]>;

// The slice of micromark's tokenizer interface this file uses; the parser does not export its types.
type Code = number | null;
type State = (code: Code) => State | undefined;
interface Effects {
  enter(type: string): unknown;
  exit(type: string): unknown;
  consume(code: Code): void;
  check(construct: Construct, ok: State, nok: State): State;
  attempt(construct: Construct, ok: State, nok: State): State;
}
interface Construct {
  tokenize(
    this: { previous: Code },
    effects: Effects,
    ok: State,
    nok: State,
  ): State;
  partial?: boolean;
  resolve?: unknown;
}
interface SyntaxExtension {
  text: Record<number, Construct>;
  flow: Record<number, Construct>;
}

/** A markdown syntax tree node, as far as formulas need it. */
interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  data?: { hProperties?: { className?: string[] } };
  position?: { start: { offset?: number }; end: { offset?: number } };
}

const DOLLAR = 36;
const LOOKAHEAD = "formulaLookahead";

/** The parser gives line endings, tabs and padding as negative codes. */
function charOf(code: Code): string {
  if (code === null) return "";
  if (code >= 0) return String.fromCharCode(code);
  return code <= -3 ? "\n" : " ";
}

/** Reads from an opening `$` to the character after the next run of dollars, and passes when that is a formula. */
const formulaAhead: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    const before = charOf(this.previous);
    let open = "";
    let body = "";
    let close = "";

    const start: State = (code) => {
      effects.enter(LOOKAHEAD);
      return opening(code);
    };
    const opening: State = (code) => {
      if (code !== DOLLAR) return inside(code);
      open += "$";
      effects.consume(code);
      return opening;
    };
    const inside: State = (code) => {
      if (code === DOLLAR) return closing(code);
      if (code === null) return finish(code);
      body += charOf(code);
      effects.consume(code);
      return inside;
    };
    const closing: State = (code) => {
      if (code !== DOLLAR) return finish(code);
      close += "$";
      effects.consume(code);
      return closing;
    };
    const finish: State = (code) => {
      effects.exit(LOOKAHEAD);
      const after = charOf(code);
      return isFormula({ before, open, body, close, after })
        ? ok(code)
        : nok(code);
    };
    return start;
  },
};

/** Passes on a line that holds `$$` alone, so prose that starts with `$$` never opens a block that swallows what follows. */
const dollarsAloneAhead: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    let line = "";
    const start: State = (code) => {
      effects.enter(LOOKAHEAD);
      return rest(code);
    };
    const rest: State = (code) => {
      if (code === null || code <= -3) {
        effects.exit(LOOKAHEAD);
        return line.trim() === "$$" ? ok(code) : nok(code);
      }
      line += charOf(code);
      effects.consume(code);
      return rest;
    };
    return start;
  },
};

/**
 * Runs a construct only where a lookahead passes.
 * @param construct - The parser's own construct.
 * @param ahead - The lookahead that must pass first.
 * @returns The guarded construct.
 */
function guarded(construct: Construct, ahead: Construct): Construct {
  return {
    ...construct,
    // The inner attempt already resolves the construct's events.
    resolve: undefined,
    tokenize: (effects, ok, nok) =>
      effects.check(ahead, effects.attempt(construct, ok, nok), nok),
  };
}

/**
 * Corrects what remark-math makes of double dollars.
 * @param node - The node to search under.
 * @param source - The markdown the tree came from.
 */
function fixDoubleDollars(node: MarkdownNode, source: string): void {
  const typed = source.slice(
    node.position?.start.offset,
    node.position?.end.offset,
  );
  // `$$…$$` inside a line is a block formula too, not an inline-size one.
  if (node.type === "inlineMath" && typed.startsWith("$$")) {
    if (node.data?.hProperties) {
      node.data.hProperties.className = ["language-math", "math-display"];
    }
  }
  // An unclosed `$$` line takes in the rest of the question, so it goes back to text.
  if (node.type === "math" && !/\n[\s>]*\$\$\s*$/.test(typed)) {
    node.type = "paragraph";
    node.children = [{ type: "text", value: typed }];
    node.value = undefined;
    node.data = undefined;
  }
  for (const child of node.children ?? []) fixDoubleDollars(child, source);
}

/** remark-math, reading only what `isFormula` accepts: on its own it turns "$5 and $10" into a formula. */
function remarkFormulas(this: {
  data(): { micromarkExtensions?: unknown[] };
}): (tree: MarkdownNode, file: { value: unknown }) => void {
  remarkMath.call(this);
  const extension = this.data().micromarkExtensions?.at(-1) as SyntaxExtension;
  extension.text[DOLLAR] = guarded(extension.text[DOLLAR], formulaAhead);
  extension.flow[DOLLAR] = guarded(extension.flow[DOLLAR], dollarsAloneAhead);
  return (tree, file) => fixDoubleDollars(tree, String(file.value));
}

/** Reads formulas out of markdown. */
export const FORMULA_REMARK_PLUGINS = [remarkFormulas] as PluggableList;

/** Turns the formulas read from markdown into KaTeX; Vietnamese words inside one are fine, so it does not warn about them. */
export const FORMULA_REHYPE_PLUGINS: PluggableList = [
  [rehypeKatex, { strict: "ignore" }],
];
