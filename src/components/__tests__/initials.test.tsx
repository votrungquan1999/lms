import { initialsOf } from "src/components/initials";
import { describe, expect, it } from "vitest";

describe("initialsOf", () => {
  it("takes the first letter of the first and last word, uppercased", () => {
    expect(initialsOf("amy lee")).toBe("AL");
    expect(initialsOf("  Nguyễn Văn An ")).toBe("NA");
  });

  it("gives one character for a one-word name", () => {
    expect(initialsOf("Cher")).toBe("C");
  });

  it("gives nothing for a blank name", () => {
    expect(initialsOf("")).toBe("");
    expect(initialsOf("   ")).toBe("");
  });

  it("keeps a leading symbol as the character and does not split an emoji", () => {
    expect(initialsOf("@amy lee")).toBe("@L");
    expect(initialsOf("😀 Smile")).toBe("😀S");
  });
});
