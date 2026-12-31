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

/**
 * Configures the auth mock to return a student session for the given id.
 */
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

describe("Feature: Student sees grades and average for a submitted test with one blank free-text question once the answered question is graded", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("renders the per-question grade chip and the average score (not hidden behind the submitted notice) when a 2-question submitted test has one blank free-text question and the teacher graded the answered one", async () => {
    // Given: a 2-question test (`showGradeAfterSubmit: true` to open the
    // visibility gate cleanly — this isolates the test from the
    // orthogonal grade-release logic). The student answered Q1 only,
    // explicitly submitted, and the teacher graded Q1=80.
    const services = getTestServices();

    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test with one blank",
      description: "",
      createdBy: "admin-1",
      showGradeAfterSubmit: true,
    });
    const q1 = await services.questionService.addQuestion(test.id, {
      title: "Answered question",
      content: "Please answer.",
      createdBy: "admin-1",
      type: "free_text",
    });
    await services.questionService.addQuestion(test.id, {
      title: "Skipped question",
      content: "Optional.",
      createdBy: "admin-1",
      type: "free_text",
    });

    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-stu",
      username: "stu",
      name: "Stu Dent",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin-1",
    );

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q1.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    // Q2 deliberately left blank — no submitAnswer call.
    await services.testSubmissionService.submitTest(test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: q1.id,
      studentId: student.id,
      score: 80,
      feedback: "Good",
      gradedBy: "admin-1",
    });

    // When: the student opens the test page.
    mockStudentSession(student.id);
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then: the grade chip for the answered question is visible AND the
    // score card is rendered — proving the page reached the
    // Graded branch end-to-end through the corrected services.
    expect(screen.getByText(/80\s*\/\s*100/)).toBeInTheDocument();
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByText("40")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Your score" }),
    ).toBeInTheDocument();

    // And: the submitted notice must NOT appear. This is the inverse of
    // the page-ai-suggestions-isolation test — if grading regressed, the
    // page would land on the waiting branch instead.
    expect(
      screen.queryByRole("heading", { name: "Your test is submitted" }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your answers" })).toBeNull();

    // And: the blank question (Q2) is marked "No answer — 0", matching
    // the teacher's own "No answer — counts as 0" wording and explaining
    // why the average is less than 80.
    expect(screen.getByText("No answer — 0")).toBeInTheDocument();
  });

  it("does not mark the blank question 'No answer — 0' while the teacher has not released grades", async () => {
    // Given: the same graded submission (Q1 answered and scored, Q2 blank),
    // but grades are neither shown after submit nor released.
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test with one blank",
      description: "",
      createdBy: "admin-1",
      showGradeAfterSubmit: false,
    });
    const q1 = await services.questionService.addQuestion(test.id, {
      title: "Answered question",
      content: "Please answer.",
      createdBy: "admin-1",
      type: "free_text",
    });
    await services.questionService.addQuestion(test.id, {
      title: "Skipped question",
      content: "Optional.",
      createdBy: "admin-1",
      type: "free_text",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-stu",
      username: "stu",
      name: "Stu Dent",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin-1",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q1.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: q1.id,
      studentId: student.id,
      score: 80,
      feedback: "Good",
      gradedBy: "admin-1",
    });

    // When: the student opens the test page.
    mockStudentSession(student.id);
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then: no score of any kind reaches the student — neither the
    // test score nor the blank question's 0.
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
    expect(screen.queryByText("Full marks")).toBeNull();
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByText("No answer — 0")).toBeNull();
  });

  it("does not show the submitted notice when the submission is entirely blank and grades are visible", async () => {
    // Given: a 2-question test the student submits without answering
    // anything — no submitAnswer calls at all, so auto-grading (MC-only)
    // never runs and no real grade rows exist.
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "All-blank test",
      description: "",
      createdBy: "admin-1",
      showGradeAfterSubmit: true,
    });
    await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Please answer.",
      createdBy: "admin-1",
      type: "free_text",
    });
    await services.questionService.addQuestion(test.id, {
      title: "Q2",
      content: "Please answer.",
      createdBy: "admin-1",
      type: "free_text",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-stu",
      username: "stu",
      name: "Stu Dent",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin-1",
    );
    await services.testSubmissionService.submitTest(test.id, student.id);

    // When: the student opens the test page.
    mockStudentSession(student.id);
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then: the all-blank submission auto-reaches Graded (D5), so the
    // score card renders — and the submitted notice must not also
    // appear, since the two claims contradict each other.
    const scoreCard = screen.getByRole("region", { name: "Your score" });
    // And: the blank questions count in their type's total
    expect(
      within(scoreCard).getByText("Written: 0 of 2 full marks"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Your test is submitted" }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your answers" })).toBeNull();
  });
});

describe("Feature: Student sees the explanation of a blank question on a graded result once correct answers are visible", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  const WRITTEN_EXPLANATION = "Written: think about the base case.";
  const CHOICE_EXPLANATION = "Choice: the loop runs n times.";

  /** Q1 answered and graded; Q2 (written) and Q3 (single choice) left blank, both with an explanation unless `withExplanations` is false. */
  async function seedBlankWithExplanations(
    testOpts: {
      showCorrectAnswerAfterSubmit?: boolean;
      showGradeAfterSubmit?: boolean;
    } = {},
    withExplanations = true,
  ) {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test with blanks",
      description: "",
      createdBy: "admin-1",
      showGradeAfterSubmit: true,
      ...testOpts,
    });
    const q1 = await services.questionService.addQuestion(test.id, {
      title: "Answered",
      content: "Please answer.",
      createdBy: "admin-1",
      type: "free_text",
    });
    await services.questionService.addQuestion(test.id, {
      title: "Blank written",
      content: "Skipped.",
      createdBy: "admin-1",
      type: "free_text",
      explanation: withExplanations ? WRITTEN_EXPLANATION : undefined,
    });
    await services.questionService.addQuestion(test.id, {
      title: "Blank choice",
      content: "Skipped too.",
      createdBy: "admin-1",
      type: "single_select",
      options: [
        { text: "n times", isCorrect: true },
        { text: "once", isCorrect: false },
      ],
      explanation: withExplanations ? CHOICE_EXPLANATION : undefined,
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-stu",
      username: "stu",
      name: "Stu Dent",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin-1",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q1.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: q1.id,
      studentId: student.id,
      score: 80,
      feedback: "Good",
      gradedBy: "admin-1",
    });
    mockStudentSession(student.id);
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);
  }

  it("shows the explanation under 'No answer — 0' for a blank written question and a blank choice question", async () => {
    // Given a graded result with correct answers visible and two blank questions
    await seedBlankWithExplanations();

    // Then each blank card says "No answer — 0" and carries its explanation
    expect(screen.getAllByText("No answer — 0")).toHaveLength(2);
    expect(screen.getByText(WRITTEN_EXPLANATION)).toBeInTheDocument();
    expect(screen.getByText(CHOICE_EXPLANATION)).toBeInTheDocument();
  });

  it("shows only 'No answer — 0', with no empty explanation box, when no explanation was written", async () => {
    await seedBlankWithExplanations({}, false);

    expect(screen.getAllByText("No answer — 0")).toHaveLength(2);
    expect(screen.queryByText("Explanation")).toBeNull();
  });

  it("shows no explanation on a blank question while correct answers are withheld", async () => {
    await seedBlankWithExplanations({ showCorrectAnswerAfterSubmit: false });

    expect(screen.getAllByText("No answer — 0")).toHaveLength(2);
    expect(screen.queryByText(WRITTEN_EXPLANATION)).toBeNull();
    expect(screen.queryByText(CHOICE_EXPLANATION)).toBeNull();
  });

  it("says 'Left blank' on each blank question while grades are withheld", async () => {
    await seedBlankWithExplanations({ showGradeAfterSubmit: false });

    // Question 1 is answered, questions 2 and 3 are blank
    const saysLeftBlank = [1, 2, 3].map((order) =>
      document
        .getElementById(`question-${order}`)
        ?.textContent?.includes("Left blank"),
    );
    expect(saysLeftBlank).toEqual([false, true, true]);
  });

  it("shows no explanation and no zero while grades are withheld", async () => {
    await seedBlankWithExplanations({ showGradeAfterSubmit: false });

    expect(screen.queryByText("No answer — 0")).toBeNull();
    expect(screen.queryByText(WRITTEN_EXPLANATION)).toBeNull();
    expect(screen.queryByText(CHOICE_EXPLANATION)).toBeNull();
  });
});
