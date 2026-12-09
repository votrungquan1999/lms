// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { Db } from "mongodb";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GradingVariantPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock("src/lib/auth-singleton", () => ({ getAuthService: vi.fn() }));
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions",
  () => ({
    setTestFeedbackAction: vi.fn(),
    releaseCorrectAnswersAction: vi.fn(),
    requestRedoAction: vi.fn(),
    saveAndNextAction: vi.fn(),
  }),
);

/** A student who handed in a test with one question in each state the row can show. */
async function seedOneOfEachState({ withBlank = true } = {}) {
  const services = getTestServices();
  const course = await services.courseService.createCourse({
    title: "Algebra",
    description: "",
    createdBy: "admin",
  });
  const test = await services.testService.createTest(course.id, {
    title: "Midterm",
    description: "",
    createdBy: "admin",
  });
  const choice = (title: string) =>
    services.questionService.addQuestion(test.id, {
      type: "single_select",
      title,
      content: "",
      createdBy: "admin",
      options: [
        { text: "One", isCorrect: true },
        { text: "Two", isCorrect: false },
      ],
    });
  const written = (title: string) =>
    services.questionService.addQuestion(test.id, {
      type: "free_text",
      title,
      content: "",
      createdBy: "admin",
    });
  const q1 = await choice("Right choice");
  const q2 = await choice("Half choice");
  const q3 = await choice("Wrong choice");
  const q4 = await written("Graded written");
  const q5 = await written("Waiting written");
  const q6 = withBlank ? await written("Left blank") : null;
  const student = await services.studentService.createStudentDocument({
    authUserId: "auth-olive",
    username: "olive",
    name: "Olive",
    createdBy: "admin",
  });
  await services.enrollmentService.enrollStudent(
    course.id,
    student.id,
    "admin",
  );
  for (const q of [q1, q2, q3]) {
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [q.options?.[0]?.id ?? ""] },
    });
  }
  for (const q of [q4, q5]) {
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: q.id,
      studentId: student.id,
      answer: { type: "free_text", text: "an answer" },
    });
  }
  await services.testSubmissionService.submitTest(test.id, student.id);
  for (const [q, score] of [
    [q1, 100],
    [q2, 50],
    [q3, 0],
    [q4, 80],
  ] as const) {
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: q.id,
      studentId: student.id,
      score,
      feedback: "",
      gradedBy: "admin",
    });
  }
  return {
    test,
    student,
    questions: [q1, q2, q3, q4, q5, ...(q6 ? [q6] : [])],
  };
}

let db: Db;

describe("Feature: the question number row", () => {
  beforeEach(async () => {
    ({ db } = await setupTestDb());
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows one box per question in its state for this student, rings the current one and links each to its question", async () => {
    const { test, student, questions } = await seedOneOfEachState();
    const [q1, , , , q5] = questions;

    // When: the teacher opens the fifth answer
    render(
      await GradingVariantPage({
        params: Promise.resolve({ testId: test.id }),
        searchParams: Promise.resolve({
          studentId: student.id,
          questionId: q5.id,
        }),
      }),
    );

    // Then: each box carries its question number and state
    for (const name of [
      "Q1 correct",
      "Q2 partly right",
      "Q3 wrong",
      "Q4 graded",
      "Q5 needs grading",
      "Q6 blank",
    ]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    // And: the current box is marked and every box opens its own question
    expect(
      screen.getByRole("link", { name: "Q5 needs grading" }),
    ).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Q1 correct" })).toHaveAttribute(
      "href",
      expect.stringContaining(`questionId=${q1.id}`),
    );
    // And: the legend counts each state, a teacher-graded written box under its score colour
    const legendItems = [...screen.getByTestId("question-row-legend").children];
    expect(legendItems.map((item) => item.textContent)).toEqual([
      "Correct 1",
      "Wrong 1",
      "Partly right 2",
      "Needs grade 1",
      "Blank 1",
    ]);
    // And: each score colour wears its box colour in a swatch
    expect(legendItems[0].firstElementChild).toHaveClass("bg-green-100");
    expect(legendItems[1].firstElementChild).toHaveClass("bg-red-100");
    expect(legendItems[2].firstElementChild).toHaveClass("bg-sky-100");
  });

  it("counts a graded box that has no score colour under Graded by you", async () => {
    // Given a handed-in student whose answer has no content to grade, so the box is graded without a score
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Algebra",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Midterm",
      description: "",
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Written",
      content: "",
      createdBy: "admin",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-gus",
      username: "gus",
      name: "Gus",
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin",
    );
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "an answer" },
    });
    // The service refuses an empty answer, so the content is emptied in the database
    await db
      .collection("answer")
      .updateOne(
        { testId: test.id, studentId: student.id },
        { $set: { answer: { type: "image", mediaKeys: [] } } },
      );
    await services.testSubmissionService.submitTest(test.id, student.id);

    // When the teacher opens the page
    render(
      await GradingVariantPage({
        params: Promise.resolve({ testId: test.id }),
        searchParams: Promise.resolve({
          studentId: student.id,
          questionId: question.id,
        }),
      }),
    );

    // Then the legend counts it under Graded by you, wearing the graded box colour
    const legendItems = [...screen.getByTestId("question-row-legend").children];
    expect(legendItems.map((item) => item.textContent)).toEqual([
      "Graded by you 1",
    ]);
    expect(legendItems[0].firstElementChild).toHaveClass("bg-green-100");
  });

  it("leaves a state out of the legend when no question is in it", async () => {
    // Given: a graded test where every question was answered, so none is blank
    const { test, student, questions } = await seedOneOfEachState({
      withBlank: false,
    });

    // When: the teacher opens the page
    render(
      await GradingVariantPage({
        params: Promise.resolve({ testId: test.id }),
        searchParams: Promise.resolve({
          studentId: student.id,
          questionId: questions[4].id,
        }),
      }),
    );

    // Then: the legend lists the states that have questions and skips Blank
    const legend = screen.getByTestId("question-row-legend");
    expect(legend).toHaveTextContent("Needs grade 1");
    expect(legend).not.toHaveTextContent("Blank");
  });

  it("colours a teacher-graded written box by its score and keeps the graded marker", async () => {
    const { test, student, questions } = await seedOneOfEachState();

    // When: the teacher opens the page
    render(
      await GradingVariantPage({
        params: Promise.resolve({ testId: test.id }),
        searchParams: Promise.resolve({
          studentId: student.id,
          questionId: questions[4].id,
        }),
      }),
    );

    // Then: the written box graded 80 wears the partly-right colour, not the full-marks one
    const box = screen.getByRole("link", { name: "Q4 graded" });
    expect(box).toHaveClass("bg-sky-100");
    expect(box).not.toHaveClass("bg-green-100");
  });
});
