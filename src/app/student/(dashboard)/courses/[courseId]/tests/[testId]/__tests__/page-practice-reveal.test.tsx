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

// Same auth-singleton mock plumbing as page.test.tsx.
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

/**
 * Seeds a course + test + 1 free_text question + 1 enrolled student.
 * `isPractice` omitted from `opts` means the key is omitted from the
 * `createTest` call entirely (proves the Step-1 default, not just an
 * explicit `false`).
 */
async function seedPracticeFreeTextScenario(opts: {
  isPractice?: boolean;
  referenceAnswer?: string;
  explanation?: string;
}) {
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
    ...(opts.isPractice !== undefined ? { isPractice: opts.isPractice } : {}),
  });
  const question = await services.questionService.addQuestion(test.id, {
    title: "Q1",
    content: "Explain photosynthesis",
    createdBy: "admin",
    type: "free_text",
    referenceAnswer: opts.referenceAnswer,
    explanation: opts.explanation,
  });
  const student = await services.studentService.createStudentDocument({
    authUserId: "auth-1",
    username: "u1",
    name: "Stu",
    createdBy: "admin",
  });
  await services.enrollmentService.enrollStudent(
    course.id,
    student.id,
    "admin",
  );
  return { services, course, test, question, student };
}

describe("Feature: Student test page — practice-mode reveal (free_text)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("reveals the referenceAnswer and explanation after the student answers a practice free_text question", async () => {
    const REFERENCE_ANSWER =
      "Photosynthesis converts light into chemical energy.";
    const EXPLANATION = "Focus on the role of chlorophyll.";
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({
        isPractice: true,
        referenceAnswer: REFERENCE_ANSWER,
        explanation: EXPLANATION,
      });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    expect(screen.getByText(REFERENCE_ANSWER)).toBeInTheDocument();
    expect(screen.getByText(EXPLANATION)).toBeInTheDocument();
  });

  it("reveals the model answer only for the specific free_text question the student answered, not an unanswered sibling question", async () => {
    const ANSWERED_REFERENCE = "Answered question's model answer.";
    const UNANSWERED_REFERENCE = "Unanswered question's model answer.";
    const {
      services,
      course,
      test,
      question: answeredQuestion,
      student,
    } = await seedPracticeFreeTextScenario({
      isPractice: true,
      referenceAnswer: ANSWERED_REFERENCE,
    });
    await services.questionService.addQuestion(test.id, {
      title: "Q2",
      content: "Explain something else",
      createdBy: "admin",
      type: "free_text",
      referenceAnswer: UNANSWERED_REFERENCE,
    });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: answeredQuestion.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    // The second question is intentionally left unanswered.

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    expect(screen.getByText(ANSWERED_REFERENCE)).toBeInTheDocument();
    expect(screen.queryByText(UNANSWERED_REFERENCE)).toBeNull();
  });

  it("never reveals the authored model answer in a non-practice test, even after the student has answered (explicit isPractice: false)", async () => {
    const REFERENCE_ANSWER = "Secret model answer for an explicit-false test.";
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({
        isPractice: false,
        referenceAnswer: REFERENCE_ANSWER,
      });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    expect(screen.queryByText(REFERENCE_ANSWER)).toBeNull();
  });

  it("never reveals the authored model answer in a test created with isPractice omitted (default non-practice), even after the student has answered", async () => {
    const REFERENCE_ANSWER = "Secret model answer for a default-omitted test.";
    // `isPractice` deliberately absent from opts, so it's omitted from the
    // createTest call entirely — proves the Step-1 default is closed here,
    // not just an explicit `isPractice: false`.
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({
        referenceAnswer: REFERENCE_ANSWER,
      });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    expect(screen.queryByText(REFERENCE_ANSWER)).toBeNull();
  });

  it("R4 partial reveal: renders only the authored field (model answer) and omits the Explanation label when no explanation is authored", async () => {
    const REFERENCE_ANSWER = "Only the model answer is authored here.";
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({
        isPractice: true,
        referenceAnswer: REFERENCE_ANSWER,
        // explanation deliberately omitted
      });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // The region shows the model answer; the Explanation box is absent.
    const region = screen.getByRole("region", {
      name: "Answer for question 1",
    });
    expect(
      within(region).getByText("Compare with the model answer"),
    ).toBeInTheDocument();
    expect(within(region).getByText("Model answer")).toBeInTheDocument();
    expect(within(region).getByText(REFERENCE_ANSWER)).toBeInTheDocument();
    expect(within(region).getByText("Attempt 1")).toBeInTheDocument();
    expect(within(region).queryByText("Explanation")).toBeNull();
  });

  it("R4 no-card: renders no answer region at all when the answered free_text question has neither a model answer nor an explanation authored", async () => {
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({
        isPractice: true,
        // neither referenceAnswer nor explanation authored
      });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Answered, practice, but nothing to reveal → no answer region at all.
    expect(
      screen.queryByRole("region", { name: "Answer for question 1" }),
    ).toBeNull();
  });

  const PRACTICE_NOTICE =
    "Practice test: no grades. When you submit an answer, the right answer and its explanation show under it. Press Edit answer to change it and try again.";

  it("explains the practice rules above the questions of an answerable practice test", async () => {
    const { course, test, student } = await seedPracticeFreeTextScenario({
      isPractice: true,
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText(PRACTICE_NOTICE)).toBeInTheDocument();
  });

  it("shows no practice notice on a normal test", async () => {
    const { course, test, student } = await seedPracticeFreeTextScenario({
      isPractice: false,
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.queryByText(/Practice test: no grades/)).toBeNull();
  });

  it("shows the practice model answer in the code style", async () => {
    const REFERENCE_ANSWER = "def f():\n    return 1";
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({
        isPractice: true,
        referenceAnswer: REFERENCE_ANSWER,
      });
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: REFERENCE_ANSWER },
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    const modelAnswer = within(
      screen.getByRole("region", { name: "Answer for question 1" }),
    ).getByText(/def f\(\):/);
    expect(modelAnswer.style.fontFamily).toContain("JetBrains Mono");
    expect(modelAnswer).toHaveClass("whitespace-pre");
  });
});

describe("Feature: Student test page — skipped question on a handed-in practice test", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows a skipped written question as Not answered, with no score line", async () => {
    const { services, course, test, student } =
      await seedPracticeFreeTextScenario({ isPractice: true });
    await services.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText("Not answered")).toBeInTheDocument();
    expect(screen.queryByText("No answer — 0")).toBeNull();
  });

  it("shows the explanation, but not the model answer, under a skipped written question once the test is graded", async () => {
    const { services, course, test, question, student } =
      await seedPracticeFreeTextScenario({ isPractice: true });
    await services.questionService.addQuestion(test.id, {
      title: "Q2",
      content: "Skipped question",
      createdBy: "admin",
      type: "free_text",
      referenceAnswer: "Light becomes chemical energy.",
      explanation: "Focus on the role of chlorophyll.",
    });
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      score: 80,
      feedback: "Good",
      gradedBy: "admin",
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText("Not answered")).toBeInTheDocument();
    expect(
      screen.getByText("Focus on the role of chlorophyll."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Light becomes chemical energy.")).toBeNull();
  });

  it("shows the explanation, but not the model answer, under a skipped written question on a handed-in practice test nobody has graded", async () => {
    const { services, course, test, student } =
      await seedPracticeFreeTextScenario({
        isPractice: true,
        referenceAnswer: "Light becomes chemical energy.",
        explanation: "Focus on the role of chlorophyll.",
      });
    await services.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText("Not answered")).toBeInTheDocument();
    expect(
      screen.getByText("Focus on the role of chlorophyll."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Light becomes chemical energy.")).toBeNull();
  });

  it("shows a skipped choice question as Not answered with every option unselected and no answer key", async () => {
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
      isPractice: true,
    });
    await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Pick one",
      createdBy: "admin",
      type: "single_select",
      options: [
        { text: "Option right", isCorrect: true },
        { text: "Option wrong", isCorrect: false },
      ],
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "u1",
      name: "Stu",
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin",
    );
    await services.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText("Not answered")).toBeInTheDocument();
    expect(screen.getByText("Option right")).toBeInTheDocument();
    expect(screen.getByText("Option wrong")).toBeInTheDocument();
    expect(screen.queryByText("Correct answer")).toBeNull();
    expect(screen.queryByText(/^Your answer( ·.*)?$/)).toBeNull();
    // And the options are two-column tiles like an answered question's
    const list = screen.getByText("Option right").closest("ul");
    expect(list).toHaveClass("md:grid-cols-2");
    expect(screen.getByText("Option right").closest("li")).toHaveClass(
      "rounded-[10px]",
    );
  });
});
