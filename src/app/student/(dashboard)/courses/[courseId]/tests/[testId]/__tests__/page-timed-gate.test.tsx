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
async function seedTest(timeLimitMinutes: number | null, withQuestion = true) {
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
  if (withQuestion) {
    await s.questionService.addQuestion(test.id, {
      title: "What is 2+2?",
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
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then a Start control is visible and the question is NOT shown.
    expect(
      screen.getByRole("button", { name: "Start test" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/what is 2\+2/i)).not.toBeInTheDocument();
  });

  it("lays out the question count, its types, the time limit and the timer rules before the student starts", async () => {
    // Given a 45-minute test with 2 single choice questions and 1 written one, not started
    const { courseId, testId, studentId, s } = await seedTest(45);
    for (const title of ["Pick A", "Pick B"]) {
      await s.questionService.addQuestion(testId, {
        title,
        content: "Pick one",
        createdBy: "admin",
        type: "single_select",
        options: [
          { text: "Right", isCorrect: true },
          { text: "Wrong", isCorrect: false },
        ],
      });
    }
    mockStudentSession(studentId);

    // When the student page renders
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then the gate shows the facts, the live-count rules and the two actions
    expect(screen.getByText("To do")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Quiz" }),
    ).toBeInTheDocument();
    const facts = within(screen.getByRole("region", { name: "Test facts" }));
    expect(facts.getByText("3 questions")).toBeInTheDocument();
    expect(facts.getByText("2 single choice · 1 written")).toBeInTheDocument();
    expect(facts.getByText("45 minutes")).toBeInTheDocument();
    expect(facts.getByText("time limit")).toBeInTheDocument();
    expect(
      screen.getByText("The timer starts when you press Start test."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("All 3 questions are on one page."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start test" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Not now" })).toHaveAttribute(
      "href",
      `/student/courses/${courseId}`,
    );
    expect(
      screen.getByText(
        "Flag a question to come back to it. Only you see flags.",
      ),
    ).toBeInTheDocument();
  });

  it("says 'The question is on one page.' for a timed test with a single question", async () => {
    // Given a timed test with one question, not started
    const { courseId, testId, studentId } = await seedTest(30);
    mockStudentSession(studentId);

    // When the student page renders
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then the rule reads in the singular, not "All 1 questions"
    expect(
      screen.getAllByText("The question is on one page.", { exact: false }),
    ).not.toHaveLength(0);
    expect(screen.queryByText(/All 1 questions/)).not.toBeInTheDocument();
  });

  it("badges the gate 'Redo requested' when the teacher asked the student to redo", async () => {
    // Given a timed test handed in once, then reopened by the teacher for a redo
    const { courseId, testId, studentId, s } = await seedTest(30);
    await s.testStartService.recordStart(testId, studentId, new Date());
    await s.testSubmissionService.submitTest(testId, studentId);
    await s.redoRequestService.requestRedo(testId, studentId, "admin");
    await s.testStartService.clearActiveStart(testId, studentId, "admin");
    mockStudentSession(studentId);

    // When the student page renders
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then the gate shows with the redo badge and not "To do"
    expect(
      screen.getByRole("button", { name: "Start test" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Redo requested")).toBeInTheDocument();
    expect(screen.queryByText("To do")).not.toBeInTheDocument();
  });

  it("says 'No questions yet' and offers no Start test for a timed test with no questions", async () => {
    // Given a timed test the teacher has not added any question to
    const { courseId, testId, studentId } = await seedTest(30, false);
    mockStudentSession(studentId);

    // When the student page renders
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then the page says so and has nothing to start
    expect(screen.getByText("No questions yet")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Start test" }),
    ).not.toBeInTheDocument();
  });

  it("posts the start with the school the page was opened in", async () => {
    // Given a timed test the student has not started.
    const { courseId, testId, studentId } = await seedTest(30);
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
      searchParams: Promise.resolve({}),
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
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then the question is shown and no Start control is present.
    expect(screen.getByText(/what is 2\+2/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Start test" }),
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
      searchParams: Promise.resolve({}),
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
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // When the student opens the submit check.
    await userEvent.click(
      within(
        screen.getByRole("navigation", { name: "Question navigator" }),
      ).getByRole("button", { name: "Submit test" }),
    );

    // Then the check's form names the active school.
    const confirm = within(await screen.findByRole("alertdialog")).getByRole(
      "button",
      { name: "Submit test" },
    );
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
      searchParams: Promise.resolve({}),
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
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then a countdown is shown.
    expect(screen.getByRole("timer")).toBeInTheDocument();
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
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then this very render already shows the blank hand-in as graded
    // The badge shows in the result bar (from 768px) and in the header (phones)
    expect(
      within(
        screen.getByRole("navigation", { name: "Question navigator" }),
      ).getByText("Graded"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Graded")).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Submit test" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("shows the questions immediately with no Start control for an untimed test", async () => {
    // Given an untimed test (no time limit) the student has not started.
    const { courseId, testId, studentId } = await seedTest(null);
    mockStudentSession(studentId);

    // When the student page renders.
    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId, testId }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then the question is shown straight away and no Start control appears.
    expect(screen.getByText(/what is 2\+2/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Start test" }),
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
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Then their saved answer and Submitted badge show, with no Start control
    expect(screen.getByText("four")).toBeInTheDocument();
    expect(screen.getAllByText("Submitted — waiting for grades")).toHaveLength(
      2,
    );
    expect(
      screen.queryByRole("button", { name: "Start test" }),
    ).not.toBeInTheDocument();
  });
});
