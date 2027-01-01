/**
 * Turns one Word equation (OMML, the XML Word stores equations in) into the
 * LaTeX the LMS shows between dollar signs.
 */

import type { XmlNode } from "mammoth/lib/xml/index.js";

type XmlElement = Extract<XmlNode, { type: "element" }>;

/** An equation holds something this file has no LaTeX for. */
export class UnreadableEquationError extends Error {
  constructor(what: string) {
    super(`No LaTeX for ${what}`);
    this.name = "UnreadableEquationError";
  }
}

const FUNCTION_NAMES = new Set(
  "arccos arcsin arctan arg cos cosh cot coth csc deg det dim exp gcd inf ker lg lim liminf limsup ln log max min sec sin sinh sup tan tanh cotg tg Pr".split(
    " ",
  ),
);

/** Short lowercase words that join two formulas; longer ones are told by their length. */
const JOINING_WORDS = new Set(["or", "if", "ra", "va"]);

const SYMBOLS: Record<string, string> = {
  α: "\\alpha",
  β: "\\beta",
  γ: "\\gamma",
  δ: "\\delta",
  ε: "\\varepsilon",
  ϵ: "\\epsilon",
  ζ: "\\zeta",
  η: "\\eta",
  θ: "\\theta",
  ϑ: "\\vartheta",
  ι: "\\iota",
  κ: "\\kappa",
  λ: "\\lambda",
  μ: "\\mu",
  µ: "\\mu",
  ν: "\\nu",
  ξ: "\\xi",
  ο: "o",
  π: "\\pi",
  ϖ: "\\varpi",
  ρ: "\\rho",
  ϱ: "\\varrho",
  σ: "\\sigma",
  ς: "\\varsigma",
  τ: "\\tau",
  υ: "\\upsilon",
  φ: "\\varphi",
  ϕ: "\\phi",
  χ: "\\chi",
  ψ: "\\psi",
  ω: "\\omega",
  Γ: "\\Gamma",
  Δ: "\\Delta",
  "∆": "\\Delta",
  Θ: "\\Theta",
  Λ: "\\Lambda",
  Ξ: "\\Xi",
  Π: "\\Pi",
  Σ: "\\Sigma",
  Υ: "\\Upsilon",
  Φ: "\\Phi",
  Ψ: "\\Psi",
  Ω: "\\Omega",
  "−": "-",
  "–": "-",
  "‐": "-",
  "×": "\\times",
  "·": "\\cdot",
  "⋅": "\\cdot",
  "∙": "\\cdot",
  "•": "\\bullet",
  "∗": "*",
  "÷": "\\div",
  "±": "\\pm",
  "∓": "\\mp",
  "∘": "\\circ",
  "°": "^\\circ",
  "≤": "\\le",
  "≥": "\\ge",
  "⩽": "\\le",
  "⩾": "\\ge",
  "≪": "\\ll",
  "≫": "\\gg",
  "≠": "\\ne",
  "≈": "\\approx",
  "≡": "\\equiv",
  "≅": "\\cong",
  "∼": "\\sim",
  "~": "\\sim",
  "≃": "\\simeq",
  "∝": "\\propto",
  "∞": "\\infty",
  "∂": "\\partial",
  "∇": "\\nabla",
  "∈": "\\in",
  "∉": "\\notin",
  "∋": "\\ni",
  "⊂": "\\subset",
  "⊃": "\\supset",
  "⊆": "\\subseteq",
  "⊇": "\\supseteq",
  "⊄": "\\not\\subset",
  "∪": "\\cup",
  "∩": "\\cap",
  "∅": "\\varnothing",
  "∖": "\\setminus",
  "∀": "\\forall",
  "∃": "\\exists",
  "¬": "\\neg",
  "∧": "\\wedge",
  "∨": "\\vee",
  "⊕": "\\oplus",
  "⊗": "\\otimes",
  "→": "\\to",
  "⟶": "\\longrightarrow",
  "←": "\\leftarrow",
  "↔": "\\leftrightarrow",
  "⇒": "\\Rightarrow",
  "⟹": "\\Longrightarrow",
  "⇐": "\\Leftarrow",
  "⇔": "\\Leftrightarrow",
  "⟺": "\\Longleftrightarrow",
  "↦": "\\mapsto",
  "↑": "\\uparrow",
  "↓": "\\downarrow",
  "⇌": "\\rightleftharpoons",
  "…": "\\ldots",
  "⋯": "\\cdots",
  "⋮": "\\vdots",
  "⋱": "\\ddots",
  "∠": "\\angle",
  "△": "\\triangle",
  "⊥": "\\perp",
  "⟂": "\\perp",
  "∥": "\\parallel",
  "∦": "\\nparallel",
  "∣": "\\mid",
  "√": "\\surd",
  "∑": "\\sum",
  "∏": "\\prod",
  "∫": "\\int",
  "∴": "\\therefore",
  "∵": "\\because",
  ℝ: "\\mathbb{R}",
  ℕ: "\\mathbb{N}",
  ℤ: "\\mathbb{Z}",
  ℚ: "\\mathbb{Q}",
  ℂ: "\\mathbb{C}",
  ℙ: "\\mathbb{P}",
  ℓ: "\\ell",
  ℏ: "\\hbar",
  "′": "'",
  "″": "''",
  "’": "'",
  "‵": "'",
  // A bare "|" would split the cells of a Markdown table.
  "|": "\\vert",
  "‖": "\\Vert",
  "⌊": "\\lfloor",
  "⌋": "\\rfloor",
  "⌈": "\\lceil",
  "⌉": "\\rceil",
  "⟨": "\\langle",
  "〈": "\\langle",
  "⟩": "\\rangle",
  "〉": "\\rangle",
  "\\": "\\backslash",
  "{": "\\{",
  "}": "\\}",
  "%": "\\%",
  "#": "\\#",
  "&": "\\&",
  _: "\\_",
  "^": "\\wedge",
  // A bare dollar or backtick would end the formula early where it is shown.
  $: "\\textdollar",
  "`": "'",
  "\u00a0": "\\;",
  "\u2002": "\\;",
  "\u2003": "\\quad",
  "\u2004": "\\;",
  "\u2005": "\\;",
  "\u2009": "\\,",
  "\u200a": "",
  "\u2061": "",
  "\u2062": "",
  "\u2063": "",
  "\u200b": "",
  "\u202f": "\\,",
  "\t": "\\quad",
  "\n": " ",
};

const N_ARY: Record<string, string> = {
  "∫": "\\int",
  "∬": "\\iint",
  "∭": "\\iiint",
  "∮": "\\oint",
  "∑": "\\sum",
  "∏": "\\prod",
  "∐": "\\coprod",
  "⋃": "\\bigcup",
  "⋂": "\\bigcap",
  "⋁": "\\bigvee",
  "⋀": "\\bigwedge",
};

const INTEGRALS = "∫∬∭∮";

const LEFT_FENCES: Record<string, string> = {
  "|": "\\lvert",
  "∣": "\\lvert",
  "‖": "\\lVert",
  "∥": "\\lVert",
  "<": "\\langle",
};
const RIGHT_FENCES: Record<string, string> = {
  "|": "\\rvert",
  "∣": "\\rvert",
  "‖": "\\rVert",
  "∥": "\\rVert",
  ">": "\\rangle",
};

/** Accents over one character, and their stretched form over several. */
const ACCENTS: Record<string, [single: string, wide: string]> = {
  "\u0302": ["\\hat", "\\widehat"],
  "\u0303": ["\\tilde", "\\widetilde"],
  "\u0304": ["\\bar", "\\overline"],
  "\u0305": ["\\bar", "\\overline"],
  "\u20d7": ["\\vec", "\\overrightarrow"],
  "\u20d6": ["\\overleftarrow", "\\overleftarrow"],
  "\u20d1": ["\\overrightarrow", "\\overrightarrow"],
  "\u20e1": ["\\overleftrightarrow", "\\overleftrightarrow"],
  "\u0307": ["\\dot", "\\dot"],
  "\u0308": ["\\ddot", "\\ddot"],
  "\u0301": ["\\acute", "\\acute"],
  "\u0300": ["\\grave", "\\grave"],
  "\u0306": ["\\breve", "\\breve"],
  "\u030c": ["\\check", "\\widecheck"],
};

/** Letter styles Word stores as a "script" next to the plain letters. */
const SCRIPTS: Record<string, string> = {
  "double-struck": "\\mathbb",
  script: "\\mathcal",
  fraktur: "\\mathfrak",
  "sans-serif": "\\mathsf",
  monospace: "\\mathtt",
};

/** Content taller than one letter, which needs brackets that grow. */
const TALL =
  /\\(?:frac|sqrt|sum|prod|int|iint|iiint|oint|begin|left|genfrac|underset|overset|lim|big|over|under)|[\^_]/;

/**
 * Converts one equation.
 * @param equation - The `m:oMath` element.
 * @returns Its LaTeX on one line, without dollar signs.
 * @throws UnreadableEquationError when any part has no LaTeX.
 */
export function ommlToLatex(equation: XmlElement): string {
  return tidy(childrenToLatex(equation));
}

/** Drops the spaces that only kept a command apart from the next token. */
function tidy(latex: string): string {
  return latex
    .replace(/\s+/g, " ")
    .replace(/(\\[A-Za-z]+) (?![A-Za-z ])/g, "$1")
    .trim();
}

/** Keeps a command apart from a letter that follows it. */
function spaced(latex: string): string {
  return /[A-Za-z]$/.test(latex) ? `${latex} ` : latex;
}

/** Finds a child element by name. */
function child(element: XmlElement, name: string): XmlElement | undefined {
  return elementsOf(element).find((node) => node.name === name);
}

/** The element children of a node. */
function elementsOf(element: XmlElement): XmlElement[] {
  return element.children.filter((node) => node.type === "element");
}

/**
 * Reads one property of a structure, such as a fraction's bar type.
 * @param element - The structure, e.g. `m:f`.
 * @param properties - Its properties element, e.g. `m:fPr`.
 * @param name - The property, e.g. `m:type`.
 * @returns The value; "" when the property is there without one, undefined when it is not there.
 */
function property(
  element: XmlElement,
  properties: string,
  name: string,
): string | undefined {
  const holder = child(element, properties);
  const node = holder && child(holder, name);
  return node ? (node.attributes["m:val"] ?? "") : undefined;
}

/** Whether an on/off property is on; Word leaves the value out to mean on. */
function isOn(value: string | undefined): boolean {
  return value !== undefined && !["0", "off", "false"].includes(value);
}

/** The LaTeX of a structure's named part, e.g. a fraction's numerator. */
function part(element: XmlElement, name: string): string {
  const node = child(element, name);
  return node ? tidy(childrenToLatex(node)) : "";
}

/** Converts everything inside an element, keeping a command apart from the letter after it. */
function childrenToLatex(element: XmlElement): string {
  return elementsOf(element)
    .map(toLatex)
    .reduce((before, next) => {
      const wouldFuse = /\\[A-Za-z]+$/.test(before) && /^[A-Za-z]/.test(next);
      return wouldFuse ? `${before} ${next}` : before + next;
    }, "");
}

/** A script's base: braces keep more than one character together. */
function base(latex: string): string {
  return /^(?:[A-Za-z]|\d+|\\[A-Za-z]+)$/.test(latex) ? latex : `{${latex}}`;
}

/** One element of an equation as LaTeX. */
function toLatex(element: XmlElement): string {
  const { name } = element;
  if (/^m:\w+Pr$/.test(name)) return "";
  switch (name) {
    case "m:r":
    case "w:r":
      return runToLatex(element);
    case "m:oMath":
    case "m:e":
    case "m:box":
    case "w:ins":
    case "w:hyperlink":
      return childrenToLatex(element);
    case "m:f":
      return fractionToLatex(element);
    case "m:sSup": {
      // A raised degree sign is already raised by its own LaTeX.
      const raised = part(element, "m:sup").replace(/^\^/, "");
      return `${base(part(element, "m:e"))}^{${raised}}`;
    }
    case "m:sSub":
      return `${base(part(element, "m:e"))}_{${part(element, "m:sub")}}`;
    case "m:sSubSup":
      return `${base(part(element, "m:e"))}_{${part(element, "m:sub")}}^{${part(element, "m:sup")}}`;
    case "m:sPre":
      return `{}_{${part(element, "m:sub")}}^{${part(element, "m:sup")}}${base(part(element, "m:e"))}`;
    case "m:rad": {
      const degree = isOn(property(element, "m:radPr", "m:degHide"))
        ? ""
        : part(element, "m:deg");
      return `\\sqrt${degree && `[{${degree}}]`}{${part(element, "m:e")}}`;
    }
    case "m:nary":
      return naryToLatex(element);
    case "m:d":
      return bracketsToLatex(element);
    case "m:eqArr":
      return rowsToLatex(element);
    case "m:m":
      return matrixToLatex(element, "matrix");
    case "m:func":
      return `${functionName(element)}{${part(element, "m:e")}}`;
    case "m:limLow":
      return limitToLatex(element, "\\underset", "_");
    case "m:limUpp":
      return limitToLatex(element, "\\overset", "^");
    case "m:acc":
      return accentToLatex(element);
    case "m:bar":
      return `${property(element, "m:barPr", "m:pos") === "top" ? "\\overline" : "\\underline"}{${part(element, "m:e")}}`;
    case "m:groupChr":
      return groupToLatex(element);
    case "m:borderBox":
      return `\\boxed{${part(element, "m:e")}}`;
    case "m:phant": {
      const shown = property(element, "m:phantPr", "m:show");
      const content = part(element, "m:e");
      return shown === undefined || isOn(shown)
        ? content
        : `\\phantom{${content}}`;
    }
  }
  // Word's own notes in the text (bookmarks, spelling marks, deleted text) are not part of the equation.
  if (/^w:(?:bookmark|proofErr|perm|comment|del$|moveFrom|rPr$)/.test(name)) {
    return "";
  }
  throw new UnreadableEquationError(name);
}

/** A fraction, with a bar, on one line, or stacked without a bar as in a binomial. */
function fractionToLatex(element: XmlElement): string {
  const top = part(element, "m:num");
  const bottom = part(element, "m:den");
  switch (property(element, "m:fPr", "m:type")) {
    case "lin":
    case "skw":
      return `{${top}}/{${bottom}}`;
    case "noBar":
      return `\\genfrac{}{}{0pt}{}{${top}}{${bottom}}`;
    default:
      return `\\frac{${top}}{${bottom}}`;
  }
}

/** A sum, product, integral or similar sign with its limits. */
function naryToLatex(element: XmlElement): string {
  // Word leaves the character out for its default, the integral.
  const character = property(element, "m:naryPr", "m:chr") ?? "∫";
  const operator = N_ARY[character];
  if (!operator) throw new UnreadableEquationError(`operator ${character}`);
  const isIntegral = INTEGRALS.includes(character);
  const place = property(element, "m:naryPr", "m:limLoc");
  const limits =
    isIntegral && place === "undOvr"
      ? "\\limits"
      : !isIntegral && place === "subSup"
        ? "\\nolimits"
        : "";
  const from = part(element, "m:sub");
  const to = part(element, "m:sup");
  return `${operator}${limits}${from && `_{${from}}`}${to && `^{${to}}`} ${part(element, "m:e")}`;
}

/** Content in brackets; a matrix, determinant or system gets its own LaTeX form. */
function bracketsToLatex(element: XmlElement): string {
  const open = property(element, "m:dPr", "m:begChr") ?? "(";
  const close = property(element, "m:dPr", "m:endChr") ?? ")";
  const separator = property(element, "m:dPr", "m:sepChr") ?? "|";
  const parts = elementsOf(element).filter((node) => node.name === "m:e");

  const only = parts.length === 1 ? elementsOf(parts[0]) : [];
  const inner = only.filter((node) => !/^m:\w+Pr$/.test(node.name));
  if (inner.length === 1) {
    const matrix = {
      "()": "pmatrix",
      "[]": "bmatrix",
      "||": "vmatrix",
      "∣∣": "vmatrix",
    }[open + close];
    if (inner[0].name === "m:m" && matrix) {
      return matrixToLatex(inner[0], matrix);
    }
    if (inner[0].name === "m:eqArr" && open === "{" && close === "") {
      return rowsToLatex(inner[0], "cases");
    }
  }

  const content = parts
    .map((node) => tidy(childrenToLatex(node)))
    .join(` ${textToLatex(separator, false)} `);
  const left = fence(open, LEFT_FENCES);
  const right = fence(close, RIGHT_FENCES);
  if (left && right && !TALL.test(content)) {
    return `${spaced(left)}${content}${spaced(right)}`;
  }
  return `\\left${spaced(left || ".")}${content}\\right${spaced(right || ".")}`;
}

/** One side of a pair of brackets as LaTeX; "" when Word shows none. */
function fence(character: string, sides: Record<string, string>): string {
  if (character === "") return "";
  if ("()[]/".includes(character)) return character;
  const latex = sides[character] ?? SYMBOLS[character];
  if (!latex) throw new UnreadableEquationError(`bracket ${character}`);
  return latex;
}

/** Lines under each other, such as a system of equations. */
function rowsToLatex(element: XmlElement, environment?: "cases"): string {
  const rows = elementsOf(element)
    .filter((node) => node.name === "m:e")
    .map((row) =>
      // Inside these rows Word's "&" is a line-up point and "#" starts an equation number.
      tidy(
        childrenToLatex(row)
          .replaceAll("\\&", "&")
          .replaceAll("\\#", "\\qquad "),
      ),
    );
  if (environment) {
    return `\\begin{cases}${rows.map((row) => row.replaceAll("&", "")).join(" \\\\ ")}\\end{cases}`;
  }
  return rows.some((row) => row.includes("&"))
    ? `\\begin{aligned}${rows.join(" \\\\ ")}\\end{aligned}`
    : `\\begin{array}{l}${rows.join(" \\\\ ")}\\end{array}`;
}

/** A matrix, with the brackets its LaTeX environment names. */
function matrixToLatex(element: XmlElement, environment: string): string {
  const rows = elementsOf(element)
    .filter((node) => node.name === "m:mr")
    .map((row) =>
      elementsOf(row)
        .filter((cell) => cell.name === "m:e")
        .map((cell) => tidy(childrenToLatex(cell)))
        .join(" & "),
    );
  return `\\begin{${environment}}${rows.join(" \\\\ ")}\\end{${environment}}`;
}

/** The name before a function's argument: `\sin`, `\lim_{x \to 0}`, or any other name upright. */
function functionName(element: XmlElement): string {
  const name = part(element, "m:fName").replace(/^\\mathrm\{(.*)\}$/, "$1");
  return /^[A-Za-z]{2,}$/.test(name) ? `\\operatorname{${name}}` : name;
}

/** Something written under or over a part, such as the limit of `lim`. */
function limitToLatex(
  element: XmlElement,
  stacked: string,
  script: "_" | "^",
): string {
  const over = part(element, "m:e");
  const limit = part(element, "m:lim");
  // Some programs store the brace under or over a part as its limit.
  if (limit === "⏟") return `\\underbrace{${over}}`;
  if (limit === "⏞") return `\\overbrace{${over}}`;
  return /^\\(?:lim|max|min|sup|inf|limsup|liminf|bigcup|bigcap|overbrace|underbrace)(?![a-z])/.test(
    over,
  )
    ? `${over}${script}{${limit}}`
    : `${stacked}{${limit}}{${over}}`;
}

/** An accent such as a vector arrow, wide when it covers several letters. */
function accentToLatex(element: XmlElement): string {
  const character = property(element, "m:accPr", "m:chr") ?? "\u0302";
  const accent = ACCENTS[character];
  if (!accent) throw new UnreadableEquationError("accent");
  const content = part(element, "m:e");
  const isSingle = /^(?:.|\\[A-Za-z]+)$/u.test(content);
  return `${isSingle ? accent[0] : accent[1]}{${content}}`;
}

/** A brace or arrow stretched along a part. */
function groupToLatex(element: XmlElement): string {
  const character = property(element, "m:groupChrPr", "m:chr") ?? "⏟";
  const isTop = property(element, "m:groupChrPr", "m:pos") === "top";
  const content = `{${part(element, "m:e")}}`;
  switch (character) {
    case "⏟":
      return `\\underbrace${content}`;
    case "⏞":
      return `\\overbrace${content}`;
    // Under the content the arrow carries it as a label.
    case "→":
      return `${isTop ? "\\overrightarrow" : "\\xrightarrow"}${content}`;
    case "←":
      return `${isTop ? "\\overleftarrow" : "\\xleftarrow"}${content}`;
    case "⇒":
      return `\\xRightarrow${content}`;
    case "⇔":
      return `\\xLeftrightarrow${content}`;
  }
  throw new UnreadableEquationError(`mark ${character}`);
}

/** A stretch of characters that share one style. */
function runToLatex(run: XmlElement): string {
  const text = elementsOf(run)
    .map((node) => {
      if (node.name === "m:t" || node.name === "w:t") {
        return node.children
          .map((piece) => (piece.type === "text" ? piece.value : ""))
          .join("");
      }
      if (node.name === "w:tab" || node.name === "w:br") return " ";
      if (/^(?:m:rPr|w:rPr|w:lastRenderedPageBreak)$/.test(node.name)) {
        return "";
      }
      // For example a picture, or a character from the old Symbol font.
      throw new UnreadableEquationError(node.name);
    })
    .join("")
    // Word may store "ệ" as three characters.
    .normalize("NFC");
  if (text === "") return "";
  if (run.name === "w:r" || isOn(property(run, "m:rPr", "m:nor"))) {
    return textMode(text);
  }

  const script = property(run, "m:rPr", "m:scr");
  if (script && SCRIPTS[script]) {
    return `${SCRIPTS[script]}{${textToLatex(text, false)}}`;
  }
  const style = property(run, "m:rPr", "m:sty");
  const latex = textToLatex(text, style === "p");
  if (style === "b") return `\\mathbf{${latex}}`;
  if (style === "bi") return `\\boldsymbol{${latex}}`;
  return latex;
}

/** Words inside a formula, kept with their spaces. */
function textMode(text: string): string {
  const escaped = text
    .replace(/\s+/g, " ")
    .replace(/[\\{}$%#&_^~`]/g, (character) => {
      if (character === "\\") return "\\textbackslash{}";
      if (character === "$") return "\\textdollar{}";
      if (character === "~") return "\\textasciitilde{}";
      if (character === "^") return "\\textasciicircum{}";
      if (character === "`") return "'";
      return `\\${character}`;
    });
  return escaped === "" ? "" : `\\text{${escaped}}`;
}

/** Bold letters of the mathematical alphabet, whose weight can carry meaning (vectors). */
const BOLD_LETTER = /[\u{1D400}-\u{1D433}\u{1D468}-\u{1D49B}]/u;

/**
 * Converts the characters of a run.
 * @param text - What was typed.
 * @param isUpright - Whether Word shows the letters upright, as in a unit or a function name.
 * @returns The LaTeX.
 */
function textToLatex(text: string, isUpright: boolean): string {
  const tokens = text.match(/[\p{L}\p{M}]+|\s+|[\s\S]/gu) ?? [];
  const isWordAt = (index: number) =>
    isPlainWord(
      tokens[index] ?? "",
      /^\s/.test(tokens[index - 1] ?? "") ||
        /^\s/.test(tokens[index + 1] ?? ""),
    );
  let latex = "";
  let words = "";
  tokens.forEach((token, index) => {
    const isSpace = /^\s/.test(token);
    // Formulas ignore spaces, so the ones around a word stay with the word.
    if (
      isSpace ? isWordAt(index - 1) || isWordAt(index + 1) : isWordAt(index)
    ) {
      words += token;
      return;
    }
    latex += textMode(words);
    words = "";
    latex += tokenToLatex(token, isUpright);
  });
  latex += textMode(words);
  // A comma between digits is a decimal comma, which takes no space after it.
  return latex.replace(/(\d),(?=\d)/g, "$1{,}");
}

/** A function name typed against its variable, as in "sinx". */
const NAME_AND_VARIABLE = /^(sin|cos|tan|cot|ln|log)([a-z])$/;

/** Converts one token that is not a word of the sentence. */
function tokenToLatex(token: string, isUpright: boolean): string {
  if (FUNCTION_NAMES.has(token)) return functionToLatex(token);
  const joined = NAME_AND_VARIABLE.exec(token);
  if (joined) return `\\${joined[1]} ${joined[2]}`;
  if (isUpright && /^[A-Za-z]+$/.test(token)) return `\\mathrm{${token}}`;
  return [...token].map(characterToLatex).join("");
}

/** Tells a word of the sentence ("với", "khi") from letters standing for values ("abc"). */
function isPlainWord(word: string, isBesideSpace: boolean): boolean {
  if (FUNCTION_NAMES.has(word) || NAME_AND_VARIABLE.test(word)) return false;
  if (/[^\p{ASCII}\p{Script=Greek}]/u.test(word)) {
    // Styled or symbol letters (𝑥, ℝ) are values, accented ones (đ, ậ) are words.
    return (
      /^[\p{Script=Latin}\p{M}]+$/u.test(word) &&
      word === word.normalize("NFKC")
    );
  }
  return (
    isBesideSpace &&
    /^[A-Z]?[a-z]+$/.test(word) &&
    (word.length > 2 || JOINING_WORDS.has(word))
  );
}

/** A function name as an upright LaTeX operator. */
function functionToLatex(name: string): string {
  // Not LaTeX commands: "tg" and "cotg" are the names older Vietnamese books use.
  return name === "tg" || name === "cotg" || name === "Pr"
    ? `\\operatorname{${name}}`
    : `\\${name} `;
}

/** One character of an equation; one without a LaTeX name stays as it is. */
function characterToLatex(character: string): string {
  const symbol = SYMBOLS[character] ?? N_ARY[character];
  if (symbol !== undefined) {
    return spaced(symbol);
  }
  const plain = character.normalize("NFKC");
  if (plain === character) return character;
  const letter = [...plain].map(characterToLatex).join("");
  return BOLD_LETTER.test(character) ? `\\mathbf{${letter}}` : letter;
}
