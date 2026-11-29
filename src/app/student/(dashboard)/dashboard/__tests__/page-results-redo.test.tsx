// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { SingleSelectQuestion } from "src/lib/question-service";
import {
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import {
  addTest,
  handInAndGrade,
  seedStudentInCourse,
} from "src/tests/student-home-seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentDashboardPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
}));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
}));

beforeEach(async () => {
  await setupTestDb();
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/** Lets the next save land after the previous one, so save-time comparisons are strict. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

/**
 * Feature: An open redo keeps the hand-in it redoes as it was
 * As a student
 * I want the score my teacher released to stay as it was while I redo the test
 * So that nothing I or my teacher do during the redo shows me a score nobody released
 */
describe("Feature: Student dashboard keeps the redone hand-in during an open redo", () => {
  it("keeps the released score when the teacher marks choice answers after the student changed a choice during the redo", async () => {
    // Given a hand-in with a choice answered right and a free-text answer graded 60, released at 80
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Choice redo", {
      questions: 1,
    });
    const [written] = added.questions;
    const choice = (await services.questionService.addQuestion(added.test.id, {
      title: "Pick",
      content: "Choose.",
      createdBy: "admin-1",
      type: "single_select",
      options: [
        { text: "A", isCorrect: false },
        { text: "B", isCorrect: true },
      ],
    })) as SingleSelectQuestion;
    const optionId = (correct: boolean) =>
      choice.options.find((o) => o.isCorrect === correct)?.id ?? "";
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: written.id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: choice.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [optionId(true)] },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: added.test.id,
      questionId: written.id,
      studentId: student.id,
      score: 60,
      feedback: "",
      gradedBy: "admin-1",
    });
    await services.testService.releaseGrades(added.test.id, "admin-1");
    // And a redo during which she changes the choice to a wrong one
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await tick();
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: choice.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [optionId(false)] },
    });
    // And the teacher presses Mark choice answers on the test
    await services.testSubmissionService.markChoiceAnswersForHandIns(
      added.test.id,
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the result keeps the released 80, not the re-marked 30
    const card = screen.getByRole("link", { name: /Choice redo.*See result/ });
    expect(card).toHaveTextContent(/\D80\/ 100/);
    expect(card).toHaveTextContent("Redo requested");
  });

  it("keeps the released score when the teacher requests the redo again while it is still open", async () => {
    // Given a released 84 with a redo open over it
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Asked twice", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 84);
    await services.testService.releaseGrades(added.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    // And the teacher asks for the redo once more before she hands it in
    await tick();
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the result keeps the old 84 with Redo requested
    const card = screen.getByRole("link", { name: /Asked twice.*See result/ });
    expect(card).toHaveTextContent(/\D84\/ 100/);
    expect(card).toHaveTextContent("Redo requested");
  });

  it("keeps a result released to this student alone under an open redo, and shows none when only a classmate's was released", async () => {
    // Given two graded tests with a redo open on each; the first released to her alone, the second only to a classmate
    const { services, student, course } = await seedStudentInCourse();
    const classmate = await services.studentService.createStudentDocument({
      authUserId: "auth-2",
      username: "student-2",
      name: "Student Two",
      createdBy: "self-signup",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      classmate.id,
      "admin-1",
    );
    const mine = await addTest(services, course.id, "Mine alone", {
      questions: 1,
    });
    const theirs = await addTest(services, course.id, "Classmate alone", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, mine, 67);
    await handInAndGrade(services, student.id, theirs, 58);
    await handInAndGrade(services, classmate.id, theirs, 90);
    await services.testSubmissionService.releaseGradeToStudent(
      mine.test.id,
      student.id,
      "admin-1",
    );
    await services.testSubmissionService.releaseGradeToStudent(
      theirs.test.id,
      classmate.id,
      "admin-1",
    );
    for (const added of [mine, theirs]) {
      await services.redoRequestService.requestRedo(
        added.test.id,
        student.id,
        "admin-1",
      );
    }

    // When the home renders
    render(await StudentDashboardPage());

    // Then her own release keeps its 67 with Redo requested
    const card = screen.getByRole("link", { name: /Mine alone.*See result/ });
    expect(card).toHaveTextContent(/\D67\/ 100/);
    expect(card).toHaveTextContent("Redo requested");
    // And the test released only to her classmate shows no score of hers
    expect(
      screen.queryByRole("link", { name: /Classmate alone.*See result/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("58")).not.toBeInTheDocument();
  });

  it("shows no score when the student edits, during the redo, an answer the teacher had not graded yet", async () => {
    // Given a hand-in whose free-text answer is not graded, on a test whose grades are open to everyone
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Ungraded redo", {
      questions: 1,
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "my answer" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.testService.releaseGrades(added.test.id, "admin-1");
    // And a redo during which she edits that answer
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await tick();
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "edited during the redo" },
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then no list shows a score, and the test reads Redo requested
    expect(
      screen.queryByRole("heading", { name: "Recent results" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
    expect(screen.getByText("Ungraded redo").closest("li")).toHaveTextContent(
      "Redo requested",
    );
  });

  it("shows no score when a second redo opens before the first redo's hand-in is regraded and the student edits an answer again", async () => {
    // Given a released 80 and a first redo whose changed answer was handed in but not regraded
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Twice edited", {
      questions: 1,
    });
    const answer = (text: string) =>
      services.answerService.submitAnswer({
        testId: added.test.id,
        questionId: added.questions[0].id,
        studentId: student.id,
        answer: { type: "free_text", text },
      });
    await answer("my answer");
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      score: 80,
      feedback: "",
      gradedBy: "admin-1",
    });
    await services.testService.releaseGrades(added.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await tick();
    await answer("changed in the first redo");
    await services.testSubmissionService.deleteSubmission(
      added.test.id,
      student.id,
    );
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.redoRequestService.resolveRedoRequest(
      added.test.id,
      student.id,
    );
    // And a second redo during which she edits the answer once more
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await tick();
    await answer("changed in the second redo");

    // When the home renders
    render(await StudentDashboardPage());

    // Then the first attempt's 80 is in no list
    expect(
      screen.queryByRole("heading", { name: "Recent results" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
    expect(screen.getByText("Twice edited").closest("li")).toHaveTextContent(
      "Redo requested",
    );
  });
});
