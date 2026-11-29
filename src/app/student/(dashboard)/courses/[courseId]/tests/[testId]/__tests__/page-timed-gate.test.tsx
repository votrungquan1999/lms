// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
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
 * Seeds a course + test + 1 question + 1 enrolled student. `timeLimitMinutes`
 * null leaves the test untimed; a number makes it timed.
 */
async function seedTest(timeLimitMinutes: number | null) {
  const s = getTestServices();
  const course = await s.courseService.createCourse({
    title: "Course",
    description: "",
    createdBy: "admin",
  });
  const test = await s.testService.createTest(course.id, {
    title: "Quiz",
    description: "",
    createdBy: "admin",
  });
  if (timeLimitMinutes !== null) {
    await s.testService.updateTestSettings(test.id, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes,
      isPractice: false,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });
  }
  await s.questionService.addQuestion(test.id, {
    title: "What is 2+2?",
    content: "Answer it.",
    createdBy: "admin",
  });
  const student = await s.studentService.createStudentDocument({
    authUserId: "auth-stu",
    username: "stu",
    name: "Stu",
    createdBy: "admin",
  });
  await s.enrollmentService.enrollStudent(course.id, student.id, "admin");
  return { courseId: course.id, testId: test.id, studentId: student.id, s };
}

describe("Student timed test — Start gate", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows a Start control and hides the questions for a timed, not-yet-started test", async () => {
    // Given a timed test the student has not started.
    const { courseId, testId, studentId } = await seedTest(30);
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then a Start control is visible and the question is NOT shown.
    expect(screen.getByRole("button", { name: /start/i })).toBeInTheDocument();
    expect(screen.queryByText(/what is 2\+2/i)).not.toBeInTheDocument();
  });

  it("posts the start with the school the page was opened in", async () => {
    // Given a timed test the student has not started.
    const { courseId, testId, studentId } = await seedTest(30);
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    const { container } = render(ui);

    // Then the Start form names the active school, so a stale tab is refused.
    const field = container.querySelector<HTMLInputElement>(
      'input[name="expectedSchoolId"]',
    );
    expect(field?.value).toBe(TEST_SCHOOL_ID);
  });

  it("shows the questions and no Start control once a timed test has been started", async () => {
    // Given a timed test the student has already started.
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(testId, studentId, new Date());
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then the question is shown and no Start control is present.
    expect(screen.getByText(/what is 2\+2/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /start/i }),
    ).not.toBeInTheDocument();
  });

  it("posts each answer with the school the page was opened in", async () => {
    // Given a timed test the student has started, showing its answer form.
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(testId, studentId, new Date());
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    const { container } = render(ui);

    // Then the answer form names the active school.
    const answerForm = container
      .querySelector<HTMLInputElement>('input[name="questionId"]')
      ?.closest("form");
    const field = answerForm?.querySelector<HTMLInputElement>(
      'input[name="expectedSchoolId"]',
    );
    expect(field?.value).toBe(TEST_SCHOOL_ID);
  });

  it("posts the submission with the school the page was opened in", async () => {
    // Given a timed test the student has started.
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(testId, studentId, new Date());
    mockStudentSession(studentId);
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // When the student opens the submit confirmation.
    await userEvent.click(
      screen.getByRole("button", { name: "Submit Test for Grading" }),
    );

    // Then the confirmation form names the active school.
    const confirm = screen.getByRole("button", { name: "Confirm Submission" });
    const field = confirm
      .closest("form")
      ?.querySelector<HTMLInputElement>('input[name="expectedSchoolId"]');
    expect(field?.value).toBe(TEST_SCHOOL_ID);
  });

  it("reads 'In progress' once a timed test has been started, before the student has answered anything", async () => {
    // Given a timed test the student has already started but not answered.
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(testId, studentId, new Date());
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then the status badge reads In progress, not To do.
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });

  it("renders a live countdown once a timed test has been started", async () => {
    // Given a timed test the student has already started.
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(testId, studentId, new Date());
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then a countdown is shown.
    expect(screen.getByText(/time remaining/i)).toBeInTheDocument();
  });

  it("shows a timed test whose time ran out as handed in on the first render, with no Submit button or countdown", async () => {
    // Given a 30-minute test the student started two hours ago and never handed in
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(
      testId,
      studentId,
      new Date(Date.now() - 2 * 60 * 60_000),
    );
    mockStudentSession(studentId);

    // When the student opens the test page
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then this very render already shows the blank hand-in as graded
    expect(screen.getByText("Graded")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Submit Test for Grading" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/time remaining/i)).not.toBeInTheDocument();
  });

  it("shows the questions immediately with no Start control for an untimed test", async () => {
    // Given an untimed test (no time limit) the student has not started.
    const { courseId, testId, studentId } = await seedTest(null);
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then the question is shown straight away and no Start control appears.
    expect(screen.getByText(/what is 2\+2/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /start/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the result, not the Start gate, to a student who handed in before a time limit was added", async () => {
    // Given a student who answered and handed in an untimed test
    const { courseId, testId, studentId, s } = await seedTest(null);
    const [question] = await s.questionService.listQuestions(testId);
    await s.answerService.submitAnswer({
      testId,
      questionId: question.id,
      studentId,
      answer: { type: "free_text", text: "four" },
    });
    await s.testSubmissionService.submitTest(testId, studentId);

    // And the teacher then gives the test a time limit
    await s.testService.updateTestSettings(testId, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: 30,
      isPractice: false,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });
    mockStudentSession(studentId);

    // When the student page renders
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
    });
    render(ui);

    // Then their saved answer and Submitted badge show, with no Start control
    expect(screen.getByText("four")).toBeInTheDocument();
    expect(
      screen.getByText("Submitted — waiting for grades"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /start/i }),
    ).not.toBeInTheDocument();
  });
});
