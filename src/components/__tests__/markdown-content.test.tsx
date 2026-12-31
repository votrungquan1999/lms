// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "../markdown-content";

describe("Feature: markdown tables render as clean HTML tables", () => {
  it("renders a table with its cells and no stray renderer attribute on the table element", () => {
    render(
      <MarkdownContent content={"| A | B |\n| --- | --- |\n| one | two |"} />,
    );

    const table = screen.getByRole("table");
    expect(screen.getByRole("cell", { name: "one" })).toBeInTheDocument();
    // react-markdown hands custom components its syntax-tree node; spread
    // onto the DOM it becomes a junk `node="[object Object]"` attribute.
    expect(table).not.toHaveAttribute("node");
  });
});

/**
 * Renders markdown and returns its container.
 * @param content - The markdown to render.
 */
function renderMarkdown(content: string): HTMLElement {
  return render(<MarkdownContent content={content} />).container;
}

/** The LaTeX of every formula shown, read from the copy screen readers get. */
function formulasIn(container: HTMLElement): string[] {
  return [...container.querySelectorAll("math annotation")].map(
    (node) => node.textContent ?? "",
  );
}

describe("Feature: formulas in question text", () => {
  it("shows an inline formula inside its sentence, readable by a screen reader", () => {
    const container = renderMarkdown("Tính $\\frac{1}{2} + x_1^2$ khi x = 3.");

    expect(formulasIn(container)).toEqual(["\\frac{1}{2} + x_1^2"]);
    expect(container.querySelector("math mfrac")).not.toBeNull();
    expect(container.querySelector(".katex-html")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(container.querySelector("p")).toHaveTextContent(
      /^Tính.*khi x = 3\.$/,
    );
  });

  it.each([
    ["on one line", "Cho\n\n$$\\int_0^1 x\\,dx$$\n\nTính."],
    [
      "with the dollars on their own lines",
      "Cho\n$$\n\\int_0^1 x\\,dx\n$$\nTính.",
    ],
  ])(
    "shows a formula written %s between double dollars as a block",
    (_, content) => {
      const container = renderMarkdown(content);

      expect(formulasIn(container)).toEqual(["\\int_0^1 x\\,dx"]);
      expect(container.querySelector(".katex-display")).not.toBeNull();
      expect(container).toHaveTextContent(/^Cho.*Tính\.$/);
    },
  );

  it.each([
    "A pen costs $5 and a book costs $10.",
    "Giá $5, sách $10, cộng lại $15.",
    "Print $total = $price + $tax; to the screen",
    "$$ is the process number in a shell",
  ])("leaves ordinary dollar signs alone: %s", (content) => {
    const container = renderMarkdown(content);

    expect(formulasIn(container)).toEqual([]);
    expect(container).toHaveTextContent(content, {
      normalizeWhitespace: false,
    });
  });

  it("still finds the formula after a price in the same sentence", () => {
    expect(formulasIn(renderMarkdown("Giá $5, giải $x^2 = 4$."))).toEqual([
      "x^2 = 4",
    ]);
  });

  it("keeps code as typed, in backticks and in a fence", () => {
    const container = renderMarkdown(
      "Run `echo $a$ $b$`\n\n```sh\necho $x$\n$$\ny\n$$\n```",
    );

    expect(formulasIn(container)).toEqual([]);
    const [inline, block] = container.querySelectorAll("code");
    expect(inline.textContent).toBe("echo $a$ $b$");
    expect(block.textContent).toBe("echo $x$\n$$\ny\n$$\n");
  });

  it("shows the typed text of a broken formula and keeps the rest of the question", () => {
    const container = renderMarkdown("Tính $\\frac{1}{$ rồi chọn đáp án.");

    expect(container).toHaveTextContent("Tính \\frac{1}{ rồi chọn đáp án.");
  });

  it("shows the question as typed when a block formula is never closed", () => {
    const container = renderMarkdown("Cho\n$$\nx = 1\n\nTính giá trị của A.");

    expect(formulasIn(container)).toEqual([]);
    expect(container).toHaveTextContent("Cho $$ x = 1 Tính giá trị của A.");
  });

  it("never lets a formula add a link or a tag to the page", () => {
    const container = renderMarkdown(
      "$\\href{javascript:alert(1)}{x}$ $\\htmlId{a}{y}$ $\\text{<img src=x>}$",
    );

    expect(container.querySelector("a, img, #a")).toBeNull();
  });
});
