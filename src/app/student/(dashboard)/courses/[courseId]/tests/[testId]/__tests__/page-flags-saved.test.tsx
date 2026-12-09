// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentTestDetailPage from "../page";

const mockRequireStudentSession = vi.fn();

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
  cookies: vi.fn(),
}));
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn().mockResolvedValue({
    requireStudentSession: (...args: unknown[]) =>
      mockRequireStudentSession(...args),
  }),
}));

/** Seeds a course, an untimed test with the given questions and one enrolled, signed-in student. */
async function seedTest(questionTitles: string[]) {
  const s = getTestServices();
  const course = await s.courseService.createCourse({
    title: "Algorithms",
    description: "",
    createdBy: "admin",
  });
  const test = await s.testService.createTest(course.id, {
    title: "Midterm",
    description: "",
    createdBy: "admin",
  });
  const questionIds: string[] = [];
  for (const title of questionTitles) {
    const question = await s.questionService.addQuestion(test.id, {
      title,
      content: "Answer it.",
      createdBy: "admin",
    });
    questionIds.push(question.id);
  }
  const student = await s.studentService.createStudentDocument({
    authUserId: "auth-stu",
    username: "stu",
    name: "Stu",
    createdBy: "admin",
  });
  await s.enrollmentService.enrollStudent(course.id, student.id, "admin");
  const session = new StudentSession({
    email: "student@example.com",
    userId: "auth-stu",
    username: "stu",
    studentId: student.id,
    schoolId: TEST_SCHOOL_ID,
  });
  signInAs(session);
  mockRequireStudentSession.mockResolvedValue(session);
  return {
    courseId: course.id,
    testId: test.id,
    studentId: student.id,
    questionIds,
  };
}

async function openTestPage(courseId: string, testId: string) {
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({}),
  });
  render(ui);
}

/** In-memory Storage: Node's own `localStorage` getter hides jsdom's, so the global is undefined here. */
class MemoryStorage {
  private items = new Map<string, string>();
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

describe("Student test page — flags kept on this device", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal("localStorage", new MemoryStorage());
    await setupTestDb();
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await teardownTestDb();
  });

  it("keeps a flag under the student and the test, and shows it again after a reload", async () => {
    // Given a two-question test
    const { courseId, testId, studentId, questionIds } = await seedTest([
      "First",
      "Second",
    ]);
    await openTestPage(courseId, testId);

    // When the student flags the second question
    const flagButtons = screen.getAllByRole("button", {
      name: "Flag for review",
    });
    await userEvent.click(flagButtons[1]);

    // Then the browser holds that question's id under the student and the test
    expect(
      window.localStorage.getItem(`lms.flags.${studentId}.${testId}`),
    ).toBe(JSON.stringify([questionIds[1]]));

    // When the page is opened again (a reload)
    cleanup();
    await openTestPage(courseId, testId);

    // Then the second question is flagged again and the first is not
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Flagged" })).toHaveLength(
        1,
      ),
    );
    expect(screen.getAllByRole("button", { name: /^Flag/ })[1]).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("removes the saved flags once the page shows the test handed in", async () => {
    // Given flags saved for a student whose test is already handed in
    const { courseId, testId, studentId, questionIds } = await seedTest([
      "First",
    ]);
    const key = `lms.flags.${studentId}.${testId}`;
    window.localStorage.setItem(key, JSON.stringify(questionIds));
    await getTestServices().testSubmissionService.submitTest(testId, studentId);

    // When the student opens the test
    await openTestPage(courseId, testId);

    // Then the saved flags are gone
    await waitFor(() => expect(window.localStorage.getItem(key)).toBeNull());
  });

  it("keeps the saved flags while a redo is open, so they come back after a reload", async () => {
    // Given a handed-in test the teacher opened a redo on, with a flag saved during the redo
    const { courseId, testId, studentId, questionIds } = await seedTest([
      "First",
    ]);
    const s = getTestServices();
    await s.testSubmissionService.submitTest(testId, studentId);
    await s.redoRequestService.requestRedo(testId, studentId, "admin");
    const key = `lms.flags.${studentId}.${testId}`;
    window.localStorage.setItem(key, JSON.stringify(questionIds));

    // When the student opens the test
    await openTestPage(courseId, testId);

    // Then the question is still flagged and the flag is still saved
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Flagged" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    expect(window.localStorage.getItem(key)).toBe(JSON.stringify(questionIds));
  });

  it("shows none of a student's flags to the next student who signs in on the same computer", async () => {
    // Given a student who flagged the question on this computer
    const { courseId, testId } = await seedTest(["First"]);
    await openTestPage(courseId, testId);
    await userEvent.click(
      screen.getByRole("button", { name: "Flag for review" }),
    );
    expect(screen.getByRole("button", { name: "Flagged" })).toBeInTheDocument();
    cleanup();

    // When a classmate enrolled in the same course signs in and opens the test
    const s = getTestServices();
    const classmate = await s.studentService.createStudentDocument({
      authUserId: "auth-classmate",
      username: "classmate",
      name: "Classmate",
      createdBy: "admin",
    });
    await s.enrollmentService.enrollStudent(courseId, classmate.id, "admin");
    const session = new StudentSession({
      email: "student@example.com",
      userId: "auth-classmate",
      username: "classmate",
      studentId: classmate.id,
      schoolId: TEST_SCHOOL_ID,
    });
    signInAs(session);
    mockRequireStudentSession.mockResolvedValue(session);
    await openTestPage(courseId, testId);

    // Then nothing is flagged for the classmate
    expect(
      screen.getByRole("button", { name: "Flag for review" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.queryByRole("button", { name: "Flagged" }),
    ).not.toBeInTheDocument();
  });

  it("ignores a saved value it cannot read", async () => {
    // Given an unreadable value under this student's key
    const { courseId, testId, studentId } = await seedTest(["First"]);
    window.localStorage.setItem(
      `lms.flags.${studentId}.${testId}`,
      "{not json",
    );

    // When the student opens the test
    await openTestPage(courseId, testId);

    // Then nothing is flagged and the question can still be flagged
    await userEvent.click(
      screen.getByRole("button", { name: "Flag for review" }),
    );
    expect(screen.getByRole("button", { name: "Flagged" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByRole("button", { name: /^Flag/ })).toHaveLength(1);
  });

  it("keeps a flag for the visit when the browser refuses to store it", async () => {
    // Given a browser whose storage throws on every access
    vi.stubGlobal("localStorage", undefined);
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
    const { courseId, testId } = await seedTest(["First"]);
    await openTestPage(courseId, testId);

    // When the student flags the question
    await userEvent.click(
      screen.getByRole("button", { name: "Flag for review" }),
    );

    // Then the flag still shows
    expect(screen.getByRole("button", { name: "Flagged" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
