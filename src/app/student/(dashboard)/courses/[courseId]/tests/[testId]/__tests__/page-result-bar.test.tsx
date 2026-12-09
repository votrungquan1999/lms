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
 * one left blank. Grades are released to the student only when asked.
 */
async function seedHandedInTest({ released }: { released: boolean }) {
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
  for (const question of questions.slice(0, 3)) {
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
  }
  await s.testSubmissionService.submitTest(test.id, student.id);
  const scores = [100, 80, 0];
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
  mockStudentSession(student.id);
  return { s, course, test, student, questions };
}

async function renderTestPage(
  courseId: string,
  testId: string,
  from?: string | string[],
) {
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({ from }),
  });
  return render(ui);
}

describe("Feature: a graded result shows a pinned result bar", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("holds the test and course names, the score, the legend, Back to course and one coloured box per question", async () => {
    // Given a released result: 100, 80, 0 and a blank question
    const { course, test } = await seedHandedInTest({ released: true });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the bar names the test and course and gives the whole-number score
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByText("Midterm")).toBeInTheDocument();
    expect(within(bar).getByText("Algorithms")).toBeInTheDocument();
    expect(within(bar).getByText("45")).toBeInTheDocument();
    expect(within(bar).getByText("/ 100")).toBeInTheDocument();
    for (const word of ["Full marks", "Partly right", "Wrong"]) {
      expect(within(bar).getByText(word)).toBeInTheDocument();
    }
    expect(within(bar).queryByText("Not graded yet")).toBeNull();
    // And it links back to the course, with no timer or Submit test
    expect(
      within(bar).getByRole("link", { name: "Back to course" }),
    ).toHaveAttribute("href", `/student/courses/${course.id}`);
    expect(within(bar).queryByRole("timer")).toBeNull();
    expect(
      within(bar).queryByRole("button", { name: "Submit test" }),
    ).toBeNull();
    // And each box says its question's result, the first one current
    const boxes = within(bar).getAllByRole("link", { name: /^Question \d/ });
    expect(boxes.map((box) => box.getAttribute("aria-label"))).toEqual([
      "Question 1: 100 / 100, full marks, current",
      "Question 2: 80 / 100, partly right",
      "Question 3: 0 / 100, wrong",
      "Question 4: 0 / 100, wrong",
    ]);
    expect(boxes.map((box) => box.getAttribute("href"))).toEqual([
      "#question-1",
      "#question-2",
      "#question-3",
      "#question-4",
    ]);
  });

  it.each([
    ["home", "Back to My courses", "/student/dashboard"],
    ["results", "Back to All results", "/student/results"],
  ])(
    "sends the bar's back link to the page the student came from when from is %s",
    async (from, name, href) => {
      // Given a released result
      const { course, test } = await seedHandedInTest({ released: true });

      // When the student opens it from that page
      await renderTestPage(course.id, test.id, from);

      // Then the bar's back link names that page and goes there
      const bar = screen.getByRole("navigation", {
        name: "Question navigator",
      });
      expect(within(bar).getByRole("link", { name })).toHaveAttribute(
        "href",
        href,
      );
      expect(
        within(bar).queryByRole("link", { name: "Back to course" }),
      ).toBeNull();
    },
  );

  it.each([["elsewhere"], [["home", "results"]]])(
    "keeps Back to course when from is %j, which is not a single known origin",
    async (from) => {
      // Given a released result
      const { course, test } = await seedHandedInTest({ released: true });

      // When the student opens it with an unknown from
      await renderTestPage(course.id, test.id, from);

      // Then the bar's back link goes to the course
      const bar = screen.getByRole("navigation", {
        name: "Question navigator",
      });
      expect(
        within(bar).getByRole("link", { name: "Back to course" }),
      ).toHaveAttribute("href", `/student/courses/${course.id}`);
    },
  );

  it("shows no result bar, score or result word anywhere while the grades are not released to the student", async () => {
    // Given a graded hand-in whose grades the teacher has not released
    const { course, test } = await seedHandedInTest({ released: false });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then nothing says "/ 100" and the bar, which only waits, has no result word
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByText("Full marks")).toBeNull();
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
    expect(
      within(
        screen.getByRole("navigation", { name: "Question navigator" }),
      ).getByText("Not graded yet"),
    ).toBeInTheDocument();
  });

  it("shows the taking bar and no result bar or score while a redo is open over a released result", async () => {
    // Given a released result and a redo the teacher then asked for
    const { s, course, test, student } = await seedHandedInTest({
      released: true,
    });
    await s.redoRequestService.requestRedo(test.id, student.id, "admin");

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the bar is the taking bar, with no score and no result words
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    expect(within(bar).getByRole("status")).toHaveTextContent("3 / 4 answered");
    expect(
      within(bar).queryByRole("link", { name: "Back to course" }),
    ).toBeNull();
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByText("Full marks")).toBeNull();
  });

  it("falls back to the waiting page on the next render once the teacher withdraws the release", async () => {
    // Given a result the student could see: grades show right after hand-in
    const { s, course, test } = await seedHandedInTest({ released: true });
    const first = await renderTestPage(course.id, test.id);
    expect(
      screen.getByRole("navigation", { name: "Question navigator" }),
    ).toBeInTheDocument();
    first.unmount();

    // When the teacher switches the release off and the student reloads
    await s.testService.updateTestSettings(test.id, {
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: null,
      isPractice: false,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });
    await renderTestPage(course.id, test.id);

    // Then the bar only waits: no score and no result word
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
    expect(screen.queryByText("Full marks")).toBeNull();
    expect(
      within(
        screen.getByRole("navigation", { name: "Question navigator" }),
      ).getByText("Not graded yet"),
    ).toBeInTheDocument();
  });

  it("shows no result bar on a handed-in practice test", async () => {
    // Given a practice test the student answered and handed in
    const s = getTestServices();
    const course = await s.courseService.createCourse({
      title: "Algorithms",
      description: "",
      createdBy: "admin",
    });
    const test = await s.testService.createTest(course.id, {
      title: "Drill",
      description: "",
      createdBy: "admin",
      showGradeAfterSubmit: true,
    });
    await s.testService.updateTestSettings(test.id, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: null,
      isPractice: true,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });
    const question = await s.questionService.addQuestion(test.id, {
      title: "Alpha",
      content: "Explain Alpha.",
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
    await s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await s.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then no bar shows
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    expect(screen.queryByText(/\/\s*100/)).toBeNull();
  });

  it("shows no result bar or score card on a graded test the teacher then switched to practice", async () => {
    // Given a released result that the teacher then turns into a practice test
    const { s, course, test } = await seedHandedInTest({ released: true });
    await s.testService.updateTestSettings(test.id, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: null,
      isPractice: true,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then no result bar, score card or overall score shows
    expect(
      screen.queryByRole("navigation", { name: "Question navigator" }),
    ).toBeNull();
    expect(screen.queryByRole("region", { name: "Your score" })).toBeNull();
    expect(screen.queryByText("Your score")).toBeNull();
    expect(screen.queryByText("45")).toBeNull();
    expect(screen.queryByText("/ 100")).toBeNull();
  });

  it("hides each graded card's score badge on a graded test the teacher then switched to practice, as it hides the total", async () => {
    // Given a released result with cards graded 100, 80 and 0 that the teacher then turns into a practice test
    const { s, course, test } = await seedHandedInTest({ released: true });
    await s.testService.updateTestSettings(test.id, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: null,
      isPractice: true,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then each graded card still shows, with no "N / 100" badge on it
    expect(screen.getByText("Question 1: Alpha")).toBeInTheDocument();
    expect(screen.queryByText("100 / 100")).toBeNull();
    expect(screen.queryByText("80 / 100")).toBeNull();
    expect(screen.queryByText("0 / 100")).toBeNull();
  });

  it("lets each box land on its graded card, a focusable card that clears both bars", async () => {
    // Given a released result: three graded cards and one blank question
    const { course, test } = await seedHandedInTest({ released: true });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then every box's target exists, takes focus and keeps the jump margin
    for (const order of [1, 2, 3, 4]) {
      const card = document.getElementById(`question-${order}`);
      expect(card, `card for question ${order}`).not.toBeNull();
      expect(card).toHaveAttribute("tabindex", "-1");
      expect(card?.className).toContain(
        "scroll-mt-[var(--question-jump-offset,14rem)]",
      );
    }
  });

  it("shows the Graded badge in the bar's title row on a computer and keeps the header copy for a phone only", async () => {
    // Given a released result
    const { course, test } = await seedHandedInTest({ released: true });

    // When the student opens the test
    await renderTestPage(course.id, test.id);

    // Then the bar carries the badge, shown from 768px up
    const bar = screen.getByRole("navigation", { name: "Question navigator" });
    const inBar = within(bar).getByText("Graded");
    expect(inBar.closest(".md\\:inline-flex")).not.toBeNull();
    expect(inBar.closest(".hidden")).not.toBeNull();
    // And the page header's copy is hidden from 768px up
    const copies = screen.getAllByText("Graded");
    expect(copies).toHaveLength(2);
    const inHeader = copies.find((copy) => !bar.contains(copy));
    expect(inHeader?.closest(".md\\:hidden")).not.toBeNull();
  });
});
