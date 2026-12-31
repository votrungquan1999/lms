// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import { GradingRouteKind } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
import { AiGradeJobTrigger } from "src/lib/ai-grade-job-service";
import { formatVietnamDateTime } from "src/lib/format-date";
import { TEST_SCHOOL, TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GradingDetailQuestion } from "../grading-detail-question";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/pending-ai-grading-refresher.ui",
  () => ({ PendingAiGradingRefresher: () => null }),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({
    requireAdminSession: vi
      .fn()
      .mockResolvedValue({ userId: "admin-1", school: TEST_SCHOOL }),
  })),
}));

/** Renders By question for a submitted student whose AI grading job is still pending. */
async function renderWithPendingJob(): Promise<{ jobStartedAt: Date }> {
  const services = getTestServices();
  const course = await services.courseService.createCourse({
    title: "Course",
    description: "",
    createdBy: "admin",
  });
  const created = await services.testService.createTest(course.id, {
    title: "Test",
    description: "",
    createdBy: "admin",
  });
  const question = await services.questionService.addQuestion(created.id, {
    type: "free_text",
    title: "Q1",
    content: "Explain recursion",
    createdBy: "admin",
  });
  const student = await services.studentService.createStudentDocument({
    authUserId: "auth-1",
    username: "stu",
    name: "Stu",
    createdBy: "admin",
  });
  await services.enrollmentService.enrollStudent(
    course.id,
    student.id,
    "admin",
  );
  const answer = await services.answerService.submitAnswer({
    testId: created.id,
    questionId: question.id,
    studentId: student.id,
    answer: { type: "free_text", text: "A function that calls itself." },
  });
  await services.testSubmissionService.submitTest(created.id, student.id);
  const job = await services.aiGradeJobService.create({
    courseId: course.id,
    testId: created.id,
    studentId: student.id,
    questionId: null,
    trigger: AiGradeJobTrigger.AutoGrade,
    runnerJobId: "0123456789abcdef01234567",
    candidates: [{ questionId: question.id, answerId: answer.id }],
    reason: null,
    includeGraded: false,
    byAdminId: "admin-1",
  });

  const test = await services.testService.requireTest(created.id);
  // Loaded here so it reads the mocked services singleton.
  const { readGradingScreen } = await import("src/lib/grading-screen-read");
  render(
    await GradingDetailQuestion({
      test,
      courseId: course.id,
      schoolId: TEST_SCHOOL_ID,
      question,
      student: {
        id: student.id,
        name: student.name,
        username: student.username,
      },
      routeKind: GradingRouteKind.Hub,
      screen: await readGradingScreen(TEST_SCHOOL_ID, test),
    }),
  );
  return { jobStartedAt: job.createdAt };
}

describe("Feature: By question covers the grade panel while AI grades the student", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  it("shows the AI grading overlay with the student's name and start time in the grade panel", async () => {
    // Given a submitted student whose AI grading job is still pending
    const { jobStartedAt } = await renderWithPendingJob();

    // Then the grade panel announces that AI is grading Stu, once, with when it started
    const overlay = within(screen.getByTestId("grade-card")).getByRole(
      "status",
    );
    expect(overlay).toHaveTextContent("AI is grading Stu's answers…");
    expect(overlay).toHaveTextContent(
      `Started ${formatVietnamDateTime(jobStartedAt)}`,
    );
    expect(screen.getAllByTestId("ai-grading-in-progress")).toHaveLength(1);
  });
});
