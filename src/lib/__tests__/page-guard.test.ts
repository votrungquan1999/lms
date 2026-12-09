import type { Db } from "mongodb";
import { EnrollmentService } from "src/lib/enrollment-service";
import { PageGuard, type PageGuardSessionLookup } from "src/lib/page-guard";
import { AdminSession, StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID, withTestDb } from "src/tests/create-test-db";
import {
  insertRawCourses,
  insertRawStudents,
} from "src/tests/raw-enrollment-seeds";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Unit tests for PageGuard.
 *
 * Only Next.js navigation is mocked. The session lookup is injected
 * directly — a fake `PageGuardSessionLookup`, not a mock of
 * `src/lib/auth-singleton`. EnrollmentService is the real implementation
 * backed by a test DB.
 */

// Mock next/navigation
const mockRedirect = vi.fn();
const mockForbidden = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => {
    mockRedirect(...args);
    throw new Error("REDIRECT");
  },
  forbidden: (...args: unknown[]) => {
    mockForbidden(...args);
    throw new Error("FORBIDDEN");
  },
}));

const dbIt = withTestDb(it);

const mockGetSession = vi.fn();
const mockIsAdminEmail = vi.fn();
const mockGetRequestedPath = vi.fn();

/** A fake PageGuardSessionLookup driven entirely by the two mocks above. */
const fakeSessionLookup: PageGuardSessionLookup = {
  getSession: () => mockGetSession(),
  isAdminEmail: (email: string) => mockIsAdminEmail(email),
  getRequestedPath: () => mockGetRequestedPath(),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockGetRequestedPath.mockResolvedValue(null);
});

/** A guard whose enrolment checks run against `db`, bound per school. */
function guardFor(db: Db): PageGuard {
  return new PageGuard(
    async (schoolId) => new EnrollmentService(db, schoolId),
    fakeSessionLookup,
  );
}

/** A default-school student, as their verified session carries them. */
const enrolledStudentSession = new StudentSession({
  email: "student@example.com",
  userId: "user-1",
  username: "john",
  studentId: "student-1",
  schoolId: TEST_SCHOOL_ID,
});

describe("PageGuard.requireStudentLogin", () => {
  dbIt(
    "should redirect to /student/login when no session exists",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(null);

      await expect(guard.requireStudentLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/student/login");
    },
  );

  dbIt(
    "should send an admin who opens a student page to To grade",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new AdminSession({
          userId: "admin-1",
          email: "admin@example.com",
          school: null,
        }),
      );

      await expect(guard.requireStudentLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/admin/grading");
      expect(mockForbidden).not.toHaveBeenCalled();
    },
  );

  dbIt(
    "should return StudentSession when authenticated as student",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new StudentSession({
          email: "student@example.com",
          userId: "user-1",
          username: "john",
          studentId: "student-1",
          schoolId: TEST_SCHOOL_ID,
        }),
      );

      const session = await guard.requireStudentLogin();

      expect(session.role).toBe("student");
      expect(session.studentId).toBe("student-1");
      expect(session.username).toBe("john");
    },
  );
});

describe("PageGuard sign-in redirects keep the requested page", () => {
  dbIt(
    "sends a signed-out student to the student sign-in with the page they asked for",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(null);
      mockGetRequestedPath.mockResolvedValue("/student/courses/c1?from=home");

      await expect(guard.requireStudentLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith(
        "/student/login?next=%2Fstudent%2Fcourses%2Fc1%3Ffrom%3Dhome",
      );
    },
  );

  dbIt(
    "sends a signed-out teacher to the teacher sign-in with the page they asked for",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(null);
      mockGetRequestedPath.mockResolvedValue("/admin/courses/c1");

      await expect(guard.requireAdminLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith(
        "/admin/login?next=%2Fadmin%2Fcourses%2Fc1",
      );
    },
  );

  dbIt("drops a requested page outside the role's own area", async ({ db }) => {
    const guard = guardFor(db);
    mockGetSession.mockResolvedValue(null);
    mockGetRequestedPath.mockResolvedValue("//evil.com");

    await expect(guard.requireAdminLogin()).rejects.toThrow("REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/admin/login");
  });
});

describe("PageGuard.requireAdminLogin", () => {
  dbIt(
    "should redirect to /admin/login when no session exists",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(null);

      await expect(guard.requireAdminLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/admin/login");
    },
  );

  dbIt(
    "should send a student who opens a teacher page to their dashboard",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new StudentSession({
          email: "student@example.com",
          userId: "user-1",
          username: "john",
          studentId: "student-1",
          schoolId: TEST_SCHOOL_ID,
        }),
      );

      await expect(guard.requireAdminLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/student/dashboard");
      expect(mockForbidden).not.toHaveBeenCalled();
    },
  );

  // No school required (Tier 1) — unlike requireSchoolAdmin below, a
  // zero-membership admin still gets a session back here.
  dbIt("should return AdminSession with no school required", async ({ db }) => {
    const guard = guardFor(db);
    mockGetSession.mockResolvedValue(
      new AdminSession({
        userId: "admin-1",
        email: "admin@example.com",
        school: null,
      }),
    );

    const session = await guard.requireAdminLogin();

    expect(session.role).toBe("admin");
    expect(session.email).toBe("admin@example.com");
  });
});

describe("PageGuard.requireRoleManagerLogin", () => {
  dbIt(
    "should redirect to /admin/login when no session exists",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(null);

      await expect(guard.requireRoleManagerLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/admin/login");
    },
  );

  dbIt(
    "should send a student who opens a role-manager page to their dashboard",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new StudentSession({
          email: "student@example.com",
          userId: "user-1",
          username: "john",
          studentId: "student-1",
          schoolId: TEST_SCHOOL_ID,
        }),
      );

      await expect(guard.requireRoleManagerLogin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/student/dashboard");
      expect(mockForbidden).not.toHaveBeenCalled();
    },
  );

  // D24's whole point: a recorded Admin role is NOT enough on its own to
  // reach the screen that hands out admin access — the email must also be
  // an owner. Without this test, deleting the isAdminEmail check (or
  // dropping its `await`) leaves every other guard test green.
  dbIt(
    "should call forbidden when session role is admin but the email is not an owner",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new AdminSession({
          userId: "admin-1",
          email: "not-an-owner@example.com",
          school: null,
        }),
      );
      mockIsAdminEmail.mockResolvedValue(false);

      await expect(guard.requireRoleManagerLogin()).rejects.toThrow(
        "FORBIDDEN",
      );
      expect(mockForbidden).toHaveBeenCalled();
      expect(mockIsAdminEmail).toHaveBeenCalledWith("not-an-owner@example.com");
    },
  );

  dbIt(
    "should return AdminSession when authenticated as an admin who is also an owner, with no school required",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new AdminSession({
          userId: "owner-1",
          email: "owner@example.com",
          school: null,
        }),
      );
      mockIsAdminEmail.mockResolvedValue(true);

      const session = await guard.requireRoleManagerLogin();

      expect(session.role).toBe("admin");
      expect(session.email).toBe("owner@example.com");
      expect(mockForbidden).not.toHaveBeenCalled();
    },
  );
});

/**
 * Feature: a school-scoped page guard fails closed without a school
 * As the LMS system
 * I want requireSchoolAdmin to redirect a zero-membership admin to
 * /admin/no-school instead of returning a session
 * So that no school-scoped page can ever render for someone with no school
 */
describe("PageGuard.requireSchoolAdmin", () => {
  dbIt(
    "should redirect to /admin/login when no session exists",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(null);

      await expect(guard.requireSchoolAdmin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/admin/login");
    },
  );

  dbIt(
    "should send a student who opens a school-admin page to their dashboard",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new StudentSession({
          email: "student@example.com",
          userId: "user-1",
          username: "john",
          studentId: "student-1",
          schoolId: TEST_SCHOOL_ID,
        }),
      );

      await expect(guard.requireSchoolAdmin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/student/dashboard");
      expect(mockForbidden).not.toHaveBeenCalled();
    },
  );

  dbIt(
    "should redirect to /admin/no-school when the admin has no active school",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new AdminSession({
          userId: "admin-1",
          email: "admin@example.com",
          school: null,
        }),
      );

      await expect(guard.requireSchoolAdmin()).rejects.toThrow("REDIRECT");
      expect(mockRedirect).toHaveBeenCalledWith("/admin/no-school");
    },
  );

  dbIt(
    "should return a SchoolAdminSession when the admin has an active school",
    async ({ db }) => {
      const guard = guardFor(db);
      mockGetSession.mockResolvedValue(
        new AdminSession({
          userId: "admin-1",
          email: "admin@example.com",
          school: { id: "school-1", name: "Acme School" },
        }),
      );

      const session = await guard.requireSchoolAdmin();

      expect(session.school.id).toBe("school-1");
      expect(mockRedirect).not.toHaveBeenCalled();
    },
  );
});

describe("PageGuard.requireEnrollment", () => {
  dbIt(
    "should call forbidden when student is not enrolled in the course",
    async ({ db }) => {
      const guard = guardFor(db);

      await expect(
        guard.requireEnrollment(enrolledStudentSession, "course-1"),
      ).rejects.toThrow("FORBIDDEN");
      expect(mockForbidden).toHaveBeenCalled();
    },
  );

  dbIt("should pass through when student is enrolled", async ({ db }) => {
    await insertRawCourses(db, ["course-1"]);
    await insertRawStudents(db, ["student-1"]);
    await new EnrollmentService(db, TEST_SCHOOL_ID).enrollStudent(
      "course-1",
      "student-1",
      "admin-1",
    );
    const guard = guardFor(db);

    await guard.requireEnrollment(enrolledStudentSession, "course-1");

    expect(mockForbidden).not.toHaveBeenCalled();
  });
});
