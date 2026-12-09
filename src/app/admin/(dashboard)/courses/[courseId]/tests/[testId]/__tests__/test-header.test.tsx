// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TestTabsLayout from "../(tabs)/layout";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../grading/actions", () => ({
  releaseTestAction: vi.fn(),
  releaseCorrectAnswersAction: vi.fn(),
}));

/**
 * Feature: the test header
 * As a teacher who opened a test with nothing to grade yet
 * I want the header to say so plainly
 * So that "Grade" never promises waiting work that is not there.
 */
describe("Feature: test header with nothing waiting", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  async function createEmptyTest() {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Quiz",
      description: "",
      createdBy: "admin",
    });
    return { services, course, test };
  }

  it("labels the Grade button plainly when no hand-in is waiting", async () => {
    // Given a test with a question and an enrolled student who has not handed in
    const { services, course, test } = await createEmptyTest();
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain",
      content: "Explain",
      createdBy: "admin",
    });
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

    // When the teacher opens the test
    render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then the button reads "Grade" with no waiting count
    const grade = screen.getByRole("link", { name: /^Grade/ });
    expect(grade).toHaveTextContent(/^Grade$/);
    expect(grade).not.toHaveClass("bg-primary");
    expect(grade).toHaveClass("border-border");
    expect(screen.getByText(/of 1 submitted/)).toHaveTextContent(
      /^0 of 1 submitted$/,
    );
  });

  it("counts a test with no questions and no students as zeros", async () => {
    // Given a brand-new test in a course nobody has joined
    const { course, test } = await createEmptyTest();

    // When the teacher opens the test
    render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then the counts line reads zeros and the button stays plain
    expect(screen.getByText(/of 0 submitted/)).toHaveTextContent(
      /^0 of 0 submitted$/,
    );
    expect(screen.getByRole("link", { name: /^Grade/ })).toHaveTextContent(
      /^Grade$/,
    );
  });

  it("tags a test with no questions as No questions yet beside its zero counts", async () => {
    // Given a test with no questions but one enrolled student
    const { services, course, test } = await createEmptyTest();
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

    // When the teacher opens the test
    render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then the tag sits beside the title and the line counts only hand-ins
    const heading = screen.getByRole("heading", { level: 1, name: "Quiz" });
    expect(heading.parentElement).toHaveTextContent("No questions yet");
    expect(screen.getByText(/of 1 submitted/)).toHaveTextContent(
      /^0 of 1 submitted$/,
    );
  });

  it("tags a timed test with its time limit beside the title and leaves an untimed one bare", async () => {
    // Given a test with a 45 minute limit and another with none
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const timed = await services.testService.createTest(course.id, {
      title: "Timed quiz",
      description: "",
      timeLimitMinutes: 45,
      createdBy: "admin",
    });
    const untimed = await services.testService.createTest(course.id, {
      title: "Open quiz",
      description: "",
      createdBy: "admin",
    });

    // When the teacher opens the timed test
    const { unmount } = render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: timed.id }),
      }),
    );

    // Then the tag sits beside the title
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Timed quiz",
    });
    expect(heading.parentElement).toHaveTextContent("Timed 45 min");
    unmount();

    // And the untimed test shows no tag
    render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: untimed.id }),
      }),
    );
    expect(screen.queryByText(/^Timed/)).not.toBeInTheDocument();
  });
  it("tells the teacher students can already see a test while a question is flagged", async () => {
    // Given a test whose written question has no model answer
    const { services, course, test } = await createEmptyTest();
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain",
      content: "Explain",
      createdBy: "admin",
    });

    // When the teacher opens the test
    render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then an amber line says students can already see it
    expect(
      screen.getByText("Students can already see this test."),
    ).toBeInTheDocument();
  });

  it("hides that line when no question is flagged", async () => {
    // Given a test whose only question has a model answer and an explanation
    const { services, course, test } = await createEmptyTest();
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain",
      content: "Explain",
      referenceAnswer: "Because.",
      explanation: "It is so.",
      createdBy: "admin",
    });

    // When the teacher opens the test
    render(
      await TestTabsLayout({
        children: null,
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then the line is not shown
    expect(
      screen.queryByText("Students can already see this test."),
    ).not.toBeInTheDocument();
  });
});
