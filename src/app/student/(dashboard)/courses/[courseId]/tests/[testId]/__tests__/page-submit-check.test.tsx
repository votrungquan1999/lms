// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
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
import { setScreenWidth } from "src/tests/screen-width";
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
 * Seeds a course, an untimed test with free-text questions and one enrolled,
 * signed-in student who has saved an answer to each question in `answered`.
 */
async function seedTest({
  questionCount,
  answered,
  isPractice = false,
}: {
  questionCount: number;
  answered: number[];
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
  const student = await s.studentService.createStudentDocument({
    authUserId: "auth-stu",
    username: "stu",
    name: "Stu",
    createdBy: "admin",
  });
  await s.enrollmentService.enrollStudent(course.id, student.id, "admin");
  for (let order = 1; order <= questionCount; order++) {
    const question = await s.questionService.addQuestion(test.id, {
      title: `Q${order}`,
      content: "Answer it.",
      createdBy: "admin",
    });
    if (answered.includes(order)) {
      await s.answerService.submitAnswer({
        testId: test.id,
        questionId: question.id,
        studentId: student.id,
        answer: { type: "free_text", text: "My answer" },
      });
    }
  }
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
}

describe("Student test page — submit check", () => {
  // These cases read the computer form of the check; the phone form has its own test.
  let restoreScreen: () => void;
  beforeEach(async () => {
    vi.clearAllMocks();
    restoreScreen = setScreenWidth(1280);
    await setupTestDb();
  });
  afterEach(async () => {
    restoreScreen();
    await teardownTestDb();
  });

  it("lists the unanswered and flagged questions as boxes, and still hands the test in", async () => {
    // Given a three-question test with only question 1 answered, and question 3 flagged
    const { s, courseId, testId, studentId } = await seedTest({
      questionCount: 3,
      answered: [1],
    });
    await openTestPage(courseId, testId);
    await userEvent.click(
      screen.getAllByRole("button", { name: "Flag for review" })[2],
    );

    // When the student presses Submit test in the bar
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));

    // Then the check says hand-in is final
    const check = await screen.findByRole("alertdialog");
    expect(
      within(check).getByRole("heading", { name: "Submit test for grading?" }),
    ).toBeInTheDocument();
    expect(check).toHaveTextContent(
      "You can't change your answers after you submit.",
    );

    // And lists the two unanswered questions as boxes that jump back
    const unanswered = within(check).getByRole("region", {
      name: "Not answered · 2",
    });
    expect(
      within(unanswered)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["2", "3"]);

    // And lists the flagged question
    const flagged = within(check).getByRole("region", {
      name: "Flagged for review · 1",
    });
    expect(
      within(flagged).getByRole("link", {
        name: "Go to question 3, not answered, flagged",
      }),
    ).toBeInTheDocument();

    // When the student submits anyway
    await userEvent.click(
      within(check).getByRole("button", { name: "Submit test" }),
    );

    // Then the test is handed in
    await waitFor(async () =>
      expect(
        await s.testSubmissionService.isTestSubmitted(testId, studentId),
      ).toBe(true),
    );
  });

  it("lists a question holding an answer that is typed but not saved under Not saved, and under Not answered when it has no saved answer", async () => {
    // Given a two-question test with question 1 saved
    const { courseId, testId } = await seedTest({
      questionCount: 2,
      answered: [1],
    });
    await openTestPage(courseId, testId);

    // When the student types into question 2 without pressing Save answer
    await userEvent.type(
      screen.getByPlaceholderText("Type your answer here..."),
      "a draft",
    );
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));

    // Then the check lists question 2 as not saved and as not answered
    const check = await screen.findByRole("alertdialog");
    const notSaved = within(check).getByRole("region", {
      name: "Not saved · 1",
    });
    expect(
      within(notSaved).getByRole("link", {
        name: "Go to question 2, not answered, not saved",
      }),
    ).toBeInTheDocument();
    expect(
      within(
        within(check).getByRole("region", { name: "Not answered · 1" }),
      ).getAllByRole("link"),
    ).toHaveLength(1);

    // And the check says to save them first
    expect(notSaved).toHaveTextContent(
      "Save these first, or your changes won't be handed in.",
    );
  });

  it("lists a saved choice under Not saved only once a different option is picked, not when Edit answer is merely opened", async () => {
    // Given a single-choice question whose saved answer is Paris
    const { s, courseId, testId, studentId } = await seedTest({
      questionCount: 0,
      answered: [],
    });
    const question = await s.questionService.addQuestion(testId, {
      title: "Capital",
      content: "Capital of France?",
      createdBy: "admin",
      type: "single_select",
      options: [
        { text: "Paris", isCorrect: true },
        { text: "Lyon", isCorrect: false },
      ],
    });
    const paris = question.options?.find((option) => option.text === "Paris");
    await s.answerService.submitAnswer({
      testId,
      questionId: question.id,
      studentId,
      answer: { type: "mc", selectedIds: [paris?.id ?? ""] },
    });
    await openTestPage(courseId, testId);

    // When the student opens Edit answer without changing the pick
    await userEvent.click(screen.getByRole("button", { name: "Edit answer" }));
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));

    // Then nothing is listed as not saved
    let check = await screen.findByRole("alertdialog");
    expect(
      within(check).queryByRole("region", { name: /^Not saved/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(check).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );

    // When the student picks Lyon instead, without saving
    await userEvent.click(screen.getByRole("radio", { name: "Lyon" }));
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));

    // Then the question is listed as answered but not saved
    check = await screen.findByRole("alertdialog");
    expect(
      within(
        within(check).getByRole("region", { name: "Not saved · 1" }),
      ).getByRole("link", { name: "Go to question 1, answered, not saved" }),
    ).toBeInTheDocument();
  });

  it("lists a saved answer that is being changed under Not saved only, and drops it when the change is cancelled", async () => {
    // Given a one-question test with a saved answer
    const { courseId, testId } = await seedTest({
      questionCount: 1,
      answered: [1],
    });
    await openTestPage(courseId, testId);

    // When the student edits the answer without saving and opens the check
    await userEvent.click(screen.getByRole("button", { name: "Edit answer" }));
    await userEvent.type(
      screen.getByPlaceholderText("Type your answer here..."),
      " plus more",
    );
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));

    // Then the question is not saved but not unanswered
    let check = await screen.findByRole("alertdialog");
    expect(
      within(check).getByRole("region", { name: "Not saved · 1" }),
    ).toBeInTheDocument();
    expect(
      within(check).queryByRole("region", { name: /^Not answered/ }),
    ).not.toBeInTheDocument();

    // When the student cancels the check and then the edit
    await userEvent.click(
      within(check).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Submit test" }));

    // Then nothing is listed as not saved
    check = await screen.findByRole("alertdialog");
    expect(
      within(check).queryByRole("region", { name: /^Not saved/ }),
    ).not.toBeInTheDocument();
  });
});

describe("Student test page — Submit test after the last question", () => {
  let restoreScreen: () => void;
  beforeEach(async () => {
    vi.clearAllMocks();
    restoreScreen = setScreenWidth(390);
    await setupTestDb();
  });
  afterEach(async () => {
    restoreScreen();
    await teardownTestDb();
  });

  /** The "Submit test" buttons that come after the given question's card. */
  function submitButtonsAfterQuestion(order: number) {
    const card = document.getElementById(`question-${order}`);
    if (!card) throw new Error(`question ${order} is not on the page`);
    return screen
      .queryAllByRole("button", { name: "Submit test" })
      .filter(
        (button) =>
          card.compareDocumentPosition(button) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      );
  }

  it("on a phone opens the same check, with the unanswered questions listed", async () => {
    // Given a two-question test with only question 1 answered
    const { s, courseId, testId, studentId } = await seedTest({
      questionCount: 2,
      answered: [1],
    });
    await openTestPage(courseId, testId);

    // When the student presses Submit test under the last question
    const buttons = submitButtonsAfterQuestion(2);
    expect(buttons).toHaveLength(1);
    await userEvent.click(buttons[0]);

    // Then the check warns about question 2 and nothing is handed in yet
    const check = await screen.findByRole("alertdialog");
    expect(check).toHaveTextContent("1 question unanswered.");
    expect(
      within(check).getByRole("region", { name: "Not answered · 1" }),
    ).toBeInTheDocument();
    expect(
      await s.testSubmissionService.isTestSubmitted(testId, studentId),
    ).toBe(false);
  });
});
