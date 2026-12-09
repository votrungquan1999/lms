// @vitest-environment jsdom
import { render } from "@testing-library/react";
import type { ComponentProps } from "react";
import type { McAnswerChips } from "src/components/mc-answer-chips";
import type { McOption } from "src/lib/question-service";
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
const capturedChipOptions: McOption[][] = [];

vi.mock("src/components/mc-answer-chips", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("src/components/mc-answer-chips")>();
  return {
    McAnswerChips: (props: ComponentProps<typeof McAnswerChips>) => {
      capturedChipOptions.push(props.options);
      return actual.McAnswerChips(props);
    },
  };
});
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

describe("Feature: handed-in choice answer while grades are not out", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    capturedChipOptions.length = 0;
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("sends the answer card no correct option, so the key cannot be read from the page", async () => {
    // Given a handed-in choice test whose answer key is on but whose grades are not out
    const s = getTestServices();
    const course = await s.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const test = await s.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: true,
    });
    const question = await s.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Pick one",
      createdBy: "admin",
      type: "single_select",
      options: [
        { text: "A (correct)", isCorrect: true },
        { text: "B (wrong)", isCorrect: false },
      ],
    });
    const student = await s.studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "u1",
      name: "Stu",
      createdBy: "admin",
    });
    await s.enrollmentService.enrollStudent(course.id, student.id, "admin");
    const session = new StudentSession({
      email: "student@example.com",
      userId: "auth-u1",
      username: "u1",
      studentId: student.id,
      schoolId: TEST_SCHOOL_ID,
    });
    signInAs(session);
    mockRequireStudentSession.mockResolvedValue(session);
    const wrongPick = (question.options as McOption[])[1];
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongPick.id] },
    });
    await s.testSubmissionService.submitTest(test.id, student.id);

    // When the student opens the test
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Then the card got both options, none marked correct
    expect(capturedChipOptions).toHaveLength(1);
    expect(capturedChipOptions[0]).toHaveLength(2);
    expect(capturedChipOptions[0].map((o) => o.isCorrect)).toEqual([
      false,
      false,
    ]);
  });
});
