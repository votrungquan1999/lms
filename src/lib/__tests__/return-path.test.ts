import { loginPathWithReturn, safeReturnPath } from "src/lib/return-path";
import { describe, expect, it } from "vitest";

describe("safeReturnPath", () => {
  it.each([
    ["student", "/student/courses/c1"],
    ["student", "/student/courses/c1/tests/t1?from=home"],
    ["admin", "/admin/courses/c1/tests/t1?tab=submissions"],
    ["admin", "/admin/grading"],
  ] as const)("keeps %s path %s with its query", (role, path) => {
    expect(safeReturnPath(path, role)).toBe(path);
  });

  it.each([
    ["student", "/admin/grading"],
    ["admin", "/student/dashboard"],
    ["student", "/studentx/courses"],
    ["student", "/student/login"],
    ["admin", "/admin/login?next=/admin/courses"],
  ] as const)(
    "rejects %s path %s outside the role's own area or on its sign-in page",
    (role, path) => {
      expect(safeReturnPath(path, role)).toBeNull();
    },
  );

  it.each([
    "//evil.com",
    "//evil.com/student/courses",
    "/\\evil.com",
    "/student/\\evil.com",
    "https://evil.com/student/courses",
    "javascript:alert(1)",
    "/student/%2e%2e/admin/grading",
    "/student/../admin/grading",
    "/student/%5Cevil.com",
    "/student/%0d%0aSet-Cookie:x=1",
    "/student/courses\n",
    "student/courses",
    "",
  ])("rejects %j", (path) => {
    expect(safeReturnPath(path, "student")).toBeNull();
  });

  it("rejects a way out of the admin area and an off-site host for a teacher too", () => {
    expect(
      safeReturnPath("/admin/%2e%2e/student/dashboard", "admin"),
    ).toBeNull();
    expect(safeReturnPath("//evil.com", "admin")).toBeNull();
    expect(safeReturnPath("/\\evil.com", "admin")).toBeNull();
  });

  it("rejects values that are not a single string", () => {
    expect(safeReturnPath(undefined, "student")).toBeNull();
    expect(safeReturnPath(["/student/a", "/student/b"], "student")).toBeNull();
  });
});

describe("loginPathWithReturn", () => {
  it("adds the requested path as an encoded next value", () => {
    expect(loginPathWithReturn("/student/courses/c1?x=1", "student")).toBe(
      "/student/login?next=%2Fstudent%2Fcourses%2Fc1%3Fx%3D1",
    );
  });

  it("returns the plain sign-in page when the path is not safe for the role", () => {
    expect(loginPathWithReturn("/admin/courses", "student")).toBe(
      "/student/login",
    );
    expect(loginPathWithReturn(null, "admin")).toBe("/admin/login");
  });

  it("returns the plain sign-in page for the role's default landing, since nothing is waiting there", () => {
    expect(loginPathWithReturn("/student/dashboard", "student")).toBe(
      "/student/login",
    );
    expect(loginPathWithReturn("/admin/grading", "admin")).toBe("/admin/login");
  });

  it("keeps the link for the default landing when it carries a query", () => {
    expect(loginPathWithReturn("/admin/grading?tab=x", "admin")).toBe(
      "/admin/login?next=%2Fadmin%2Fgrading%3Ftab%3Dx",
    );
  });
});
