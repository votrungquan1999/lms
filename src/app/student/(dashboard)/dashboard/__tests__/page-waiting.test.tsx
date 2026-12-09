// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { Db } from "mongodb";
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

let db: Db;

beforeEach(async () => {
  ({ db } = await setupTestDb());
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/** The Waiting for grades section, or null when the home has none. */
function waitingSection(): HTMLElement | null {
  const heading = screen.queryByRole("heading", {
    name: /^Waiting for grades/,
  });
  return heading ? (heading.closest("section") as HTMLElement) : null;
}

/**
 * Feature: The home lists tests waiting for grades
 * As a student
 * I want to see which tests I handed in that have no visible grade yet
 * So that I know they were received
 */
describe("Feature: Student dashboard lists tests waiting for grades", () => {
  it("lists a handed-in test the teacher has not graded, with its course and how long ago it was handed in", async () => {
    // Given a free-text test handed in two days ago and not graded
    const { services, student, course } =
      await seedStudentInCourse("Algebra I");
    const added = await addTest(services, course.id, "Oct 18 Test", {
      questions: 1,
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "done" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await db
      .collection("test_submission")
      .updateOne(
        { testId: added.test.id },
        { $set: { submittedAt: new Date(Date.now() - 49 * 60 * 60 * 1000) } },
      );

    // When the home renders
    render(await StudentDashboardPage());

    // Then it waits, quietly, with the course and the hand-in day
    const section = waitingSection();
    expect(section).not.toBeNull();
    expect(
      screen.getByRole("heading", { name: "Waiting for grades · 1" }),
    ).toBeInTheDocument();
    const row = within(section as HTMLElement).getByRole("link", {
      name: /Oct 18 Test/,
    });
    expect(row).toHaveTextContent("Algebra I · submitted 2 days ago");
    expect(row).toHaveTextContent("Submitted — waiting for grades");
    expect(row).toHaveAttribute(
      "href",
      `/student/courses/${course.id}/tests/${added.test.id}?from=home`,
    );
  });
  it("lists a fully graded test whose grades are not released, saying only that it waits", async () => {
    // Given a test the teacher graded but did not release
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Graded quietly", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 83);

    // When the home renders
    render(await StudentDashboardPage());

    // Then it waits like an ungraded one, with no score and no sign it was graded
    const section = waitingSection() as HTMLElement;
    expect(section).not.toBeNull();
    const row = within(section).getByRole("link", { name: /Graded quietly/ });
    expect(row).toHaveTextContent("Submitted — waiting for grades");
    expect(row.textContent).not.toMatch(/83/);
    expect(row.textContent).not.toMatch(/Graded\b(?! quietly)/);
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
  });

  it("leaves out a handed-in practice test", async () => {
    // Given a practice test that was handed in
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Practice drill", {
      questions: 1,
      isPractice: true,
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "tried" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);

    // When the home renders
    render(await StudentDashboardPage());

    // Then nothing waits
    expect(waitingSection()).toBeNull();
  });

  it("leaves out a released result and a test held by an open redo, and hides the section when nothing waits", async () => {
    // Given a released result, and a second released result with a redo open over it
    const { services, student, course } = await seedStudentInCourse();
    const released = await addTest(services, course.id, "Released", {
      questions: 1,
    });
    const redone = await addTest(services, course.id, "Held by redo", {
      questions: 1,
    });
    for (const added of [released, redone]) {
      await handInAndGrade(services, student.id, added, 90);
      await services.testService.releaseGrades(added.test.id, "admin-1");
    }
    await services.redoRequestService.requestRedo(
      redone.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the section is not on the page at all
    expect(waitingSection()).toBeNull();
  });

  it("leaves out another student's hand-in on the same test", async () => {
    // Given a classmate who handed in a test the signed-in student has not
    const { services, course } = await seedStudentInCourse();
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
    const added = await addTest(services, course.id, "Shared test", {
      questions: 1,
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: classmate.id,
      answer: { type: "free_text", text: "theirs" },
    });
    await services.testSubmissionService.submitTest(
      added.test.id,
      classmate.id,
    );

    // When the signed-in student's home renders
    render(await StudentDashboardPage());

    // Then the test is still theirs to do and nothing waits
    expect(waitingSection()).toBeNull();
    expect(screen.getByText("To do · 1")).toBeInTheDocument();
  });

  it("lists a handed-in redo under per-student release until the teacher releases it again", async () => {
    // Given a graded test released to this student alone, then a redo handed in with nothing changed
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Per-student release", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 88);
    await services.testSubmissionService.releaseGradeToStudent(
      added.test.id,
      student.id,
      "admin-1",
    );
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await services.testSubmissionService.deleteSubmission(
      added.test.id,
      student.id,
    );
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.redoRequestService.resolveRedoRequest(
      added.test.id,
      student.id,
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the new hand-in waits for the teacher's release, with no score shown
    const section = waitingSection() as HTMLElement;
    expect(section).not.toBeNull();
    expect(
      within(section).getByRole("link", { name: /Per-student release/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
  });

  it.each([
    ["the teacher released it to everyone", "released"],
    ["the test shows grades on hand-in", "on-submit"],
  ] as const)(
    "shows a handed-in redo straight in Recent results, not under Waiting, when %s",
    async (_, release) => {
      // Given a test whose grades the whole class sees, then a redo handed in with nothing changed
      const { services, student, course } = await seedStudentInCourse();
      const added = await addTest(services, course.id, "Whole-test release", {
        questions: 1,
      });
      await handInAndGrade(services, student.id, added, 88);
      if (release === "released") {
        await services.testService.releaseGrades(added.test.id, "admin-1");
      } else {
        await services.testService.updateTestSettings(added.test.id, {
          showGradeAfterSubmit: true,
          showCorrectAnswerAfterSubmit: false,
          timeLimitMinutes: null,
          isPractice: false,
          answerRevealMode: "diff",
          updatedBy: "admin-1",
        });
      }
      await services.redoRequestService.requestRedo(
        added.test.id,
        student.id,
        "admin-1",
      );
      await services.testSubmissionService.deleteSubmission(
        added.test.id,
        student.id,
      );
      await services.testSubmissionService.submitTest(
        added.test.id,
        student.id,
      );
      await services.redoRequestService.resolveRedoRequest(
        added.test.id,
        student.id,
      );

      // When the home renders
      render(await StudentDashboardPage());

      // Then the new score shows at once
      expect(waitingSection()).toBeNull();
      expect(
        screen.getByRole("link", { name: /Whole-test release.*See result/ }),
      ).toHaveTextContent("88");
    },
  );

  it("keeps a redo under Waiting while a rewritten answer is ungraded, then shows its new score once it is graded", async () => {
    // Given a test released to everyone, and a redo handed in with a rewritten written answer
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Rewritten answer", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 60);
    await services.testService.releaseGrades(added.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );
    await services.testSubmissionService.deleteSubmission(
      added.test.id,
      student.id,
    );
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "a better answer" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    await services.redoRequestService.resolveRedoRequest(
      added.test.id,
      student.id,
    );

    // When the home renders
    const waiting = render(await StudentDashboardPage());

    // Then it waits, with no score anywhere
    expect(
      within(waitingSection() as HTMLElement).getByRole("link", {
        name: /Rewritten answer/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/See result/)).not.toBeInTheDocument();
    waiting.unmount();

    // And once the teacher grades the new answer, the new score shows and nothing waits
    await services.gradeService.gradeQuestion({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      score: 91,
      feedback: "",
      gradedBy: "admin-1",
    });
    render(await StudentDashboardPage());
    expect(waitingSection()).toBeNull();
    expect(
      screen.getByRole("link", { name: /Rewritten answer.*See result/ }),
    ).toHaveTextContent("91");
  });
});
