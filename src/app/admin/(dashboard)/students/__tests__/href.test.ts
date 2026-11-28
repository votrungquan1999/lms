import { describe, expect, it } from "vitest";
import { studentsHref } from "../href";

/**
 * Feature: Students page URLs
 * As the Students page
 * I want one factory for every search/page URL
 * So that defaults are omitted the same way and every other combination is shareable
 */
describe("Feature: Students page URLs", () => {
  it("returns the bare path when no search or page is given", () => {
    expect(studentsHref()).toBe("/admin/students");
  });

  it("omits an empty search and page 1", () => {
    expect(studentsHref({ q: "", page: 1 })).toBe("/admin/students");
  });

  it("includes the search and any page after 1", () => {
    expect(studentsHref({ q: "an", page: 2 })).toBe(
      "/admin/students?q=an&page=2",
    );
  });

  it("encodes characters that would break the query string", () => {
    expect(studentsHref({ q: "a&b c" })).toBe("/admin/students?q=a%26b+c");
  });
});
