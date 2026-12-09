// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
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

/**
 * Feature: The home shows the newest released results
 * As a student
 * I want my released scores near the top of my home
 * So that I see how I did without opening each course
 */
describe("Feature: Student dashboard shows recent results", () => {
  it("shows a released result with its score, its course and a link to the test, under Recent results", async () => {
    // Given a graded test whose grades the teacher released
    const { services, student, course } =
      await seedStudentInCourse("Algebra I");
    const added = await addTest(services, course.id, "Sep 27 Test", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 91);
    await services.testService.releaseGrades(added.test.id, "admin-1");

    // When the home renders
    render(await StudentDashboardPage());

    // Then Recent results shows the card
    const section = screen
      .getByRole("heading", { level: 2, name: "Recent results" })
      .closest("section");
    expect(section).not.toBeNull();
    const card = within(section as HTMLElement).getByRole("link", {
      name: /Sep 27 Test/,
    });
    expect(card).toHaveTextContent("91");
    expect(card).toHaveTextContent("/ 100");
    expect(card).toHaveTextContent("Algebra I");
    expect(card).toHaveTextContent("See result");
    expect(card).toHaveAttribute(
      "href",
      `/student/courses/${course.id}/tests/${added.test.id}?from=home`,
    );
  });
  it("shows a result the teacher released to this student alone, with its score", async () => {
    // Given a graded test released to her alone, and its twin released to nobody
    const { services, student, course } = await seedStudentInCourse();
    const mine = await addTest(services, course.id, "Released to me", {
      questions: 1,
    });
    const nobody = await addTest(services, course.id, "Released to nobody", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, mine, 73);
    await handInAndGrade(services, student.id, nobody, 61);
    await services.testSubmissionService.releaseGradeToStudent(
      mine.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then only the result released to her shows, with its score
    const section = screen
      .getByRole("heading", { level: 2, name: "Recent results" })
      .closest("section") as HTMLElement;
    const card = within(section).getByRole("link", {
      name: /Released to me.*See result/,
    });
    expect(card).toHaveTextContent(/\D73\/ 100/);
    expect(
      within(section).queryByText("Released to nobody"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("61")).not.toBeInTheDocument();
  });

  it("never shows a graded test the teacher has not released, even with an open redo over it", async () => {
    // Given a fully graded test with no release, and a second one with a redo open over it
    const { services, student, course } = await seedStudentInCourse();
    const plain = await addTest(services, course.id, "Plain unreleased", {
      questions: 1,
    });
    const redone = await addTest(services, course.id, "Redo unreleased", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, plain, 80);
    await handInAndGrade(services, student.id, redone, 80);
    await services.redoRequestService.requestRedo(
      redone.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then there is no Recent results section and no score anywhere
    expect(
      screen.queryByRole("heading", { name: "Recent results" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
    // And the redo test is still offered as work to do
    expect(screen.getByText("Redo unreleased")).toBeInTheDocument();
  });

  it("keeps a released result under an open redo with its old score and an amber Redo requested", async () => {
    // Given a released result and a redo requested over it
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Fractions", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 84);
    await services.testService.releaseGrades(added.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the card keeps the old score and says a redo is requested
    const card = screen.getByRole("link", { name: /Fractions.*See result/ });
    expect(card).toHaveTextContent("84");
    expect(card).toHaveTextContent("Redo requested");
    // And the phone "· Graded" word is gone, since Redo requested outranks it
    expect(card).not.toHaveTextContent("Graded");
  });

  it("lists no result when a second redo is requested before the first redo's new answers are regraded", async () => {
    // Given a released 80, a first redo whose changed answer was handed in but not regraded
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Twice redone", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 80);
    await services.testService.releaseGrades(added.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "changed answer" },
    });
    await services.testSubmissionService.deleteSubmission(
      added.test.id,
      student.id,
    );
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.redoRequestService.resolveRedoRequest(
      added.test.id,
      student.id,
    );
    // And the teacher asks for a second redo before regrading
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the old score is in no list and the test reads Redo requested
    expect(
      screen.queryByRole("heading", { name: "Recent results" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
    const toDo = screen
      .getByRole("heading", { name: /To do/ })
      .closest("section") as HTMLElement;
    const row = within(toDo).getByText("Twice redone").closest("li");
    expect(row).toHaveTextContent("Redo requested");
    expect(row).not.toHaveTextContent("80");
  });

  it("keeps the old score when a question left blank in the hand-in is answered during the redo", async () => {
    // Given a released hand-in that answered one question and left the other blank
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Two parts", {
      questions: 2,
    });
    const [first, blank] = added.questions;
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: first.id,
      studentId: student.id,
      answer: { type: "free_text", text: "answered" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.gradeService.gradeQuestion({
      testId: added.test.id,
      questionId: first.id,
      studentId: student.id,
      score: 100,
      feedback: "",
      gradedBy: "admin-1",
    });
    await services.testService.releaseGrades(added.test.id, "admin-1");
    // And a redo during which she answers the blank question
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: blank.id,
      studentId: student.id,
      answer: { type: "free_text", text: "now answered" },
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then the old result is still listed, scored on the answers it had (1 of 2 questions)
    const card = screen.getByRole("link", { name: /Two parts.*See result/ });
    expect(card).toHaveTextContent("50");
    expect(card).toHaveTextContent("Redo requested");
  });

  it("keeps the old score when an answer given before the hand-in is edited during the first redo", async () => {
    // Given a released 84 and a redo requested over it
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Edited in redo", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 84);
    await services.testService.releaseGrades(added.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    // And she edits the answer she had already given, saved after the hand-in
    await new Promise((resolve) => setTimeout(resolve, 20));
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "edited during the redo" },
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then Recent results keeps the old score with Redo requested
    const section = screen
      .getByRole("heading", { level: 2, name: "Recent results" })
      .closest("section") as HTMLElement;
    const card = within(section).getByRole("link", {
      name: /Edited in redo.*See result/,
    });
    expect(card).toHaveTextContent("84");
    expect(card).toHaveTextContent("Redo requested");
  });

  it("leaves out a practice test, another student's result and a course the student is not in", async () => {
    // Given a practice test, a classmate's released result and the student's own result in a course they are not enrolled in
    const { services, student, course } =
      await seedStudentInCourse("Algebra I");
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
    const practice = await addTest(services, course.id, "Practice drill", {
      questions: 1,
      isPractice: true,
    });
    await handInAndGrade(services, student.id, practice, 70);
    await services.testService.releaseGrades(practice.test.id, "admin-1");
    const classmates = await addTest(services, course.id, "Classmate only", {
      questions: 1,
    });
    await handInAndGrade(services, classmate.id, classmates, 95);
    await services.testService.releaseGrades(classmates.test.id, "admin-1");
    const other = await services.courseService.createCourse({
      title: "Not mine",
      description: "",
      createdBy: "admin-1",
    });
    const elsewhere = await addTest(services, other.id, "Elsewhere", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, elsewhere, 60);
    await services.testService.releaseGrades(elsewhere.test.id, "admin-1");
    // And one real released result so the section exists
    const mine = await addTest(services, course.id, "Mine", { questions: 1 });
    await handInAndGrade(services, student.id, mine, 88);
    await services.testService.releaseGrades(mine.test.id, "admin-1");

    // When the home renders
    render(await StudentDashboardPage());

    // Then only her own released, non-practice result in her course shows
    const section = screen
      .getByRole("heading", { name: "Recent results" })
      .closest("section") as HTMLElement;
    expect(within(section).getAllByRole("link")).toHaveLength(1);
    expect(within(section).getByText("Mine")).toBeInTheDocument();
    expect(within(section).queryByText("95")).not.toBeInTheDocument();
    expect(
      within(section).queryByText("Classmate only"),
    ).not.toBeInTheDocument();
    expect(
      within(section).queryByText("Practice drill"),
    ).not.toBeInTheDocument();
    // And nothing of the course she is not in shows anywhere
    expect(screen.queryByText("Elsewhere")).not.toBeInTheDocument();
    expect(screen.queryByText("Not mine")).not.toBeInTheDocument();
  });

  it("shows the three newest releases and links to all of them when there are four", async () => {
    // Given four released results, released one after another
    const { services, student, course } = await seedStudentInCourse();
    for (const title of ["First", "Second", "Third", "Fourth"]) {
      const added = await addTest(services, course.id, title, {
        questions: 1,
      });
      await handInAndGrade(services, student.id, added, 70);
      await services.testService.releaseGrades(added.test.id, "admin-1");
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    // When the home renders
    render(await StudentDashboardPage());

    // Then the newest three show, newest first, with a link to the full list of four
    const section = screen
      .getByRole("heading", { name: "Recent results" })
      .closest("section") as HTMLElement;
    const cards = within(section)
      .getAllByRole("link")
      .filter((a) => /See result/.test(a.textContent ?? ""));
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining("Fourth"),
      expect.stringContaining("Third"),
      expect.stringContaining("Second"),
    ]);
    expect(
      within(section).getByRole("link", { name: "See all 4 ›" }),
    ).toHaveAttribute("href", "/student/results");
  });

  it("moves a released result to the top when the teacher regrades it after the newer one was released", async () => {
    // Given an older and a newer released result
    const { services, student, course } = await seedStudentInCourse();
    const older = await addTest(services, course.id, "Older test", {
      questions: 1,
    });
    const newer = await addTest(services, course.id, "Newer test", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, older, 70);
    await services.testService.releaseGrades(older.test.id, "admin-1");
    await new Promise((resolve) => setTimeout(resolve, 10));
    await handInAndGrade(services, student.id, newer, 70);
    await services.testService.releaseGrades(newer.test.id, "admin-1");
    await new Promise((resolve) => setTimeout(resolve, 10));
    // And the teacher saves a new grade on the older one
    await services.gradeService.gradeQuestion({
      testId: older.test.id,
      questionId: older.questions[0].id,
      studentId: student.id,
      score: 75,
      feedback: "",
      gradedBy: "admin-1",
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then the regraded result comes first
    const section = screen
      .getByRole("heading", { name: "Recent results" })
      .closest("section") as HTMLElement;
    const cards = within(section)
      .getAllByRole("link")
      .filter((a) => /See result/.test(a.textContent ?? ""));
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining("Older test"),
      expect.stringContaining("Newer test"),
    ]);
  });

  it("drops a result at once when its show-grades-on-submit setting is turned off", async () => {
    // Given a result visible only because grades show on submit
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Open on submit", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 90);
    await services.testService.updateTestSettings(added.test.id, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: null,
      isPractice: false,
      answerRevealMode: "plain",
      updatedBy: "admin-1",
    });
    const { unmount } = render(await StudentDashboardPage());
    expect(screen.getByText("Open on submit")).toBeInTheDocument();
    unmount();

    // When the teacher turns the setting off
    await services.testService.updateTestSettings(added.test.id, {
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: null,
      isPractice: false,
      answerRevealMode: "plain",
      updatedBy: "admin-1",
    });
    render(await StudentDashboardPage());

    // Then the result leaves Recent results, and the test now waits for its grade
    expect(
      screen.queryByRole("heading", { name: "Recent results" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("90")).not.toBeInTheDocument();
    const waiting = screen
      .getByRole("heading", { level: 2, name: "Waiting for grades · 1" })
      .closest("section") as HTMLElement;
    expect(
      within(waiting).getByRole("link", { name: /Open on submit/ }),
    ).toBeInTheDocument();
  });
});
