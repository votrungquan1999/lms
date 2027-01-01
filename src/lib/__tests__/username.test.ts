import { describe, expect, it } from "vitest";
import {
  suggestUsername,
  USERNAME_PATTERN,
  usernameRefusal,
} from "../username";

describe("Feature: a refused username comes with one that works", () => {
  it.each([
    ["Phương Thảo", "phuongthao"],
    ["Phương Thảo".normalize("NFD"), "phuongthao"],
    ["Đỗ Đăng Đạt", "dodangdat"],
    ["_nguyễn..an.", "nguyen.an"],
    [
      "Nguyễn Hoàng Phương Thảo Lớp Mười Một",
      "nguyenhoangphuongthaolopmuoimot",
    ],
  ])("turns %s into %s", (typed, expected) => {
    expect(suggestUsername(typed)).toBe(expected);
    expect(expected).toMatch(USERNAME_PATTERN);
  });

  it("suggests nothing when too little is left to make a username", () => {
    expect(suggestUsername("Ân")).toBeNull();
    expect(suggestUsername("小明")).toBeNull();
  });

  it("never suggests a cut that ends in a dot", () => {
    const suggestion = suggestUsername(`${"a".repeat(31)}.bình`);

    expect(suggestion).toBe("a".repeat(31));
  });
});

describe("Feature: a refused username says what is wrong", () => {
  it("says no spaces or accents and offers the working one", () => {
    expect(usernameRefusal("Phương Thảo")).toBe(
      "A username is 3 to 32 letters, numbers, dots, dashes or underscores, with no spaces or accents. Try “phuongthao”.",
    );
  });

  it("leaves the offer out when there is none", () => {
    expect(usernameRefusal("Ân")).toBe(
      "A username is 3 to 32 letters, numbers, dots, dashes or underscores, with no spaces or accents.",
    );
  });
});

describe("Feature: the username rule never passes a name the sign-in account refuses", () => {
  it.each(["an.", "a..b"])("refuses %s", (username) => {
    expect(username).not.toMatch(USERNAME_PATTERN);
  });
});
