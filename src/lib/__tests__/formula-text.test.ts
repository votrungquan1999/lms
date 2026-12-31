import { splitFormulas, TextPieceKind } from "src/lib/formula-text";
import { describe, expect, it } from "vitest";

/** The formulas found in a text, display ones wrapped in `[[ ]]`. */
function formulasIn(text: string): string[] {
  return splitFormulas(text)
    .filter((piece) => piece.kind !== TextPieceKind.Text)
    .map((piece) =>
      piece.kind === TextPieceKind.Display ? `[[${piece.value}]]` : piece.value,
    );
}

describe("splitFormulas", () => {
  it.each([
    ["Giải phương trình $x^2 - 4 = 0$ trên R.", ["x^2 - 4 = 0"]],
    ["$a$ và $b$", ["a", "b"]],
    ["Tính ($\\sqrt{2}$), $\\pi$.", ["\\sqrt{2}", "\\pi"]],
    ["Độ dài $x$(cm)", ["x"]],
    [
      "Nước là H$_2$O, góc 25$^\\circ$C, 5$\\sqrt{3}$",
      ["_2", "^\\circ", "\\sqrt{3}"],
    ],
    ["Cho $$\\int_0^1 x\\,dx$$ khi đó", ["[[\\int_0^1 x\\,dx]]"]],
    ["$$\nx = 1\n$$", ["[[\nx = 1\n]]"]],
    ["Giá $5, giải $x^2$", ["x^2"]],
  ])("finds the formulas in %j", (text, expected) => {
    expect(formulasIn(text)).toEqual(expected);
  });

  it.each([
    "A pen costs $5 and a book costs $10.",
    "Prices: $5, $10, $15; about $5-$10 or $5/$10.",
    "Bút giá 5$ và sách giá 10$",
    "US$5 or A$7",
    "$total = $price + $tax;",
    "for ($i=0;$i<$n;$i++) { echo $a[$i]; }",
    "PATH=$HOME/bin:$PATH",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: shell text, not a template
    "cp ${SRC}/a ${DST}/b; ls ${SRC}/${DST}",
    "$(pwd)/$(date) and $('#a').add($('#b'))",
    'echo "$a" "$b"',
    "Use `$x$` to print it",
    "```\necho $a$\n```",
    "Escaped \\$x$ stays",
    "One lonely $ sign and $$",
    "$ x $",
    "line one $x\nline two$",
  ])("leaves %j as it is", (text) => {
    expect(splitFormulas(text)).toEqual([
      { kind: TextPieceKind.Text, value: text },
    ]);
  });

  it("keeps every character around a formula", () => {
    expect(splitFormulas("  Cho $x$,\n  tính `$y$`")).toEqual([
      { kind: TextPieceKind.Text, value: "  Cho " },
      { kind: TextPieceKind.Inline, value: "x" },
      { kind: TextPieceKind.Text, value: ",\n  tính `$y$`" },
    ]);
  });
});
