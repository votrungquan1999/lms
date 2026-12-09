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
 * Seeds a handed-in test of four written questions, the first `answered` of
 * them answered. Optionally grades the first three; grades are released only
 * when `released` is set.
 */
async function seedHandedInTest({
  graded,
  released = false,
  answered = 3,
}: {
  graded: boolean;
  released?: boolean;
  answered?: number;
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
    showGradeAfterSubmit: released,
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
  for (const question of questions.slice(0, answered)) {
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
  }
  await s.testSubmissionService.submitTest(test.id, student.id);
  if (graded) {
    for (const [i, score] of [100, 80, 0].entries()) {
      await s.gradeService.gradeQuestion({
        testId: test.id,
        questionId: questions[i].id,
        studentId: student.id,
        score,
        feedback: "ok",
        gradedBy: "admin",
      });
    }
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

/** A browser storage that reads saved values but refuses to change them. */
class RefusingStorage {
  constructor(private items: Map<string, string>) {}
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem() {
    throw new DOMException("quota", "QuotaExceededError");
  }
  removeItem() {
    throw new DOMException("quota", "QuotaExceededError");
  }
}

/** The labels of the waiting bar's boxes, in order. */
function boxLabels(bar: HTMLElement) {
  return within(bar)
    .getAllByRole("link", { name: /^Question \d/ })
    .map((box) => box.getAttribute("aria-label"));
}

describe("Feature: a handed-in test shows a waiting bar while grades are not out", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await teardownTestDb();
  });

  it("holds the names, the Not graded yet legend, Back to course and a grey box per question, above the submitted message", async () => {
    // Given a handed-in test, never graded, with the last question left blank
    const { course, test } = await seedHandedInTest({ graded: false });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the bar names the test and course and says what the grey means
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByText("Midterm")).toBeInTheDocument();
    expect(within(bar).getByText("Algorithms")).toBeInTheDocument();
    expect(within(bar).getByText("Not graded yet")).toBeInTheDocument();
    expect(within(bar).getByText("Left blank")).toBeInTheDocument();
    expect(
      within(bar).getByRole("link", { name: "Back to course" }),
    ).toHaveAttribute("href", `/student/courses/${course.id}`);
    // And each box says whether its question was answered, with no score
    expect(boxLabels(bar)).toEqual([
      "Question 1, answered, not graded yet, current",
      "Question 2, answered, not graded yet",
      "Question 3, answered, not graded yet",
      "Question 4, left blank",
    ]);
    expect(within(bar).queryByText(/\/\s*100/)).toBeNull();
    // And the bar comes before the submitted message
    const message = screen.getByRole("heading", {
      name: "Your test is submitted",
    });
    expect(
      bar.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows a graded but unreleased test exactly as an ungraded one, with no score or result word", async () => {
    // Given an ungraded hand-in, and what its bar and message say
    const ungraded = await seedHandedInTest({ graded: false });
    const first = await renderTestPage(ungraded.course.id, ungraded.test.id);
    const ungradedBar = screen.getByRole("navigation", {
      name: "Question navigator",
    });
    const ungradedText = ungradedBar.textContent;
    const ungradedLabels = boxLabels(ungradedBar);
    const ungradedMessage = screen.getByRole("heading", {
      name: "Your test is submitted",
    }).parentElement?.textContent;
    first.unmount();
    await teardownTestDb();
    await setupTestDb();

    // When the same hand-in is graded and not released
    const graded = await seedHandedInTest({ graded: true });
    await renderTestPage(graded.course.id, graded.test.id);

    // Then the bar and the message read the same, string for string
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(bar.textContent).toBe(ungradedText);
    expect(boxLabels(bar)).toEqual(ungradedLabels);
    expect(
      screen.getByRole("heading", { name: "Your test is submitted" })
        .parentElement?.textContent,
    ).toBe(ungradedMessage);
    // And nothing on the page speaks of a score or a result
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
    for (const word of ["full marks", "partly right", "wrong"]) {
      expect(screen.queryByText(new RegExp(word, "i"))).toBeNull();
    }
    expect(boxLabels(bar).join(" ")).not.toMatch(/full marks|partly|wrong/);
  });

  it("shows every box grey while the choice questions are auto-graded and a written answer still waits, even with grades shown on hand-in", async () => {
    // Given a test that shows grades on hand-in, with a single choice question and a written one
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
    });
    const choice = await s.questionService.addQuestion(test.id, {
      title: "Pick",
      content: "Pick one.",
      createdBy: "admin",
      type: "single_select",
      options: [
        { text: "Right", isCorrect: true },
        { text: "Wrong", isCorrect: false },
      ],
    });
    const written = await s.questionService.addQuestion(test.id, {
      title: "Explain",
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
    const [right] = choice.options as McOption[];
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: choice.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [right.id] },
    });
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: written.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    // And the hand-in auto-grades the choice question while the written one waits
    await s.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then both boxes are grey, the auto-graded choice question included, and no score shows
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(boxLabels(bar)).toEqual([
      "Question 1, answered, not graded yet, current",
      "Question 2, answered, not graded yet",
    ]);
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
  });

  it("draws no flag mark on the waiting boxes when flags survive the hand-in because the browser refuses to clear them", async () => {
    // Given a handed-in test with two questions flagged in a browser that will not let the flags be cleared
    const { course, test, student, questions } = await seedHandedInTest({
      graded: false,
    });
    vi.stubGlobal(
      "localStorage",
      new RefusingStorage(
        new Map([
          [
            `lms.flags.${student.id}.${test.id}`,
            JSON.stringify([questions[0].id, questions[3].id]),
          ],
        ]),
      ),
    );

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then no waiting box says flagged or carries the amber corner, and the legend has no Flagged entry
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(boxLabels(bar)).toEqual([
      "Question 1, answered, not graded yet, current",
      "Question 2, answered, not graded yet",
      "Question 3, answered, not graded yet",
      "Question 4, left blank",
    ]);
    expect(bar.querySelector('[class*="amber"]')).toBeNull();
    expect(within(bar).queryByText(/flagged/i)).toBeNull();
  });

  it("shows every box as left blank, with no Not graded yet in the legend, when nothing was answered and grades are not out", async () => {
    // Given a hand-in with every question blank and the release closed
    const { course, test } = await seedHandedInTest({
      graded: false,
      answered: 0,
    });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then every box is blank and the legend names only that
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(boxLabels(bar)).toEqual([
      "Question 1, left blank, current",
      "Question 2, left blank",
      "Question 3, left blank",
      "Question 4, left blank",
    ]);
    expect(within(bar).getByText("Left blank")).toBeInTheDocument();
    expect(within(bar).queryByText("Not graded yet")).toBeNull();
  });

  it("lists only Not graded yet in the legend, with no Left blank, when every question was answered and grades are not out", async () => {
    // Given a hand-in with every question answered and the release closed
    const { course, test } = await seedHandedInTest({
      graded: false,
      answered: 4,
    });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the legend names only the grey box
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByText("Not graded yet")).toBeInTheDocument();
    expect(within(bar).queryByText("Left blank")).toBeNull();
  });

  it("shows the taking bar, not the waiting bar, while a redo is open over a handed-in test", async () => {
    // Given a handed-in test with a redo the teacher then asked for
    const { s, course, test, student } = await seedHandedInTest({
      graded: false,
    });
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the bar counts answers and no box says not graded yet
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByRole("status")).toHaveTextContent("3 / 4 answered");
    expect(within(bar).queryByText("Not graded yet")).toBeNull();
    expect(
      within(bar).queryByRole("link", { name: "Back to course" }),
    ).toBeNull();
    expect(boxLabels(bar).join(" ")).not.toContain("not graded yet");
  });

  it("shows the waiting bar with no old score when a redo is handed in again and grades are still out of sight", async () => {
    // Given a graded, unreleased hand-in that was redone and handed in again
    const { s, course, test, student, questions } = await seedHandedInTest({
      graded: true,
    });
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "an edited answer" },
    });
    await s.testSubmissionService.deleteSubmission(test.id, student.id);
    await s.testSubmissionService.submitTest(test.id, student.id);
    await s.redoRequestService.resolveRedoRequest(test.id, student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the waiting bar shows and no score appears anywhere
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(boxLabels(bar)[0]).toBe(
      "Question 1, answered, not graded yet, current",
    );
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
  });

  it("draws no bar when every question was deleted after the hand-in, and the header keeps its title and badge", async () => {
    // Given a handed-in test whose questions were all deleted
    const { s, course, test, questions } = await seedHandedInTest({
      graded: false,
    });
    for (const question of questions) {
      await s.questionService.deleteQuestion(test.id, question.id, "admin");
    }

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then there is no bar, and the header names the test with the badge of a test with no questions
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "Midterm" }),
    ).toBeVisible();
    expect(screen.getByText("Not started")).toBeInTheDocument();
  });

  it("carries the waiting badge in the bar for a computer and in the header for a phone, never Graded", async () => {
    // Given a graded, unreleased hand-in
    const { course, test } = await seedHandedInTest({ graded: true });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the status reads "waiting" in the bar and once more in the page header
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(
      within(bar).getByText("Submitted — waiting for grades"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Submitted — waiting for grades")).toHaveLength(
      2,
    );
    expect(screen.queryByText("Graded")).toBeNull();
  });
});
