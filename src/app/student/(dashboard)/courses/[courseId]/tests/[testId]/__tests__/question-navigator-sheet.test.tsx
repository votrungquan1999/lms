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

describe("Student test page — the Questions sheet on a phone", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("opens from the Questions button as a dialog with the answered count and one box per question", async () => {
    // Given a test of three questions, the first answered
    const { s, courseId, testId, studentId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: ["One", "Two", "Three"],
    });
    const [first] = await s.questionService.listQuestions(testId);
    await s.answerService.submitAnswer({
      testId,
      questionId: first.id,
      studentId,
      answer: { type: "free_text", text: "done" },
    });
    const bar = await openTestPage(courseId, testId);
    const user = userEvent.setup();
    const trigger = within(bar).getByRole("button", { name: "Questions" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    // When the student presses Questions in the bar
    await user.click(trigger);

    // Then the button says it is expanded and a dialog named Questions says
    // how many are answered, with no flag count while nothing is flagged
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "Questions" });
    expect(within(dialog).getByText("1 of 3 answered")).toBeInTheDocument();

    // And lists every question as a box with its state
    const boxes = within(
      within(dialog).getByRole("navigation", { name: "All questions" }),
    ).getAllByRole("link");
    expect(boxes.map((box) => box.getAttribute("aria-label"))).toEqual([
      "Question 1, answered, current",
      "Question 2, not answered",
      "Question 3, not answered",
    ]);
  });

  it("closes when a box is picked and puts focus on that question's card", async () => {
    // Given the sheet open on a three-question test (jsdom has no scrolling)
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { courseId, testId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: ["One", "Two", "Three"],
    });
    const bar = await openTestPage(courseId, testId);
    const user = userEvent.setup();
    await user.click(within(bar).getByRole("button", { name: "Questions" }));
    const dialog = screen.getByRole("dialog", { name: "Questions" });

    // When the student picks question 3
    await user.click(
      within(dialog).getByRole("link", { name: "Question 3, not answered" }),
    );

    // Then the sheet is gone and question 3 has focus and was scrolled to
    expect(screen.queryByRole("dialog", { name: "Questions" })).toBeNull();
    const card = document.getElementById("question-3");
    expect(card).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledOnce();
  });

  it("closes when Submit test is pressed and opens the submit check", async () => {
    // Given the sheet open
    const { courseId, testId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: ["One", "Two"],
    });
    const bar = await openTestPage(courseId, testId);
    const user = userEvent.setup();
    await user.click(within(bar).getByRole("button", { name: "Questions" }));
    const dialog = screen.getByRole("dialog", { name: "Questions" });

    // When the student presses Submit test inside it
    await user.click(
      within(dialog).getByRole("button", { name: "Submit test" }),
    );

    // Then the sheet closes and the check takes its place; hidden: true
    // because an open check hides the rest of the page from the role queries
    expect(
      screen.queryByRole("dialog", { name: "Questions", hidden: true }),
    ).toBeNull();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("counts flagged questions in the sheet's head and marks their boxes", async () => {
    // Given a question the student flagged
    const { courseId, testId } = await seedTest({
      timeLimitMinutes: null,
      questionTitles: ["One", "Two"],
    });
    const bar = await openTestPage(courseId, testId);
    const user = userEvent.setup();
    await user.click(
      screen.getAllByRole("button", { name: "Flag for review" })[1],
    );

    // When the sheet opens
    await user.click(within(bar).getByRole("button", { name: "Questions" }));
    const dialog = screen.getByRole("dialog", { name: "Questions" });

    // Then the head counts the flag and the box says flagged
    expect(
      within(dialog).getByText("0 of 2 answered · 1 flagged"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", {
        name: "Question 2, not answered, flagged",
      }),
    ).toBeInTheDocument();
  });
});
