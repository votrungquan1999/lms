// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GradingHubPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock("src/lib/auth-singleton", () => ({ getAuthService: vi.fn() }));

describe("Feature: To grade page", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lists a test with a submission waiting under its course, with the two grading links and no filter pills", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Alpha",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Quiz",
      description: "",
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Q",
      content: "Q",
      createdBy: "admin",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-ann",
      username: "ann",
      name: "Ann",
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
      answer: { type: "free_text", text: "x" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);

    render(await GradingHubPage());

    expect(
      screen.getByRole("heading", { name: "To grade" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 submission waiting")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Needs grading (1 test)" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/fully graded/)).toBeNull();
    const row = within(screen.getByTestId(`hub-test-card-${test.id}`));
    expect(row.getByRole("link", { name: "Quiz" })).toHaveAttribute(
      "href",
      `/admin/courses/${course.id}/tests/${test.id}`,
    );
    expect(
      row.getByText("Ann submitted today", { exact: false }),
    ).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Continue grading" })).toHaveAttribute(
      "href",
      `/admin/grading/${test.id}`,
    );
    expect(row.getByRole("link", { name: "By question" })).toHaveAttribute(
      "href",
      `/admin/grading/${test.id}?mode=question`,
    );
    expect(
      screen.queryByRole("navigation", { name: "Filter tests" }),
    ).toBeNull();
  });
  /** Seeds a test where Ann (and any extra graded student) is fully graded and Bob's hand-in still waits. */
  async function seedOneGradedOneWaiting(
    showGradeAfterSubmit: boolean,
    extraGradedNames: string[] = [],
  ) {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Alpha",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Quiz",
      description: "",
      showGradeAfterSubmit,
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Q",
      content: "Q",
      createdBy: "admin",
    });
    for (const [name, graded] of [
      ["ann", true],
      ...extraGradedNames.map((extra) => [extra, true] as const),
      ["bob", false],
    ] as const) {
      const student = await services.studentService.createStudentDocument({
        authUserId: `auth-${name}`,
        username: name,
        name,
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
        answer: { type: "free_text", text: "x" },
      });
      await services.testSubmissionService.submitTest(test.id, student.id);
      if (graded) {
        await services.gradeService.gradeQuestion({
          testId: test.id,
          questionId: question.id,
          studentId: student.id,
          score: 1,
          feedback: "ok",
          gradedBy: "admin",
        });
      }
    }
  }

  it("lists a test whose graded students cannot see their grades yet, linking to its Submissions tab, counting students in the heading and in the line, and never says there is nothing to release", async () => {
    await seedOneGradedOneWaiting(false, ["cy"]);
    const test = await getTestServices().testService.listAllTests();

    render(await GradingHubPage());

    const line = screen.getByText(
      "2 graded students can't see their grades yet",
      {
        exact: false,
      },
    );
    expect(line).toBeInTheDocument();
    const link = within(line).getByRole("link", { name: "Quiz" });
    expect(link).toHaveAttribute(
      "href",
      `/admin/courses/${test[0].courseId}/tests/${test[0].id}/submissions`,
    );
    // The link reads at the sentence's size, not as a row title.
    expect(link).not.toHaveClass("text-[17px]");
    expect(link).not.toHaveClass("font-semibold");
    expect(screen.queryByText("Nothing to release yet.")).toBeNull();
    expect(screen.queryByText("Nothing to release.")).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: "Graded, not released (2 students)",
      }),
    ).toBeInTheDocument();
  });

  it("says where the counted students missing from the release list are: graded in a test still being graded", async () => {
    // Given two graded students held in a test still being graded, and one in a test ready to release
    await seedOneGradedOneWaiting(false, ["cy"]);
    const services = getTestServices();
    const [held] = await services.testService.listAllTests();
    const ready = await services.testService.createTest(held.courseId, {
      title: "Warm-up",
      description: "",
      showGradeAfterSubmit: false,
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(ready.id, {
      type: "free_text",
      title: "Q",
      content: "Q",
      createdBy: "admin",
    });
    const ann = (await services.studentService.listStudents()).find(
      (student) => student.username === "ann",
    );
    if (!ann) throw new Error("Ann is missing");
    const pair = {
      testId: ready.id,
      questionId: question.id,
      studentId: ann.id,
    };
    await services.answerService.submitAnswer({
      ...pair,
      answer: { type: "free_text", text: "x" },
    });
    await services.testSubmissionService.submitTest(ready.id, ann.id);
    await services.gradeService.gradeQuestion({
      ...pair,
      score: 1,
      feedback: "ok",
      gradedBy: "admin",
    });

    // When the teacher opens To grade
    render(await GradingHubPage());

    // Then the heading counts all three, and a line accounts for the two not listed
    expect(
      screen.getByRole("button", {
        name: "Graded, not released (3 students)",
      }),
    ).toBeInTheDocument();
    const line = screen.getByText(/2 of these 3 students/);
    expect(line).toHaveTextContent(
      "2 of these 3 students are graded in a test you are still grading · Quiz",
    );
    expect(within(line).getByRole("link", { name: "Quiz" })).toHaveAttribute(
      "href",
      `/admin/courses/${held.courseId}/tests/${held.id}/submissions`,
    );
  });

  it.each([
    [["ann", "bob"], /Graded, not released \(2 students\)/],
    [["ann"], /Graded, not released \(1 student\)/],
  ])(
    "shows Release for a graded, unreleased test without a click on the group, counting students in the heading (%j)",
    async (names, heading) => {
      const services = getTestServices();
      const course = await services.courseService.createCourse({
        title: "Alpha",
        description: "",
        createdBy: "admin",
      });
      const test = await services.testService.createTest(course.id, {
        title: "Quiz",
        description: "",
        showGradeAfterSubmit: false,
        createdBy: "admin",
      });
      const question = await services.questionService.addQuestion(test.id, {
        type: "free_text",
        title: "Q",
        content: "Q",
        createdBy: "admin",
      });
      for (const name of names) {
        const student = await services.studentService.createStudentDocument({
          authUserId: `auth-${name}`,
          username: name,
          name,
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
          answer: { type: "free_text", text: "x" },
        });
        await services.testSubmissionService.submitTest(test.id, student.id);
        await services.gradeService.gradeQuestion({
          testId: test.id,
          questionId: question.id,
          studentId: student.id,
          score: 1,
          feedback: "ok",
          gradedBy: "admin",
        });
      }

      render(await GradingHubPage());

      expect(screen.getByRole("button", { name: heading })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByRole("button", { name: /^Release/ })).toBeVisible();
    },
  );

  it("does not say students can see every grade or that every graded test is released", async () => {
    await seedOneGradedOneWaiting(true);

    render(await GradingHubPage());

    expect(
      screen.queryByText("Students can see every grade you have given."),
    ).toBeNull();
    expect(screen.getByText("Nothing to release.")).toBeInTheDocument();
  });

  it("drops the 'every graded test is released' suffix from the summary when nothing is waiting", async () => {
    render(await GradingHubPage());

    expect(screen.getByText("Nothing waiting")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Needs grading" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/every graded test is released/)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Graded, not released" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Nothing to release.")).toHaveLength(1);
  });

  it("shows a redo badge beside the waiting badge for a student whose answer changed after their grade", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Alpha",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Quiz",
      description: "",
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Q",
      content: "Q",
      createdBy: "admin",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-ann",
      username: "ann",
      name: "Ann",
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
      answer: { type: "free_text", text: "first" },
    });
    await services.gradeService.gradeQuestion({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      score: 1,
      feedback: "ok",
      gradedBy: "admin",
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "free_text", text: "second" },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);

    render(await GradingHubPage());

    const row = within(screen.getByTestId(`hub-test-card-${test.id}`));
    expect(row.getByText("1 waiting")).toBeInTheDocument();
    expect(row.getByText("1 redo")).toBeInTheDocument();
  });

  it("shows no redo badge for a first hand-in", async () => {
    await seedOneGradedOneWaiting(false);

    render(await GradingHubPage());

    expect(screen.queryByText(/redo/)).toBeNull();
  });
});
