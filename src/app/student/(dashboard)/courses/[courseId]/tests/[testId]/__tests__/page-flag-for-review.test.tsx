// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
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
  for (const title of questionTitles) {
    await s.questionService.addQuestion(test.id, {
      title,
      content: "Answer it.",
      createdBy: "admin",
    });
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
  return { courseId: course.id, testId: test.id };
}

async function openTestPage(courseId: string, testId: string) {
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({}),
  });
  render(ui);
}

describe("Student test page — flag for review", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("flags a question on its card and marks its box, without touching the answered count", async () => {
    // Given a two-question test, nothing answered
    const { courseId, testId } = await seedTest(["First", "Second"]);
    await openTestPage(courseId, testId);
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(
      screen.queryByText(/Flags stay on this device/),
    ).not.toBeInTheDocument();
    expect(within(bar).getByText("Flagged")).toBeInTheDocument();

    // When the student flags the first question
    const [firstFlag] = screen.getAllByRole("button", {
      name: "Flag for review",
    });
    await userEvent.click(firstFlag);

    // Then its button reads Flagged and is pressed
    expect(screen.getByRole("button", { name: "Flagged" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // And the card says who sees flags, once
    expect(screen.getAllByText(/Flags stay on this device/)).toHaveLength(1);

    // And only box 1 says flagged
    expect(
      within(bar).getByRole("link", {
        name: /^Question 1, not answered, flagged/,
      }),
    ).toBeInTheDocument();
    expect(
      within(bar).getByRole("link", { name: /^Question 2, not answered$/ }),
    ).toBeInTheDocument();

    // And the answered count is unchanged
    expect(within(bar).getByRole("status")).toHaveTextContent("0 / 2 answered");

    // When the student flags it again, the flag is gone
    await userEvent.click(screen.getByRole("button", { name: "Flagged" }));
    expect(
      screen.queryByRole("button", { name: "Flagged" }),
    ).not.toBeInTheDocument();
    expect(
      within(bar).queryByRole("link", { name: /flagged/ }),
    ).not.toBeInTheDocument();
  });
});
