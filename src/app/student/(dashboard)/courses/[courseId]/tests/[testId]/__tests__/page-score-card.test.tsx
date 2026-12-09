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

/**
 * Seeds a handed-in test of four written questions: scores 100, 80 and 0, and
 * one left blank, with a comment from the teacher on the whole test.
 */
async function seedGradedTest({
  comment,
  scores = [100, 80, 0],
  showCorrectAnswerAfterSubmit = true,
}: {
  comment?: string;
  scores?: number[];
  showCorrectAnswerAfterSubmit?: boolean;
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
    showGradeAfterSubmit: true,
    showCorrectAnswerAfterSubmit,
  });
  const questions = [];
  for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) {
    questions.push(
      await s.questionService.addQuestion(test.id, {
        title,
        content: `Explain ${title}.`,
        createdBy: "admin",
        type: "free_text",
      }),
    );
  }
  const student = await s.studentService.createStudentDocument({
    authUserId: "auth-stu",
    username: "stu",
    name: "Stu",
    createdBy: "admin",
  });
  await s.enrollmentService.enrollStudent(course.id, student.id, "admin");
  for (const question of questions.slice(0, 3)) {
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
  }
  await s.testSubmissionService.submitTest(test.id, student.id);
  for (const [i, score] of scores.entries()) {
    await s.gradeService.gradeQuestion({
      testId: test.id,
      questionId: questions[i].id,
      studentId: student.id,
      score,
      feedback: "ok",
      gradedBy: "admin",
    });
  }
  if (comment) {
    await s.testFeedbackService.setTestFeedback({
      testId: test.id,
      studentId: student.id,
      feedback: comment,
      gradedBy: "admin",
    });
  }
  mockStudentSession(student.id);
  return { s, course, test, student, questions };
}

async function renderTestPage(courseId: string, testId: string) {
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({}),
  });
  return render(ui);
}

describe("Feature: a graded result opens with a score card", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows the score, how each question type went, the result row and the teacher's comment", async () => {
    // Given a released result: 100, 80, 0 and a blank written question, with a comment
    const { course, test } = await seedGradedTest({
      comment: "Well done overall",
    });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the score card holds the score in two pieces
    const card = screen.getByRole("region", { name: "Your score" });
    expect(within(card).getByText("45")).toBeInTheDocument();
    expect(within(card).getByText("/ 100")).toBeInTheDocument();
    // And how the written questions went
    expect(
      within(card).getByText("Written: 1 of 4 full marks, 1 partly right"),
    ).toBeInTheDocument();
    // And the result row
    expect(within(card).getByText("1 full marks")).toBeInTheDocument();
    expect(within(card).getByText("1 partly right")).toBeInTheDocument();
    expect(within(card).getByText("2 wrong")).toBeInTheDocument();
    // And the teacher's comment under its heading
    expect(
      within(card).getByText("Feedback from your teacher"),
    ).toBeInTheDocument();
    expect(within(card).getByText("Well done overall")).toBeInTheDocument();
  });

  it("shows no feedback block when the teacher wrote no comment, and counts match the bar's boxes", async () => {
    // Given a released result with no comment on the whole test
    const { course, test } = await seedGradedTest({});

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the card has no feedback block
    const card = screen.getByRole("region", { name: "Your score" });
    expect(within(card).queryByText("Feedback from your teacher")).toBeNull();
    // And its counts equal the boxes of each result in the bar
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    const labels = within(bar)
      .getAllByRole("link", { name: /^Question \d/ })
      .map((box) => box.getAttribute("aria-label") ?? "");
    expect(labels.filter((l) => l.includes("full marks"))).toHaveLength(1);
    expect(labels.filter((l) => l.includes("partly right"))).toHaveLength(1);
    expect(labels.filter((l) => l.includes("wrong"))).toHaveLength(2);
    expect(within(card).getByText("2 wrong")).toBeInTheDocument();
  });

  it("rounds an average with a fraction of .5 or more up to the next whole number in the score card and the bar", async () => {
    // Given a released result whose average is 66.75: 100, 100, 67 and a blank question
    const { course, test } = await seedGradedTest({ scores: [100, 100, 67] });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the score card shows 67, not 66
    const card = screen.getByRole("region", { name: "Your score" });
    expect(within(card).getByText("67")).toBeInTheDocument();
    expect(within(card).queryByText("66")).toBeNull();
    // And the result bar shows the same whole number
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByText("67")).toBeInTheDocument();
    expect(within(bar).queryByText("66")).toBeNull();
  });

  const HELD_LINE = "Your teacher hasn't shared the correct answers yet.";

  it("says the correct answers are not shared yet when the teacher holds them back and a question was not full marks", async () => {
    // Given a released result with wrong answers and correct answers held back
    const { course, test } = await seedGradedTest({
      showCorrectAnswerAfterSubmit: false,
    });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the score card carries the one line
    const card = screen.getByRole("region", { name: "Your score" });
    expect(within(card).getByText(HELD_LINE)).toBeInTheDocument();
  });

  it("says nothing about correct answers when they are visible", async () => {
    const { course, test } = await seedGradedTest({});

    await renderTestPage(course.id, test.id);

    expect(screen.queryByText(HELD_LINE)).toBeNull();
  });

  it("says nothing about correct answers when every question got full marks, even if they are held back", async () => {
    // Given four full-mark questions (the blank one is scored too) with the key held back
    const { course, test, s, student, questions } = await seedGradedTest({
      scores: [100, 100, 100],
      showCorrectAnswerAfterSubmit: false,
    });
    await s.gradeService.gradeQuestion({
      testId: test.id,
      questionId: questions[3].id,
      studentId: student.id,
      score: 100,
      feedback: "ok",
      gradedBy: "admin",
    });

    await renderTestPage(course.id, test.id);

    expect(screen.queryByText(HELD_LINE)).toBeNull();
  });
});
