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

/** Seeds a course, a released test with one written question, and an enrolled student. */
async function seedReleasedTest(timeLimitMinutes: number | null = null) {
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
    showGradeAfterSubmit: true,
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
  const question = await s.questionService.addQuestion(test.id, {
    title: "Explain O(n)",
    content: "Explain it.",
    createdBy: "admin",
    type: "free_text",
  });
  const student = await s.studentService.createStudentDocument({
    authUserId: "auth-stu",
    username: "stu",
    name: "Stu",
    createdBy: "admin",
  });
  await s.enrollmentService.enrollStudent(course.id, student.id, "admin");
  return { s, course, test, question, student };
}

async function renderTestPage(courseId: string, testId: string) {
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({}),
  });
  return render(ui);
}

describe("Feature: Student test page under an open redo", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await teardownTestDb();
  });

  it("hides the old average and the teacher's overall feedback while a redo is open, and shows them again once the redo is handed in", async () => {
    // Given a graded, released hand-in with an overall comment from the teacher
    const { s, course, test, question, student } = await seedReleasedTest();
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "linear time" },
    });
    await s.testSubmissionService.submitTest(test.id, student.id);
    await s.gradeService.gradeQuestion({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      score: 80,
      feedback: "Good",
      gradedBy: "admin",
    });
    await s.testFeedbackService.setTestFeedback({
      testId: test.id,
      studentId: student.id,
      feedback: "Well done overall",
      gradedBy: "admin",
    });
    mockStudentSession(student.id);
    const before = await renderTestPage(course.id, test.id);
    expect(
      within(screen.getByRole("region", { name: "Your score" })).getByText(
        "80",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Well done overall")).toBeInTheDocument();
    before.unmount();

    // When the teacher asks for a redo and the student opens the test
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    const during = await renderTestPage(course.id, test.id);

    // Then the notice shows and the old score and comment do not
    expect(
      screen.getByRole("status", {
        name: "Your teacher asked you to redo this test",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit answer" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Back to course" })).toBeNull();
    expect(screen.queryByText("Well done overall")).toBeNull();
    during.unmount();

    // And once the redo is handed in under the whole-test release, the graded view returns
    await s.testSubmissionService.deleteSubmission(test.id, student.id);
    await s.testSubmissionService.submitTest(test.id, student.id);
    await s.redoRequestService.resolveRedoRequest(test.id, student.id);
    await renderTestPage(course.id, test.id);
    expect(
      screen.getByRole("region", { name: "Your score" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: /redo/i })).toBeNull();
  });

  it("shows the Redo requested badge in the pinned bar beside the test name, and only there", async () => {
    // Given a test the student has answered and a teacher who asked for a redo
    const { s, course, test, question, student } = await seedReleasedTest();
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "linear time" },
    });
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the bar holds the badge and the page shows the word once
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByText("Redo requested")).toBeInTheDocument();
    expect(screen.getAllByText("Redo requested")).toHaveLength(1);
  });

  it("keeps the Redo requested badge in the page header when the test draws no bar", async () => {
    // Given an untimed test whose only question was deleted, and a redo request
    const { s, course, test, question, student } = await seedReleasedTest();
    await s.questionService.deleteQuestion(test.id, question.id, "admin");
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then no bar is drawn and the header still shows the badge, once
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    expect(screen.getAllByText("Redo requested")).toHaveLength(1);
  });

  it("words the notice for a student who never handed the test in, without 'last time' or 'again'", async () => {
    // Given a student who answered nothing, and a teacher who asked for a redo anyway
    const { s, course, test, student } = await seedReleasedTest();
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the notice tells them how to answer for the first time
    const notice = screen.getByRole("status", {
      name: "Your teacher asked you to redo this test",
    });
    expect(notice).toHaveTextContent(
      "To answer a question, press Submit answer. When you are done, press Submit test. Your teacher grades your answers.",
    );
    expect(notice).not.toHaveTextContent(/last time|again|Edit answer/);
    expect(screen.getByText("Redo requested")).toBeInTheDocument();
    // And the page has the button the notice names, and no Edit answer
    expect(
      screen.getByRole("button", { name: "Submit answer" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit answer" })).toBeNull();
  });

  it("names Edit answer for a saved answer and Submit answer for a blank one when the student never handed in", async () => {
    // Given two questions, one answered and saved, no hand-in, and a redo request
    const { s, course, test, question, student } = await seedReleasedTest();
    await s.questionService.addQuestion(test.id, {
      title: "Second",
      content: "Explain it too.",
      createdBy: "admin",
      type: "free_text",
    });
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "linear time" },
    });
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the notice names both buttons, and the page shows both
    expect(
      screen.getByRole("status", {
        name: "Your teacher asked you to redo this test",
      }),
    ).toHaveTextContent(
      "To answer a question, press Submit answer. To change an answer you saved, press Edit answer, then Submit answer. When you are done, press Submit test. Your teacher grades your answers.",
    );
    expect(
      screen.getByRole("button", { name: "Edit answer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Submit answer" }),
    ).toBeInTheDocument();
  });

  it("words the timed start page for a student who never handed in without 'again'", async () => {
    // Given a timed test never started or handed in, with a redo request
    const { s, course, test, student } = await seedReleasedTest(30);
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the start page says to begin with the full time limit
    const notice = screen.getByRole("status", {
      name: "Your teacher asked you to redo this test",
    });
    expect(notice).toHaveTextContent(
      /Press Start test to begin with the full time limit\./,
    );
    expect(notice).not.toHaveTextContent(/again/);
  });

  it("dates the notice by the newest of several open requests", async () => {
    // Given two redo requests, made on 20 Nov and 22 Nov
    const { s, course, test, student } = await seedReleasedTest();
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-11-20T05:00:00Z"),
    });
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    vi.setSystemTime(new Date("2026-11-22T05:00:00Z"));
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    mockStudentSession(student.id);

    // When the student opens the test three days later
    vi.setSystemTime(new Date("2026-11-25T05:00:00Z"));
    await renderTestPage(course.id, test.id);

    // Then one notice shows, dated 22 Nov
    const notices = screen.getAllByRole("status", {
      name: "Your teacher asked you to redo this test",
    });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toHaveTextContent("Requested on 22 Nov.");
  });

  it("shows the notice on the timed start page, with the redo badge and the full-time wording, and no old score or comment", async () => {
    // Given a timed test handed in once, graded and released with a comment, then reopened by the teacher
    const { s, course, test, question, student } = await seedReleasedTest(30);
    await s.testStartService.recordStart(test.id, student.id, new Date());
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "linear time" },
    });
    await s.testSubmissionService.submitTest(test.id, student.id);
    await s.gradeService.gradeQuestion({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      score: 80,
      feedback: "Good",
      gradedBy: "admin",
    });
    await s.testFeedbackService.setTestFeedback({
      testId: test.id,
      studentId: student.id,
      feedback: "Well done overall",
      gradedBy: "admin",
    });
    mockStudentSession(student.id);
    const before = await renderTestPage(course.id, test.id);
    expect(
      within(screen.getByRole("region", { name: "Your score" })).getByText(
        "80",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Well done overall")).toBeInTheDocument();
    expect(screen.getByText("Good")).toBeInTheDocument();
    before.unmount();
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    await s.testStartService.clearActiveStart(test.id, student.id, "admin");

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the start page carries the notice for a full-time restart
    const notice = screen.getByRole("status", {
      name: "Your teacher asked you to redo this test",
    });
    expect(notice).toHaveTextContent(
      /Requested on \d{1,2} \w{3}\. Press Start test to begin again with the full time limit\./,
    );
    expect(
      screen.getByRole("button", { name: "Start test" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Redo requested")).toBeInTheDocument();
    // And none of the old result shows
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByText(/80/)).toBeNull();
    expect(screen.queryByText("Well done overall")).toBeNull();
    expect(screen.queryByText("Good")).toBeNull();
  });
});
