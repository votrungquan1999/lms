/**
 * Prepares a `.docx` for mammoth, which skips Word's equations: each one is
 * written into the document as ordinary text holding its LaTeX, wrapped in
 * private marker characters until the whole text is known.
 */

import type { XmlNode } from "mammoth/lib/xml/index.js";
import { splitFormulas, TextPieceKind } from "src/lib/formula-text";
import { ommlToLatex, UnreadableEquationError } from "./omml-to-latex";

/** Private characters no document types, so they never clash with its text. */
const EQUATION_START = "\uE000";
const EQUATION_END = "\uE001";
const EQUATION_LEFT_OUT = "\uE002";
/** Stands where a picture the LMS cannot show was. */
export const PICTURE_LEFT_OUT = "\uE003";

/** What an import had to leave out of the document's text. */
export enum LeftOutKind {
  Equation = "equation",
  /** A picture in a format the LMS cannot show; old equations are often stored this way. */
  Picture = "picture",
}

/** Something the import left out, and the words before it so the teacher can find it. */
export interface LeftOutItem {
  kind: LeftOutKind;
  /** The end of the text before it; "" at the start of the document. */
  after: string;
}

const MATH_NAMESPACES = [
  "http://schemas.openxmlformats.org/officeDocument/2006/math",
  "http://purl.oclc.org/ooxml/officeDocument/math",
];
const WORD_NAMESPACES = [
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
];
const PREFIX_BY_NAMESPACE = Object.fromEntries([
  ...MATH_NAMESPACES.map((uri) => [uri, "m"]),
  ...WORD_NAMESPACES.map((uri) => [uri, "w"]),
]);

/** Equation Editor 3 and MathType objects: Word keeps only a picture of the equation. */
const OLD_EQUATION =
  /<w:object\b(?:(?!<\/w:object>)[\s\S])*?ProgID="(?:Equation|MathType)/g;

/**
 * Writes a document's equations into its text.
 * @param bytes - The `.docx` file.
 * @returns The changed file, or null when it holds no equation.
 */
export async function writeEquationsAsText(
  bytes: ArrayBuffer | Uint8Array,
): Promise<ArrayBuffer | null> {
  const { openArrayBuffer } = await import("mammoth/lib/zipfile.js");
  const zip = await openArrayBuffer(bytes);
  const path = await mainDocumentPath(zip);
  // A file without its main part is damaged; mammoth reports that.
  if (!zip.exists(path)) return null;
  const xml = await zip.read(path, "utf-8");
  const changed = await equationsToRuns(xml);
  if (changed === xml) return null;
  zip.write(path, changed);
  return zip.toArrayBuffer();
}

/** Finds the document's main part, which some versions of Word number ("document2.xml"). */
async function mainDocumentPath(zip: {
  exists(name: string): boolean;
  read(name: string, encoding: "utf-8"): Promise<string>;
}): Promise<string> {
  const relationships = zip.exists("_rels/.rels")
    ? await zip.read("_rels/.rels", "utf-8")
    : "";
  const main = relationships
    .match(/<Relationship\b[^>]*>/g)
    ?.find((tag) => /Type="[^"]*\/officeDocument"/.test(tag));
  const target = main?.match(/Target="\/?([^"]+)"/)?.[1];
  return target && zip.exists(target) ? target : "word/document.xml";
}

/** Replaces every equation in the main part's XML with a run of text. */
async function equationsToRuns(xml: string): Promise<string> {
  const prefix = MATH_NAMESPACES.map(
    (uri) => xml.match(new RegExp(`xmlns:([\\w.-]+)="${uri}"`))?.[1],
  ).find(Boolean);
  const withMarkedObjects = xml.replace(
    OLD_EQUATION,
    (object) => `<w:t>${EQUATION_LEFT_OUT}</w:t>${object}`,
  );
  if (!prefix) return withMarkedObjects;

  const equation = new RegExp(
    `<${prefix}:(oMathPara|oMath)\\b(?:[^>]*/>|[\\s\\S]*?</${prefix}:\\1>)`,
    "g",
  );
  // An equation is read on its own, so it needs every prefix the document declares, once each.
  const declarations = [
    ...new Map(
      [...xml.matchAll(/xmlns:([\w.-]+)="[^"]*"/g)].map(
        ([declaration, name]) => [name, declaration],
      ),
    ).values(),
  ].join(" ");
  const sources = [...withMarkedObjects.matchAll(equation)];
  const runs: string[] = [];
  for (const [source] of sources) {
    runs.push(await equationToRun(source, declarations));
  }
  let index = 0;
  return withMarkedObjects.replace(equation, () => runs[index++]);
}

/**
 * Converts one equation, or a block of them, into a run of marked text.
 * @param source - The XML of an `m:oMath` or `m:oMathPara`.
 * @param declarations - The namespace declarations its prefixes need.
 * @returns The XML of a run mammoth reads.
 */
async function equationToRun(
  source: string,
  declarations: string,
): Promise<string> {
  // A highlighted answer keeps its colour, which marks the answer key.
  const highlight = source.match(/<w:highlight\b[^>]*>/)?.[0] ?? "";
  const properties = highlight && `<w:rPr>${highlight}</w:rPr>`;
  const text = await equationText(source, declarations);
  return `<w:r>${properties}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

/**
 * Reads the equations in a piece of XML as marked LaTeX.
 * @param source - The XML of an `m:oMath` or `m:oMathPara`.
 * @param declarations - The namespace declarations its prefixes need.
 * @returns Each equation between dollar signs, or the left-out marker for one that cannot be read.
 */
async function equationText(
  source: string,
  declarations: string,
): Promise<string> {
  const { readString } = await import("mammoth/lib/xml/index.js");
  const { default: katex } = await import("katex");
  const root = await readString(
    `<equation ${declarations}>${source}</equation>`,
    PREFIX_BY_NAMESPACE,
  );
  const isBlock = /^<[\w.-]+:oMathPara\b/.test(source);
  const dollars = isBlock ? "$$" : "$";
  return equationsIn(root)
    .map((equation) => {
      // Boundary: one equation that cannot be read is reported to the teacher; the rest of the document still imports.
      try {
        const latex = ommlToLatex(equation);
        if (latex === "") return "";
        // Only LaTeX the LMS can really show counts as converted.
        katex.renderToString(latex, { strict: "ignore" });
        return `${EQUATION_START}${dollars}${latex}${dollars}${EQUATION_END}`;
      } catch (error) {
        const isUnreadable =
          error instanceof UnreadableEquationError || isParseError(error);
        if (!isUnreadable) throw error;
        return EQUATION_LEFT_OUT;
      }
    })
    .join("");
}

/** Whether KaTeX refused the LaTeX. */
function isParseError(error: unknown): boolean {
  return error instanceof Error && error.name === "ParseError";
}

/** The `m:oMath` elements under a node, in order. */
function equationsIn(node: XmlNode): Extract<XmlNode, { type: "element" }>[] {
  if (node.type === "text") return [];
  if (node.name === "m:oMath") return [node];
  return node.children.flatMap(equationsIn);
}

/** Makes text safe to put inside an XML element. */
function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Turns the markers in the document's finished text into formulas, and lists
 * what had to be left out.
 * @param marked - The text, still holding the marker characters.
 * @returns The text as the AI gets it, and the left-out items in reading order.
 */
export function resolveEquationMarkers(marked: string): {
  text: string;
  leftOut: LeftOutItem[];
} {
  const spacedFormulas = marked
    // An old equation that comes with a picture the LMS can show was not lost.
    .replace(/\uE002(?=\uE002*\[image \d+\])/g, "")
    // Its unshowable picture is the same loss, told once.
    .replace(/\uE002\uE003/g, EQUATION_LEFT_OUT)
    // Next to these, a dollar sign does not read as the edge of a formula.
    .replace(/(?<=[\p{L}\p{N}\uE001])\uE000/gu, ` ${EQUATION_START}`)
    .replace(/\uE001(?=[\p{L}\p{N}_({])/gu, `${EQUATION_END} `)
    .replace(/[\uE000\uE001]/g, "");

  const leftOut: LeftOutItem[] = [];
  let text = "";
  for (const piece of spacedFormulas.split(/([\uE002\uE003])/)) {
    if (piece === EQUATION_LEFT_OUT || piece === PICTURE_LEFT_OUT) {
      leftOut.push({
        kind:
          piece === EQUATION_LEFT_OUT
            ? LeftOutKind.Equation
            : LeftOutKind.Picture,
        after: endOf(text),
      });
    } else {
      text += piece;
    }
  }
  return { text, leftOut };
}

/** How much of the text before a left-out item is quoted. */
const QUOTE_LENGTH = 80;

/** The last words of a text on one line, starting at a whole word and never inside a formula. */
function endOf(text: string): string {
  const line = text
    // Tags written for the AI; the teacher's document does not have them.
    .replace(/<\/?mark[^>]*>|\[image \d+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= QUOTE_LENGTH) return line;

  let quote = "";
  for (const { kind, value } of splitFormulas(line).reverse()) {
    const room = QUOTE_LENGTH - quote.length;
    if (room <= 0) break;
    if (kind === TextPieceKind.Text) {
      const isCut = value.length > room;
      quote =
        (isCut ? value.slice(-room).replace(/^\S*\s/, "") : value) + quote;
    } else {
      const dollars = kind === TextPieceKind.Display ? "$$" : "$";
      quote = dollars + value + dollars + quote;
    }
  }
  return `…${quote.trim()}`;
}
