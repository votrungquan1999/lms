import { revalidatePath } from "next/cache";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

const requireAdminSession = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireAdminSession })),
}));

import { SignedOutError } from "src/lib/signed-out";
import { TEST_SCHOOL } from "src/tests/create-test-db";
import {
  addStudentsToCourseAction,
  createTestAction,
  disableInviteLinkAction,
  getInviteLinkAction,
  regenerateInviteLinkAction,
  setEnrollmentsAction,
} from "../actions";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeEach(async () => {
  await setupTestDb();
  requireAdminSession.mockResolvedValue({
    userId: "admin-1",
    role: "admin",
    school: TEST_SCHOOL,
  });
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/**
 * Feature: an admin gets a shareable join link for a course
 * As an admin
 * I want a join link for my course
 * So that I can share it with prospective students
 */
describe("Feature: an admin gets a shareable join link for a course", () => {
  it("mints a token on first request and returns the same one on request again", async () => {
    // Given a course with no invite token yet
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When the admin asks for the join link
    const first = await getInviteLinkAction(null, formData);

    // Then a real token is minted and persisted
    expect(first.success).toBe(true);
    const persisted = await courseService.getCourse(course.id);
    expect(persisted?.inviteToken).toMatch(UUID_PATTERN);

    // When the admin asks again
    const second = await getInviteLinkAction(null, formData);

    // Then the SAME token comes back — one static token per course (D2)
    expect(second.success).toBe(true);
    const persistedAgain = await courseService.getCourse(course.id);
    expect(persistedAgain?.inviteToken).toBe(persisted?.inviteToken);
  });

  it("rejects a non-admin caller and mints no token", async () => {
    // Given a course with no invite token yet
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When a non-admin caller asks for the join link
    requireAdminSession.mockRejectedValueOnce(new Error("not admin"));
    const result = await getInviteLinkAction(null, formData);

    // Then it is rejected and no token is ever stored
    expect(result.success).toBe(false);
    const persisted = await courseService.getCourse(course.id);
    expect(persisted?.inviteToken).toBeNull();
  });

  it("revalidates the course page after minting a token", async () => {
    // Given a course with no invite token yet
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When the admin asks for the join link
    await getInviteLinkAction(null, formData);

    // Then the course page is revalidated so the new link actually shows
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${course.id}`);
  });
});

/**
 * Feature: an admin issues a fresh join link, and the previous one stops working
 * As an admin
 * I want to replace a course's join link
 * So that anyone still holding the old link can no longer use it
 */
describe("Feature: an admin issues a fresh join link, and the previous one stops working", () => {
  it("replaces the stored token with a new one, discarding the old", async () => {
    // Given a course with an existing join link
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    const oldToken = await courseService.getOrCreateInviteToken(course.id);

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When the admin issues a fresh link
    const result = await regenerateInviteLinkAction(null, formData);

    // Then a new, different token is minted and persisted
    expect(result.success).toBe(true);
    const persisted = await courseService.getCourse(course.id);
    expect(persisted?.inviteToken).toMatch(UUID_PATTERN);
    expect(persisted?.inviteToken).not.toBe(oldToken);
  });

  it("rejects a non-admin caller and leaves the stored token unchanged", async () => {
    // Given a course with an existing join link
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    const oldToken = await courseService.getOrCreateInviteToken(course.id);

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When a non-admin caller attempts to issue a fresh link
    requireAdminSession.mockRejectedValueOnce(new Error("not admin"));
    const result = await regenerateInviteLinkAction(null, formData);

    // Then it is rejected and the old token is still the one stored
    expect(result.success).toBe(false);
    const persisted = await courseService.getCourse(course.id);
    expect(persisted?.inviteToken).toBe(oldToken);
  });

  it("revalidates the course page after issuing a new token", async () => {
    // Given a course with an existing join link
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    await courseService.getOrCreateInviteToken(course.id);

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When the admin issues a fresh link
    await regenerateInviteLinkAction(null, formData);

    // Then the course page is revalidated so the new link actually shows
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${course.id}`);
  });
});

/**
 * Feature: an admin switches a course's join link off entirely
 * As an admin
 * I want to turn off a course's join link
 * So that nobody can use it any more
 */
describe("Feature: an admin switches a course's join link off entirely", () => {
  it("clears the stored token so no link resolves to this course any more", async () => {
    // Given a course with an existing join link
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    await courseService.getOrCreateInviteToken(course.id);

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When the admin turns off the join link
    const result = await disableInviteLinkAction(null, formData);

    // Then the stored token is cleared
    expect(result.success).toBe(true);
    const persisted = await courseService.getCourse(course.id);
    expect(persisted?.inviteToken).toBeNull();
  });

  it("rejects a non-admin caller and leaves the stored token unchanged", async () => {
    // Given a course with an existing join link
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    const token = await courseService.getOrCreateInviteToken(course.id);

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When a non-admin caller attempts to turn off the join link
    requireAdminSession.mockRejectedValueOnce(new Error("not admin"));
    const result = await disableInviteLinkAction(null, formData);

    // Then it is rejected and the token is still active
    expect(result.success).toBe(false);
    const persisted = await courseService.getCourse(course.id);
    expect(persisted?.inviteToken).toBe(token);
  });

  it("revalidates the course page after turning off the join link", async () => {
    // Given a course with an existing join link
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    await courseService.getOrCreateInviteToken(course.id);

    const formData = new FormData();
    formData.set("courseId", course.id);

    // When the admin turns off the join link
    await disableInviteLinkAction(null, formData);

    // Then the course page is revalidated so the dead link stops showing
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/courses/${course.id}`);
  });
});

describe("Feature: Create Test names a blank title as a field error", () => {
  it("returns a title field error, not just the form-wide message", async () => {
    // Given a course to hold the new test
    const { courseService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });

    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.set("title", "   ");
    formData.set("description", "");

    // When the admin submits a whitespace-only title
    const result = await createTestAction(null, formData);

    // Then the error names the title field, not only the banner
    expect(result.success).toBe(false);
    expect(result.fieldErrors?.title).toBe("Test title is required");
  });
});

describe("Feature: Create Test hands back the new test's id", () => {
  it("returns the id of the test it created so the dialog can open it", async () => {
    // Given a course to hold the new test
    const { courseService, testService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.set("title", "Midterm");
    formData.set("description", "");

    // When the admin creates the test
    const result = await createTestAction(null, formData);

    // Then the result carries the id of the stored test
    const [stored] = await testService.listTests(course.id);
    expect(result.success).toBe(true);
    expect(result.testId).toBe(stored.id);
  });

  it("holds correct answers back on a test made in the app", async () => {
    // Given a course to hold the new test
    const { courseService, testService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.set("title", "Midterm");
    formData.set("description", "");

    // When the admin creates the test
    await createTestAction(null, formData);

    // Then students do not see correct answers on submit until the teacher turns it on
    const [stored] = await testService.listTests(course.id);
    expect(stored.showCorrectAnswerAfterSubmit).toBe(false);
  });
});

/**
 * Feature: a new test lands in its course's school
 * As a school admin working in one school
 * I want a test I create in my course to belong to my school
 * So that only my school's admins ever see it
 */
describe("Feature: a new test lands in its course's school", () => {
  it("creates the test in the acting admin's school, not the default one", async () => {
    const school = await addTestSchool("School B");
    requireAdminSession.mockResolvedValue({
      userId: "admin-b",
      role: "admin",
      school,
    });
    const course = await getTestServices(school.id).courseService.createCourse({
      title: "Algebra",
      description: "",
      createdBy: "admin-b",
    });
    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.set("title", "Quiz 1");
    formData.set("description", "");

    const result = await createTestAction(null, formData);

    expect(result.success).toBe(true);
    const ownTests = await getTestServices(school.id).testService.listTests(
      course.id,
    );
    expect(ownTests.map((test) => test.title)).toEqual(["Quiz 1"]);
    expect(await getTestServices().testService.listAllTests()).toEqual([]);
  });
});

describe("Feature: saving after the login ended", () => {
  const actionsAndEndings = [
    [setEnrollmentsAction, "change who is in this course"],
    [addStudentsToCourseAction, "add students to this course"],
    [getInviteLinkAction, "get the join link"],
    [regenerateInviteLinkAction, "make a new join link"],
    [disableInviteLinkAction, "turn off the join link"],
    [createTestAction, "create the test"],
  ] as const;

  it.each(actionsAndEndings)(
    "%p answers with the signed-out reply when no one is signed in",
    async (action, ending) => {
      requireAdminSession.mockRejectedValueOnce(new SignedOutError("admin"));

      const call = action as unknown as (
        ...args: unknown[]
      ) => Promise<unknown>;
      const result = await call(null, new FormData());

      expect(result).toMatchObject({
        success: false,
        signedOut: true,
        message: `You were signed out. Sign in again to ${ending}.`,
      });
    },
  );

  it("keeps the plain refusal when the person is signed in but not a teacher", async () => {
    requireAdminSession.mockRejectedValueOnce(
      new Error("Unauthorized: admin access required"),
    );

    const call = setEnrollmentsAction as unknown as (
      ...args: unknown[]
    ) => Promise<unknown>;
    const result = await call(null, new FormData());

    expect(result).toMatchObject({
      success: false,
      message: "Unauthorized: admin access required",
    });
    expect(result).not.toHaveProperty("signedOut");
  });
});

describe("Feature: adding students to a course", () => {
  async function setUp() {
    const { courseService, studentService, enrollmentService } =
      getTestServices();
    const course = await courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin-1",
    });
    const makeStudent = (username: string) =>
      studentService.createStudentDocument({
        authUserId: `auth-${username}`,
        username,
        name: username,
        createdBy: "admin-1",
      });
    return {
      course,
      enrollmentService,
      already: await makeStudent("already.in"),
      newcomer: await makeStudent("newcomer"),
      other: await makeStudent("other.one"),
    };
  }

  it("adds the ticked students and leaves everyone already in the course in place", async () => {
    const { course, enrollmentService, already, newcomer, other } =
      await setUp();
    await enrollmentService.enrollStudent(course.id, already.id, "admin-1");
    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.append("studentIds", newcomer.id);
    formData.append("studentIds", other.id);

    const result = await addStudentsToCourseAction(null, formData);

    expect(result).toEqual({ success: true, message: "Added 2 students." });
    expect(
      (await enrollmentService.listEnrollmentsByCourse(course.id)).sort(),
    ).toEqual([already.id, newcomer.id, other.id].sort());
    expect(revalidatePath).toHaveBeenCalledWith(
      `/admin/courses/${course.id}/students`,
    );
  });

  it("says 'Added 1 student.' for a single student", async () => {
    const { course, newcomer } = await setUp();
    const formData = new FormData();
    formData.set("courseId", course.id);
    formData.append("studentIds", newcomer.id);

    const result = await addStudentsToCourseAction(null, formData);

    expect(result).toEqual({ success: true, message: "Added 1 student." });
  });

  it("refuses an empty pick and enrolls nobody", async () => {
    const { course, enrollmentService } = await setUp();
    const formData = new FormData();
    formData.set("courseId", course.id);

    const result = await addStudentsToCourseAction(null, formData);

    expect(result.success).toBe(false);
    expect(await enrollmentService.listEnrollmentsByCourse(course.id)).toEqual(
      [],
    );
  });
});
