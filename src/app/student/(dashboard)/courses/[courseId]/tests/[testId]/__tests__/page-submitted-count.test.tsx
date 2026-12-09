// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { addTest, seedStudentInCourse } from "src/tests/student-home-seed";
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

beforeEach(async () => {
  vi.clearAllMocks();
  await setupTestDb();
});

afterEach(async () => {
  await teardownTestDb();
});

/** Signs the seeded student in for the page's own session guard too. */
function mockStudentSession(studentId: string) {
  const session = new StudentSession({
    email: "student@example.com",
    userId: "auth-1",
    username: "student-1",
    studentId,
    schoolId: TEST_SCHOOL_ID,
  });
  signInAs(session);
  mockRequireStudentSession.mockResolvedValue(session);
}

/**
 * Feature: the waiting page counts only live questions
 * As a student who just handed in
 * I want "n of m answered" to be about the questions that are still on the test
 * So that the count never claims more than I can see
 */
describe("Feature: the waiting page counts answered questions among the live ones", () => {
  it("reads '1 of 2 answered' when the student answered one of two questions", async () => {
    // Given a handed-in test with two questions, one answered
    const { services, student, course } = await seedStudentInCourse();
    mockStudentSession(student.id);
    const added = await addTest(services, course.id, "Two parts", {
      questions: 2,
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "mine" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);

    // When the student opens the test
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({
          courseId: course.id,
          testId: added.test.id,
        }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Then the notice counts one answered of two
    expect(
      screen.getByText(/Submitted today · 1 of 2 answered\./),
    ).toBeInTheDocument();
  });

  it("does not count an answer to a question the teacher deleted, nor the deleted question itself", async () => {
    // Given a handed-in test whose answered third question was deleted afterwards
    const { services, student, course } = await seedStudentInCourse();
    mockStudentSession(student.id);
    const added = await addTest(services, course.id, "Three parts", {
      questions: 3,
    });
    for (const question of [added.questions[0], added.questions[2]]) {
      await services.answerService.submitAnswer({
        testId: added.test.id,
        questionId: question.id,
        studentId: student.id,
        answer: { type: "free_text", text: "mine" },
      });
    }
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.questionService.deleteQuestion(
      added.test.id,
      added.questions[2].id,
      "admin-1",
    );

    // When the student opens the test
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({
          courseId: course.id,
          testId: added.test.id,
        }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Then two live questions remain and one of them is answered
    expect(
      screen.getByText(/Submitted today · 1 of 2 answered\./),
    ).toBeInTheDocument();
  });
});
