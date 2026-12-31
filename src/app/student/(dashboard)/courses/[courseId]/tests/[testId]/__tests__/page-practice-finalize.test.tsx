// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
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

// Same auth-singleton mock plumbing as the other practice-mode test files.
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
 * Seeds a course + practice test + 1 free_text question + 1 enrolled
 * student. No referenceAnswer/explanation authored — this scenario is about
 * the resubmit/finalize interaction loop, not the reveal card content.
 */
async function seedPracticeFreeTextFinalizeScenario() {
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
  const question = await services.questionService.addQuestion(test.id, {
    title: "Q1",
    content: "Explain photosynthesis",
    createdBy: "admin",
    type: "free_text",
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

/**
 * Seeds a course + practice test + 1 single_select MC question + 1 enrolled
 * student, for the MC-inclusive finalize scenario (unblocked by Step 16's
 * `!isPractice` gate on autoGradeTest).
 */
async function seedPracticeMcFinalizeScenario() {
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
  const question = await services.questionService.addQuestion(test.id, {
    title: "Q1",
    content: "Pick one",
    createdBy: "admin",
    type: "single_select",
    options: [
      { text: "A (correct)", isCorrect: true },
      { text: "B (wrong)", isCorrect: false },
    ],
  });
  const [correctOption, wrongOption] = question.options as McOption[];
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
  return {
    services,
    course,
    test,
    question,
    correctOption,
    wrongOption,
    student,
  };
}

describe("Feature: Student test page — practice revise/resubmit coexists with whole-test finalize", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lets the student resubmit a different free_text answer before finalizing, with the whole-test Submit still available", async () => {
    const { services, course, test, question, student } =
      await seedPracticeFreeTextFinalizeScenario();

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "first answer" },
    });
    // Revise — a genuinely different answer (an identical resubmit throws).
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "second, revised answer" },
    });

    const latest = await services.answerService.getLatestAnswers(
      test.id,
      student.id,
    );
    expect(latest).toHaveLength(1);
    expect(latest[0].answer).toEqual({
      type: "free_text",
      text: "second, revised answer",
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Whole-test finalize remains available (D4) — resubmitting doesn't
    // consume or hide the Submit control.
    expect(
      within(
        screen.getByRole("navigation", { name: "Question navigator" }),
      ).getByRole("button", { name: "Submit test" }),
    ).toBeInTheDocument();
  });

  it("locks further editing once the practice test is finalized, same as a normal test", async () => {
    const { services, course, test, question, student } =
      await seedPracticeFreeTextFinalizeScenario();

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // canAnswer flips false post-finalize — no whole-test Submit control and
    // no "Edit answer" retry affordance should render.
    expect(screen.queryByRole("button", { name: "Submit test" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit answer" })).toBeNull();
  });

  it("says a handed-in practice test is not graded, with no teacher-grading or Recent results words", async () => {
    // Given a practice test the student answered and handed in
    const { services, course, test, question, student } =
      await seedPracticeFreeTextFinalizeScenario();
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    // When the student opens the test page
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then it reads as a submitted practice test that is not graded
    expect(
      screen.queryByRole("heading", {
        name: "Your practice test is submitted",
      }),
    ).toBeNull();
    expect(
      screen.getByText("Submitted today · 1 of 1 answered."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Go to My courses" })).toBeNull();
    expect(screen.getByText("Practice")).toBeInTheDocument();
    // And never says it waits for grades, promises a teacher's grade or a place in Recent results
    expect(screen.queryByText(/waiting for grades/i)).toBeNull();
    expect(screen.queryByText(/your teacher is grading it/i)).toBeNull();
    // And a handed-in practice test has no pinned bar and no way back through it
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Back to course" })).toBeNull();
    expect(screen.queryByText("Recent results")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Your test is submitted" }),
    ).toBeNull();
  });

  it("finalizing a practice test with an MC question creates no grade, and the reveal card (not a grade badge) is shown post-finalize", async () => {
    const {
      services,
      course,
      test,
      question,
      correctOption,
      wrongOption,
      student,
    } = await seedPracticeMcFinalizeScenario();

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongOption.id] },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);

    const grades = await services.gradeService.getGrades(test.id, student.id);
    expect(grades).toHaveLength(0);

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // The marked answer region is still shown (card branch, not GradedQuestion) …
    expect(
      within(
        screen.getByRole("region", { name: "Answer for question 1" }),
      ).getByTestId(`mc-option-${correctOption.id}`),
    ).toBeInTheDocument();
    // … and no numeric score badge (GradedQuestion's "N / 100") ever renders,
    // since no Grade doc was ever created (D2/D9).
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
  });

  it("shows the finalized practice answer as one marked view, with the right option tagged and no second 'Your Answer' box", async () => {
    const {
      services,
      course,
      test,
      question,
      correctOption,
      wrongOption,
      student,
    } = await seedPracticeMcFinalizeScenario();

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongOption.id] },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    const region = screen.getByRole("region", {
      name: "Answer for question 1",
    });
    expect(
      within(region).getByTestId(`mc-option-${wrongOption.id}`),
    ).toHaveAttribute("data-state", "selected-wrong");
    expect(
      within(region).getByTestId(`mc-option-${correctOption.id}`),
    ).toHaveAttribute("data-state", "missed-correct");
    expect(screen.queryByText("Your Answer:")).toBeNull();
  });

  it("shows the handed-in written answer in the code style", async () => {
    const { services, course, test, question, student } =
      await seedPracticeFreeTextFinalizeScenario();
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "def f():\n    return 1" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    const answer = within(
      screen.getByText("Your Answer:").closest("div") as HTMLElement,
    ).getByText(/def f\(\):/);
    expect(answer.style.fontFamily).toContain("JetBrains Mono");
    expect(answer).toHaveClass("whitespace-pre");
  });
});
