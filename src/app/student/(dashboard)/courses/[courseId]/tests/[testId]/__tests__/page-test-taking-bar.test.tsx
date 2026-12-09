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
 * Seeds the course "Algorithms" with the test "Midterm", its questions and one
 * enrolled, signed-in student. A null `timeLimitMinutes` leaves it untimed.
 */
async function seedTest({
  timeLimitMinutes,
  questionTitles,
  isPractice = false,
}: {
  timeLimitMinutes: number | null;
  questionTitles: string[];
  isPractice?: boolean;
}) {
  const s = getTestServices();
  const course = await s.courseService.createCourse({
    title: "Algorithms",
    description: "",
    createdBy: "admin",
  });
  const test = await s.testService.createTest(course.id, {
    title: "Midterm",
    description: "",
    createdBy: "admin",
    isPractice,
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
  for (const title of questionTitles) {
    await s.questionService.addQuestion(test.id, {
      title,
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
  const session = new StudentSession({
    email: "student@example.com",
    userId: "auth-stu",
    username: "stu",
    studentId: student.id,
    schoolId: TEST_SCHOOL_ID,
  });
  signInAs(session);
  mockRequireStudentSession.mockResolvedValue(session);
  return { s, courseId: course.id, testId: test.id, studentId: student.id };
}

async function openTestPage(courseId: string, testId: string) {
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({}),
  });
  render(ui);
  return screen.getByRole("navigation", { name: "Question navigator" });
}

describe("Student test page — pinned bar", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows the test name, the answered count, the time left and one box per question", async () => {
    // Given a started 45-minute test with two questions, none answered
    const { s, courseId, testId, studentId } = await seedTest({
      timeLimitMinutes: 45,
      questionTitles: ["First question", "Second question"],
    });
    await s.testStartService.recordStart(testId, studentId, new Date());

    // When the student opens the test
    const bar = await openTestPage(courseId, testId);

    // Then the bar names the test and its course, with no practice badge
    expect(within(bar).getByText("Midterm")).toBeInTheDocument();
    expect(within(bar).getByText("Algorithms")).toBeInTheDocument();
    expect(within(bar).queryByText("Practice")).not.toBeInTheDocument();

    // And the count is a status line
    expect(within(bar).getByRole("status")).toHaveTextContent("0 / 2 answered");

    // And the timer names the full limit and shows the time left
    const timer = within(bar).getByRole("timer");
    expect(timer).toHaveAccessibleName(/of 45 minutes$/);
    expect(timer).toHaveTextContent(/\d{2}:\d{2}\s*left/);

    // And there is one box per question
    expect(within(bar).getAllByRole("link")).toHaveLength(2);
  });

  it("hides the page title visually while the bar names the test, keeping it as the page's only h1", async () => {
    // Given an untimed test with a question
    const { courseId, testId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: ["First question"],
    });

    // When the student opens the test
    await openTestPage(courseId, testId);

    // Then the h1 is for screen readers only, and the breadcrumb still shows the name
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Midterm");
    expect(headings[0]).toHaveClass("sr-only");
    expect(
      screen.getByRole("navigation", { name: "breadcrumb" }),
    ).toHaveTextContent("Midterm");
  });

  it("keeps the page title visible when no bar is drawn", async () => {
    // Given an untimed test with no questions
    const { courseId, testId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: [],
    });

    // When the student opens the test
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId, testId }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Then no bar is drawn and the h1 shows
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Midterm");
    expect(heading.className).not.toMatch(/sr-only/);
  });

  it("keeps the bar with the time left and 0 / 0 answered on a started timed test with no questions", async () => {
    // Given a started 30-minute test with no questions
    const { s, courseId, testId, studentId } = await seedTest({
      timeLimitMinutes: 30,
      questionTitles: [],
    });
    await s.testStartService.recordStart(testId, studentId, new Date());

    // When the student opens the test
    const bar = await openTestPage(courseId, testId);

    // Then the bar still holds the timer, so it can hand the test in at 00:00
    expect(within(bar).getByRole("timer")).toHaveAccessibleName(
      /of 30 minutes$/,
    );

    // And the count reads 0 / 0 with no question boxes
    expect(within(bar).getByRole("status")).toHaveTextContent("0 / 0 answered");
    expect(within(bar).queryAllByRole("link")).toHaveLength(0);

    // And it offers no Submit test button, since there is nothing to check
    expect(
      within(bar).queryByRole("button", { name: "Submit test" }),
    ).not.toBeInTheDocument();
  });

  it("counts a timed redo down from the redo's own start, not the first attempt's deadline", async () => {
    // Given a 45-minute test handed in on an attempt whose clock ran out long ago
    const { s, courseId, testId, studentId } = await seedTest({
      timeLimitMinutes: 45,
      questionTitles: ["First question"],
    });
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await s.testStartService.recordStart(testId, studentId, twoHoursAgo);
    await s.testSubmissionService.submitTest(testId, studentId);

    // And the teacher opened a redo, which clears the old clock
    await s.testStartService.clearActiveStart(testId, studentId, "admin");
    await s.redoRequestService.requestRedo(testId, studentId, "admin");

    // And the student started the redo just now
    await s.testStartService.recordStart(testId, studentId, new Date());

    // When the student opens the test
    const bar = await openTestPage(courseId, testId);

    // Then the pill shows close to the full 45 minutes, not 00:00
    const timer = within(bar).getByRole("timer");
    expect(timer).toHaveTextContent(/^(45:00|44:\d{2})/);
    expect(timer).toHaveAccessibleName(/of 45 minutes$/);
  });

  it("badges a practice test as Practice in the bar", async () => {
    // Given an untimed practice test with one question
    const { courseId, testId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: ["First question"],
      isPractice: true,
    });

    // When the student opens the test
    const bar = await openTestPage(courseId, testId);

    // Then the bar shows the Practice badge beside the test name, and no timer
    expect(within(bar).getByText("Practice")).toBeInTheDocument();
    expect(within(bar).getByText("Midterm")).toBeInTheDocument();
    expect(within(bar).queryByRole("timer")).not.toBeInTheDocument();
  });
});
