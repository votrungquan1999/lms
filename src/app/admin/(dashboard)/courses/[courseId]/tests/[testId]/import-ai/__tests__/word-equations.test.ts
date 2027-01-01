import fs from "node:fs";
import path from "node:path";
import katex from "katex";
import { openArrayBuffer } from "mammoth/lib/zipfile.js";
import { splitFormulas } from "src/lib/formula-text";
import { describe, expect, it } from "vitest";
import { type ExtractedDocument, readDocx } from "../document-extract";
import { LeftOutKind } from "../word-equations";

// Holds a picture under rId10 and an EMF, which the LMS can't show, under rId13.
const PICTURES_DOCX = path.join(process.cwd(), "e2e/fixtures/pictures.docx");

/**
 * Reads a real `.docx` whose body is the given XML.
 * @param body - The paragraphs, as Word writes them.
 */
async function readBody(body: string): Promise<ExtractedDocument> {
  const zip = await openArrayBuffer(fs.readFileSync(PICTURES_DOCX));
  zip.write(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}</w:body></w:document>`,
  );
  return readDocx({ buffer: Buffer.from(await zip.toArrayBuffer()) });
}

const paragraph = (...content: string[]) => `<w:p>${content.join("")}</w:p>`;
const words = (text: string) =>
  `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const math = (...content: string[]) => `<m:oMath>${content.join("")}</m:oMath>`;
const block = (...content: string[]) =>
  `<m:oMathPara>${math(...content)}</m:oMathPara>`;
/** A run as Word writes it, its font settings included. */
const run = (text: string, properties = "") =>
  `<m:r>${properties && `<m:rPr>${properties}</m:rPr>`}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${text}</m:t></m:r>`;
const part = (name: string, content: string) =>
  `<m:${name}>${content}</m:${name}>`;
const value = (name: string, val: string) => `<m:${name} m:val="${val}"/>`;
const e = (content: string) => part("e", content);

const fraction = (top: string, bottom: string) =>
  `<m:f><m:fPr><m:ctrlPr/></m:fPr>${part("num", top)}${part("den", bottom)}</m:f>`;
const power = (of: string, to: string) =>
  `<m:sSup>${e(of)}${part("sup", to)}</m:sSup>`;
const brackets = (content: string, open: string, close: string) =>
  `<m:d><m:dPr>${value("begChr", open)}${value("endChr", close)}</m:dPr>${content}</m:d>`;
const named = (name: string, argument: string) =>
  `<m:func>${part("fName", name)}${e(argument)}</m:func>`;
const upright = (text: string) => run(text, value("sty", "p"));

describe("equations in a Word file", () => {
  it("keeps an equation at its place in the sentence", async () => {
    const { text, leftOut } = await readBody(
      paragraph(
        words("Câu 2. Tìm tập xác định của hàm số "),
        math(run("y="), fraction(run("2x+1"), run("x-3"))),
        words(" trên tập số thực."),
      ),
    );

    expect(text).toBe(
      "Câu 2. Tìm tập xác định của hàm số $y=\\frac{2x+1}{x-3}$ trên tập số thực.",
    );
    expect(leftOut).toEqual([]);
  });

  it("writes an equation on its own line as a block formula", async () => {
    const { text } = await readBody(
      paragraph(words("Cho")) + paragraph(block(run("x=1"))),
    );

    expect(text).toBe("Cho\n\n$$x=1$$");
  });

  it.each([
    [
      "powers and indices",
      power(run("x"), run("2")) +
        run("+") +
        `<m:sSub>${e(run("a"))}${part("sub", run("n+1"))}</m:sSub>` +
        run("-") +
        `<m:sSubSup>${e(run("C"))}${part("sub", run("n"))}${part("sup", run("k"))}</m:sSubSup>`,
      "x^{2}+a_{n+1}-C_{n}^{k}",
    ],
    [
      "a square root and a cube root",
      `<m:rad><m:radPr>${value("degHide", "1")}</m:radPr><m:deg/>${e(run("x+1"))}</m:rad><m:rad>${part("deg", run("3"))}${e(run("8"))}</m:rad>`,
      "\\sqrt{x+1}\\sqrt[{3}]{8}",
    ],
    [
      "a sum with limits",
      `<m:nary><m:naryPr>${value("chr", "∑")}${value("limLoc", "undOvr")}</m:naryPr>${part("sub", run("k=1"))}${part("sup", run("n"))}${e(run("k"))}</m:nary>`,
      "\\sum_{k=1}^{n} k",
    ],
    [
      "an integral, which Word stores without its sign",
      `<m:nary><m:naryPr>${value("limLoc", "subSup")}</m:naryPr>${part("sub", run("0"))}${part("sup", run("π"))}${e(named(upright("sin"), run("x")) + run(" dx"))}</m:nary>`,
      "\\int_{0}^{\\pi} \\sin{x} dx",
    ],
    [
      "a function name that ends one part, before the letter that starts the next",
      `<m:nary><m:naryPr/>${part("sub", run("0"))}${part("sup", run("1"))}${e(upright("sin"))}</m:nary>` +
        run("x"),
      "\\int_{0}^{1} \\sin x",
    ],
    [
      "a limit",
      named(
        `<m:limLow>${e(upright("lim"))}${part("lim", run("x→+∞"))}</m:limLow>`,
        run("f") + brackets(e(run("x")), "(", ")"),
      ),
      "\\lim_{x\\to+\\infty}{f(x)}",
    ],
    [
      "brackets that grow, a half-open interval and an absolute value",
      brackets(e(fraction(run("1"), run("2"))), "(", ")") +
        brackets(e(run("2;3")), "[", ")") +
        brackets(e(run("x-1")), "|", "|"),
      "\\left(\\frac{1}{2}\\right)[2;3)\\lvert x-1\\rvert",
    ],
    [
      "a matrix",
      brackets(
        e(
          `<m:m><m:mPr/><m:mr>${e(run("1"))}${e(run("0"))}</m:mr><m:mr>${e(run("0"))}${e(run("1"))}</m:mr></m:m>`,
        ),
        "(",
        ")",
      ),
      "\\begin{pmatrix}1 & 0 \\\\ 0 & 1\\end{pmatrix}",
    ],
    [
      "a system of equations",
      brackets(
        e(`<m:eqArr>${e(run("x+y=1"))}${e(run("x-y=3"))}</m:eqArr>`),
        "{",
        "",
      ),
      "\\begin{cases}x+y=1 \\\\ x-y=3\\end{cases}",
    ],
    [
      "Greek letters and signs",
      run("Δ=α+2βπ≥0, x≠±∞, x∈ℝ"),
      "\\Delta=\\alpha+2\\beta\\pi\\ge0, x\\ne\\pm\\infty, x\\in\\mathbb{R}",
    ],
    [
      "a vector, a wide angle and a bar",
      `<m:acc><m:accPr>${value("chr", "\u20d7")}</m:accPr>${e(run("AB"))}</m:acc><m:acc>${e(run("ABC"))}</m:acc><m:bar><m:barPr>${value("pos", "top")}</m:barPr>${e(run("z"))}</m:bar>`,
      "\\overrightarrow{AB}\\widehat{ABC}\\overline{z}",
    ],
    [
      "functions typed as plain letters, and a decimal comma",
      run("sinx+2 cos y+") + named(upright("tan"), run("α")) + run("=1,25"),
      "\\sin x+2 \\cos y+\\tan{\\alpha}=1{,}25",
    ],
    [
      "Vietnamese words inside an equation",
      run("x=1 khi m là số nguyên dương"),
      "x=1\\text{ khi }m\\text{ là số nguyên dương}",
    ],
    [
      "text Word marks as normal, and characters LaTeX reserves",
      run("lãi 5% &amp; $", "<m:nor/>") + run("=5%"),
      "\\text{lãi 5\\% \\& \\textdollar{}}=5\\%",
    ],
    [
      "a degree sign, typed and raised",
      run("30°+") + power(run("45"), run("°")),
      "30^\\circ+45^{\\circ}",
    ],
  ])("converts %s", async (_, omml, latex) => {
    const { text, leftOut } = await readBody(
      paragraph(words("Tính "), math(omml), words(" nhé")),
    );

    expect(text).toBe(`Tính $${latex}$ nhé`);
    expect(leftOut).toEqual([]);
    // The LMS shows it: the splitter sees one formula and KaTeX accepts it.
    expect(splitFormulas(text).map((piece) => piece.kind)).toEqual([
      "text",
      "inline",
      "text",
    ]);
    expect(() => katex.renderToString(latex)).not.toThrow();
  });

  it("puts a space where a letter or another equation would touch the dollar signs", async () => {
    const { text } = await readBody(
      paragraph(
        words("Cho hàm số"),
        math(run("y=x")),
        math(run("z")),
        words("với"),
        math(run("m")),
        words(". Điểm "),
        math(brackets(e(run("1;2")), "(", ")")),
        words("(cm)"),
      ),
    );

    expect(text).toBe("Cho hàm số $y=x$ $z$ với $m$. Điểm $(1;2)$ (cm)");
  });

  it("keeps the highlight of an equation the teacher marked as the answer", async () => {
    const { text } = await readBody(
      paragraph(
        words("A. "),
        math(
          `<m:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><m:t>x=2</m:t></m:r>`,
        ),
      ),
    );

    expect(text).toBe('A. <mark color="yellow">$x=2$</mark>');
  });

  it("reports an equation it cannot convert, with the words before it, and reads the rest", async () => {
    const { text, leftOut } = await readBody(
      paragraph(
        words("Câu 3. Giải "),
        math("<m:somethingNew/>"),
        words(" trên R, biết "),
        math(run("x>0")),
      ),
    );

    expect(text).toBe("Câu 3. Giải  trên R, biết $x>0$");
    expect(leftOut).toEqual([
      { kind: LeftOutKind.Equation, after: "Câu 3. Giải" },
    ]);
  });

  it("quotes a formula before a left-out equation whole", async () => {
    const long = Array.from({ length: 30 }, (_, i) => `x+${i}`).join("+");
    const { leftOut } = await readBody(
      paragraph(
        words("Câu 5. Biết rằng "),
        math(run(long)),
        words(", tính "),
        math("<m:somethingNew/>"),
      ),
    );

    expect(leftOut?.[0].after).toBe(`…$${long}$, tính`);
  });

  /** An Equation Editor 3 or MathType object, which Word shows through a picture. */
  const oldEquation = (picture: string) =>
    `<w:r><w:object><v:shape><v:imagedata r:id="${picture}" o:title=""/></v:shape><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" r:id="rId99"/></w:object></w:r>`;

  it("reports an old-style equation that is only a picture the LMS cannot show, once", async () => {
    const { text, leftOut } = await readBody(
      paragraph(words("Câu 4: Phương trình "), oldEquation("rId13")),
    );

    expect(text).toBe("Câu 4: Phương trình");
    expect(leftOut).toEqual([
      { kind: LeftOutKind.Equation, after: "Câu 4: Phương trình" },
    ]);
  });

  it("keeps an old-style equation as a picture when the LMS can show it", async () => {
    const { text, pictures, leftOut } = await readBody(
      paragraph(words("Câu 4: "), oldEquation("rId10")),
    );

    expect(text).toBe("Câu 4: [image 1]");
    expect(pictures).toHaveLength(1);
    expect(leftOut).toEqual([]);
  });

  it("reports a picture in a format the LMS cannot show, quoting the document without the tags that mark pictures for the AI", async () => {
    const { leftOut } = await readDocx({
      buffer: fs.readFileSync(PICTURES_DOCX),
    });

    expect(leftOut).toEqual([
      {
        kind: LeftOutKind.Picture,
        after:
          "Câu 1: Quan sát hình bên. Câu 2: Hình bên là cấu trúc nào? Câu 3: Phương trình",
      },
    ]);
  });

  it("quotes only the end of a long text, from a whole word", async () => {
    const { leftOut } = await readBody(
      paragraph(
        words(`Câu 6. ${"Cho hàm số liên tục. ".repeat(10)}Tính `),
        math("<m:somethingNew/>"),
      ),
    );

    const quote = leftOut?.[0].after ?? "";
    expect(quote).toMatch(/^…(Cho|hàm|số|liên|tục\.) .*Tính$/);
    expect(quote.length).toBeLessThanOrEqual(81);
  });
});
