import {
  formatVietnamDate,
  formatVietnamDateTime,
  formatVietnamDayMonth,
} from "src/lib/format-date";
import { describe, expect, it } from "vitest";

describe("formatVietnamDate", () => {
  it("shows a UTC evening as the next day in Vietnam", () => {
    expect(formatVietnamDate(new Date("2026-09-02T18:30:00Z"))).toBe(
      "3 Sep 2026",
    );
  });

  it("keeps a UTC morning on the same day", () => {
    expect(formatVietnamDate(new Date("2026-09-12T10:00:00Z"))).toBe(
      "12 Sep 2026",
    );
  });
});

describe("formatVietnamDayMonth", () => {
  it("shows a UTC evening as the next day in Vietnam, with no year", () => {
    expect(formatVietnamDayMonth(new Date("2026-11-21T18:30:00Z"))).toBe(
      "22 Nov",
    );
  });
});

describe("formatVietnamDateTime", () => {
  it("shows a UTC evening as the next day in Vietnam with a 24-hour clock", () => {
    expect(formatVietnamDateTime(new Date("2026-09-02T17:05:00Z"))).toBe(
      "3 Sep 2026, 00:05",
    );
  });

  it("shows an afternoon without am or pm", () => {
    expect(formatVietnamDateTime(new Date("2026-12-31T07:15:59Z"))).toBe(
      "31 Dec 2026, 14:15",
    );
  });
});
