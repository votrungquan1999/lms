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

// Same auth-singleton mock plumbing as page.test.tsx / page-practice-reveal.test.tsx.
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
 * Seeds a course + practice test + 2 single_select MC questions (each with
 * a correct/wrong option pair) + 1 enrolled student. Two questions let tests
 * distinguish a per-question reveal gate from a per-test one (Step 12).
 */
async function seedPracticeMcScenario() {
  const services = getTestServices();
  const course = await services.courseService.createCourse({
    title: "Course",
    description: "",
    createdBy: "admin",
  });
  const test = await services.testService.createTest(course.id, {
    title: "Test",
    description: "",
    createdBy: "admin",
    isPractice: true,
  });
  const question1 = await services.questionService.addQuestion(test.id, {
    title: "Q1",
    content: "Pick one",
    createdBy: "admin",
    type: "single_select",
    explanation: "A is right because it names the capital.",
    options: [
      { text: "A (correct)", isCorrect: true },
      { text: "B (wrong)", isCorrect: false },
    ],
  });
  const question2 = await services.questionService.addQuestion(test.id, {
    title: "Q2",
    content: "Pick one",
    createdBy: "admin",
    type: "single_select",
    explanation: "C is right because it is the larger one.",
    options: [
      { text: "C (correct)", isCorrect: true },
      { text: "D (wrong)", isCorrect: false },
    ],
  });
  const [correctOption1, wrongOption1] = question1.options as McOption[];
  const [correctOption2, wrongOption2] = question2.options as McOption[];

  const student = await services.studentService.createStudentDocument({
    authUserId: "auth-1",
    username: "u1",
    name: "Stu",
    createdBy: "admin",
  });
  await services.enrollmentService.enrollStudent(
    course.id,
    student.id,
    "admin",
  );

  return {
    services,
    course,
    test,
    question1,
    question2,
    correctOption1,
    wrongOption1,
    correctOption2,
    wrongOption2,
    student,
  };
}

describe("Feature: Student test page — practice-mode reveal (MC, per-question)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("marks a wrong pick 'Not quite' with the right option and the explanation in the question's answer region", async () => {
    const {
      services,
      course,
      test,
      question1,
      correctOption1,
      wrongOption1,
      student,
    } = await seedPracticeMcScenario();
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question1.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongOption1.id] },
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    const region = screen.getByRole("region", {
      name: "Answer for question 1",
    });
    expect(within(region).getByText("Not quite")).toBeInTheDocument();
    expect(
      within(region).getByText("Press Edit answer to try again."),
    ).toBeInTheDocument();
    const wrong = within(region).getByTestId(`mc-option-${wrongOption1.id}`);
    expect(wrong).toHaveAttribute("data-state", "selected-wrong");
    expect(wrong).toHaveTextContent("Your answer");
    const right = within(region).getByTestId(`mc-option-${correctOption1.id}`);
    expect(right).toHaveAttribute("data-state", "missed-correct");
    expect(right).toHaveTextContent("Correct answer");
    expect(
      within(region).getByText("A is right because it names the capital."),
    ).toBeInTheDocument();
  });

  it("leaves out the 'Press Edit answer' hint under a wrong pick once the practice test is handed in, where the card has no Edit answer button", async () => {
    // Given a practice test handed in with a wrong pick on question 1
    const { services, course, test, question1, wrongOption1, student } =
      await seedPracticeMcScenario();
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question1.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongOption1.id] },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    mockStudentSession(student.id);

    // When the student opens the handed-in test
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Then the verdict still shows, with no Edit answer button and no hint pointing at one
    const region = screen.getByRole("region", {
      name: "Answer for question 1",
    });
    expect(within(region).getByText("Not quite")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /edit answer/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Press Edit answer to try again."),
    ).not.toBeInTheDocument();
  });

  it("says Correct for a multiple-choice question only when the picks equal the right options, and Not quite for a partial pick", async () => {
    const { services, course, test, student } = await seedPracticeMcScenario();
    const addMulti = (title: string) =>
      services.questionService.addQuestion(test.id, {
        title,
        content: "Pick all that apply",
        createdBy: "admin",
        type: "multi_select",
        mcGradingStrategy: "all_or_nothing",
        options: [
          { text: `${title} one (correct)`, isCorrect: true },
          { text: `${title} two (correct)`, isCorrect: true },
          { text: `${title} three (wrong)`, isCorrect: false },
        ],
      });
    const exact = await addMulti("Q3");
    const partial = await addMulti("Q4");
    const [exactOne, exactTwo] = exact.options as McOption[];
    const [partialOne] = partial.options as McOption[];
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: exact.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [exactOne.id, exactTwo.id] },
    });
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: partial.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [partialOne.id] },
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    const exactRegion = screen.getByRole("region", {
      name: "Answer for question 3",
    });
    expect(within(exactRegion).getByText("Correct")).toBeInTheDocument();
    expect(within(exactRegion).queryByText("Not quite")).toBeNull();
    const partialRegion = screen.getByRole("region", {
      name: "Answer for question 4",
    });
    expect(within(partialRegion).getByText("Not quite")).toBeInTheDocument();
  });

  it("says Not quite for a multiple-choice pick that holds every right option plus a wrong one", async () => {
    const { services, course, test, student } = await seedPracticeMcScenario();
    const question = await services.questionService.addQuestion(test.id, {
      title: "Q3",
      content: "Pick all that apply",
      createdBy: "admin",
      type: "multi_select",
      mcGradingStrategy: "all_or_nothing",
      options: [
        { text: "Q3 one (correct)", isCorrect: true },
        { text: "Q3 two (correct)", isCorrect: true },
        { text: "Q3 three (wrong)", isCorrect: false },
      ],
    });
    const [rightOne, rightTwo, wrong] = question.options as McOption[];
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: {
        type: "mc",
        selectedIds: [rightOne.id, rightTwo.id, wrong.id],
      },
    });
    mockStudentSession(student.id);

    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
        searchParams: Promise.resolve({}),
      }),
    );

    const region = screen.getByRole("region", {
      name: "Answer for question 3",
    });
    expect(within(region).getByText("Not quite")).toBeInTheDocument();
    expect(within(region).queryByText("Correct")).toBeNull();
  });

  it("reveals whether the MC answer was correct right after submitting that question, while the whole test stays unsubmitted", async () => {
    const {
      services,
      course,
      test,
      question1,
      correctOption1,
      wrongOption1,
      student,
    } = await seedPracticeMcScenario();

    // Submit only this question's answer — no whole-test finalize.
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question1.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongOption1.id] },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Revealed with no whole-test submit, so the reveal is per-question.
    const region = screen.getByRole("region", {
      name: "Answer for question 1",
    });
    expect(
      within(region).getByTestId(`mc-option-${correctOption1.id}`),
    ).toHaveAttribute("data-state", "missed-correct");
    // The whole-test Submit control must still be present (D4) — finalize
    // stays optional, this isn't tested exhaustively here (Step 14's job),
    // just confirmed as a sanity check that we're in the pre-finalize state.
    expect(
      screen.getByRole("button", { name: "Submit test" }),
    ).toBeInTheDocument();
  });

  it("never reveals MC correctness for a practice question before the student answers it, even when a sibling question in the same test is already revealed", async () => {
    const {
      services,
      course,
      test,
      question1,
      correctOption1,
      wrongOption1,
      correctOption2,
      student,
    } = await seedPracticeMcScenario();

    // Answer only Q1 — Q2 is deliberately left unanswered.
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question1.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [wrongOption1.id] },
    });

    mockStudentSession(student.id);

    const ui = await StudentTestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
      searchParams: Promise.resolve({}),
    });
    render(ui);

    // Q1 is answered, so its region shows the key.
    expect(
      within(
        screen.getByRole("region", { name: "Answer for question 1" }),
      ).getByTestId(`mc-option-${correctOption1.id}`),
    ).toBeInTheDocument();
    // Q2 is unanswered: its card carries no marks, tags or explanation.
    const q2Card = document.getElementById("question-2") as HTMLElement;
    expect(q2Card).not.toBeNull();
    expect(
      screen.queryByRole("region", { name: "Answer for question 2" }),
    ).toBeNull();
    expect(within(q2Card).queryByText("Correct answer")).toBeNull();
    expect(within(q2Card).queryByText("Your answer · Correct")).toBeNull();
    expect(
      screen.queryByText("C is right because it is the larger one."),
    ).toBeNull();
    expect(screen.queryByTestId(`mc-option-${correctOption2.id}`)).toBeNull();
  });
});
