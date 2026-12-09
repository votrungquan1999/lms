// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AiClient, AiGradeBatchInput } from "src/lib/ai/ai-client";
import { TEST_SCHOOL } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GradingPage from "../../courses/[courseId]/tests/[testId]/grading/page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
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
    requireAdminSession: vi
      .fn()
      .mockResolvedValue({ userId: "admin-1", school: TEST_SCHOOL }),
  }),
}));

describe("Feature: Grade with AI button visibility on the admin grading page", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("should offer a Grade with AI button on the Submitted student card, a disabled one on the Graded card, and neither it nor a More menu on NotStarted and InProgress cards", async () => {
    // Given: a single test with 4 students, one in each TestStatus
    const services = getTestServices();

    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
      showGradeAfterSubmit: false,
    });
    // Two free-text questions: InProgress (one answer, no submit) vs
    // Submitted (both answers plus the explicit submit).
    const q1 = await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Explain",
      createdBy: "admin",
      type: "free_text",
    });
    const q2 = await services.questionService.addQuestion(test.id, {
      title: "Q2",
      content: "Explain again",
      createdBy: "admin",
      type: "free_text",
    });

    // Student 1 — NotStarted (no answers, no submission).
    const notStartedStudent =
      await services.studentService.createStudentDocument({
        authUserId: "auth-notstarted",
        username: "notstarted-user",
        name: "NotStarted Nina",
        createdBy: "admin",
      });
    await services.enrollmentService.enrollStudent(
      course.id,
      notStartedStudent.id,
      "admin",
    );

    // Student 2 — InProgress (one answer, no submit).
    const inProgressStudent =
      await services.studentService.createStudentDocument({
        authUserId: "auth-inprogress",
        username: "inprogress-user",
        name: "InProgress Iggy",
        createdBy: "admin",
      });
    await services.enrollmentService.enrollStudent(
      course.id,
      inProgressStudent.id,
      "admin",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q1.id,
      studentId: inProgressStudent.id,
      answer: { type: "free_text", text: "partial answer" },
    });

    // Student 3 — Submitted (both answers + explicit submit, no grades).
    const submittedStudent =
      await services.studentService.createStudentDocument({
        authUserId: "auth-submitted",
        username: "submitted-user",
        name: "Submitted Sam",
        createdBy: "admin",
      });
    await services.enrollmentService.enrollStudent(
      course.id,
      submittedStudent.id,
      "admin",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q1.id,
      studentId: submittedStudent.id,
      answer: { type: "free_text", text: "ans 1" },
    });
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q2.id,
      studentId: submittedStudent.id,
      answer: { type: "free_text", text: "ans 2" },
    });
    await services.testSubmissionService.submitTest(
      test.id,
      submittedStudent.id,
    );

    // Student 4 — Graded (both questions graded).
    const gradedStudent = await services.studentService.createStudentDocument({
      authUserId: "auth-graded",
      username: "graded-user",
      name: "Graded Greg",
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      gradedStudent.id,
      "admin",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q1.id,
      studentId: gradedStudent.id,
      answer: { type: "free_text", text: "g1" },
    });
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q2.id,
      studentId: gradedStudent.id,
      answer: { type: "free_text", text: "g2" },
    });
    await services.testSubmissionService.submitTest(test.id, gradedStudent.id);
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: q1.id,
      studentId: gradedStudent.id,
      score: 100,
      feedback: "ok",
      gradedBy: "admin",
    });
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: q2.id,
      studentId: gradedStudent.id,
      score: 100,
      feedback: "ok",
      gradedBy: "admin",
    });

    // When + Then: each student is focused via ?studentId=, the detail pane
    // shows only that student, and the Grade with AI button is enabled iff
    // their status is Submitted.
    const renderForStudent = async (studentId: string) => {
      cleanup();
      const ui = await GradingPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({ studentId }),
      });
      render(ui);
    };

    await renderForStudent(submittedStudent.id);
    const submittedCard = await screen.findByTestId(
      `student-card-${submittedStudent.id}`,
    );
    // The button sits beside More; the More menu holds no first-round AI item.
    expect(
      within(submittedCard).getByRole("button", { name: "Grade with AI" }),
    ).toBeEnabled();
    expect(within(submittedCard).queryByText("Already graded")).toBeNull();

    for (const [studentId, name] of [
      [notStartedStudent.id, "not started"],
      [inProgressStudent.id, "in progress"],
    ] as const) {
      await renderForStudent(studentId);
      const card = screen.getByTestId(`student-card-${studentId}`);
      expect(
        within(card).queryByRole("button", { name: /more/i }),
        `${name} student has no More menu`,
      ).toBeNull();
    }

    // A Graded student keeps the button, disabled, with the reason beside it,
    // and More offers their release, not Grade with AI.
    await renderForStudent(gradedStudent.id);
    const gradedCard = screen.getByTestId(`student-card-${gradedStudent.id}`);
    expect(
      within(gradedCard).getByRole("button", { name: "Grade with AI" }),
    ).toBeDisabled();
    expect(within(gradedCard).getByText("Already graded")).toBeInTheDocument();
    expect(
      within(gradedCard).getByRole("button", { name: "Grade with AI" }),
    ).toHaveAccessibleDescription("Already graded");
    await userEvent.click(
      within(gradedCard).getByRole("button", { name: /more/i }),
    );
    expect(
      await screen.findByRole("menuitem", { name: /release to graded greg/i }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("menuitem", { name: /grade with ai/i }),
    ).toBeNull();
  });
});

/** Grades every question 80, so a first AI round can be stored through the service. */
const stubAiClient: AiClient = {
  async gradeFreeTextBatch(items: AiGradeBatchInput[]) {
    return items.map((item) => ({
      questionId: item.questionId,
      score: 80,
      feedback: "Good",
    }));
  },
};

describe("Feature: students who already have AI suggestions", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb({ aiClient: stubAiClient });
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  /** One written question, one handed-in student with a finished AI round; `handGraded` also grades it by hand. */
  async function seedStudentWithSuggestion(handGraded: boolean) {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
      showGradeAfterSubmit: false,
    });
    const question = await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Explain",
      createdBy: "admin",
      type: "free_text",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-ai",
      username: "ai-user",
      name: "Ai Ada",
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "an answer" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    await services.aiGradeService.generateForStudent(
      test.id,
      student.id,
      "admin-1",
    );
    if (handGraded) {
      await services.gradeService.gradeQuestion({
        testId: test.id,
        questionId: question.id,
        studentId: student.id,
        score: 70,
        feedback: "Mine",
        gradedBy: "admin",
      });
    }
    cleanup();
    render(
      await GradingPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({ studentId: student.id }),
      }),
    );
    return screen.getByTestId(`student-card-${student.id}`);
  }

  it("shows no Grade with AI button on a Graded student, and no first-round AI item in More", async () => {
    // Given a Graded student whose AI suggestion is already on screen
    const card = await seedStudentWithSuggestion(true);

    // Then there is no Grade with AI button and no reason line beside it
    expect(
      within(card).queryByRole("button", { name: "Grade with AI" }),
    ).toBeNull();
    expect(within(card).queryByText("Already graded")).toBeNull();

    // And the More menu holds no AI item
    await userEvent.click(within(card).getByRole("button", { name: /more/i }));
    expect(await screen.findByRole("menu")).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: /with ai/i })).toBeNull();
  });

  it("offers only Regenerate all with AI… in More to a Submitted student with a suggestion", async () => {
    // Given a Submitted student whose first AI round is done
    const card = await seedStudentWithSuggestion(false);

    // Then there is no Grade with AI button
    expect(
      within(card).queryByRole("button", { name: "Grade with AI" }),
    ).toBeNull();

    // And More holds Regenerate all with AI… and no first-round item
    await userEvent.click(within(card).getByRole("button", { name: /more/i }));
    expect(
      await screen.findByRole("menuitem", { name: "Regenerate all with AI…" }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("menuitem", { name: /^(auto-)?grade with ai/i }),
    ).toBeNull();
  });
});
