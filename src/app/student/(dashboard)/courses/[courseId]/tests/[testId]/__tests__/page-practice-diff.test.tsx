// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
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

// Same convention as diff-viewer.test.tsx / page-answer-reveal-mode.test.tsx:
// assert the diff library's props, never its DOM.
const { diffProps } = vi.hoisted(() => ({ diffProps: vi.fn() }));

vi.mock("react-diff-viewer-continued", () => ({
  default: (props: {
    oldValue: string;
    newValue: string;
    rightTitle?: string;
  }) => {
    diffProps(props);
    return null;
  },
}));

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

function mockStudentSession(studentId: string) {
  const session = new StudentSession({
    email: "student@example.com",
    userId: `auth-${studentId}`,
    username: `u-${studentId}`,
    studentId,
    schoolId: TEST_SCHOOL_ID,
  });
  signInAs(session);
  mockRequireStudentSession.mockResolvedValue(session);
}

describe("Feature: Student test page — practice-mode diff reveal (free_text)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lines the student's practice attempt up against the model answer when the test's answer reveal mode is diff", async () => {
    const STUDENT_TEXT = "My practice attempt.";
    const REFERENCE_ANSWER = "The authored model answer.";

    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Practice diff test",
      description: "",
      createdBy: "admin-1",
      isPractice: true,
      answerRevealMode: "diff",
    });
    const question = await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Explain something.",
      createdBy: "admin-1",
      type: "free_text",
      referenceAnswer: REFERENCE_ANSWER,
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "u1",
      name: "Stu",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin-1",
    );

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: STUDENT_TEXT },
    });

    mockStudentSession(student.id);
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // The comparison was built with the student's attempt against the model
    // answer, labeled "Model answer" on the right (not the graded view's
    // "Correct Solution").
    expect(diffProps).toHaveBeenCalledWith(
      expect.objectContaining({
        oldValue: STUDENT_TEXT,
        newValue: REFERENCE_ANSWER,
        rightTitle: "Model answer",
      }),
    );
    // The plain model-answer text block was not used instead (it's swallowed
    // inside the mocked DiffViewer, which renders null).
    expect(screen.queryByText(REFERENCE_ANSWER)).toBeNull();
  });

  it("shows the green Model answer box instead of a diff when the student's attempt equals the model answer", async () => {
    const MODEL_ANSWER = "The authored model answer.";

    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Practice diff test",
      description: "",
      createdBy: "admin-1",
      isPractice: true,
      answerRevealMode: "diff",
    });
    const question = await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Explain something.",
      createdBy: "admin-1",
      type: "free_text",
      referenceAnswer: MODEL_ANSWER,
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "u1",
      name: "Stu",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin-1",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: MODEL_ANSWER },
    });

    mockStudentSession(student.id);
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Identical text gives nothing to compare, so no diff is built.
    expect(diffProps).not.toHaveBeenCalled();
    const region = screen.getByRole("region", {
      name: "Answer for question 1",
    });
    expect(within(region).getByText("Model answer")).toBeInTheDocument();
    expect(within(region).getByText(MODEL_ANSWER)).toBeInTheDocument();
  });
});
