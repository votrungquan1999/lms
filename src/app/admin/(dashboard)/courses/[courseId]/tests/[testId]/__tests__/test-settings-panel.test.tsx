// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { revalidatePath } from "next/cache";
import { formatVietnamDate } from "src/lib/format-date";
import { TEST_SCHOOL } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TestDetailPage from "../(tabs)/settings/page";

const mockRequireAdminSession = vi.fn();

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
}));
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn().mockResolvedValue({
    requireAdminSession: (...args: unknown[]) =>
      mockRequireAdminSession(...args),
  }),
}));

describe("Feature: Test Settings Panel — admin edits visibility flags", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
    mockRequireAdminSession.mockResolvedValue({
      userId: "admin-1",
      school: TEST_SCHOOL,
    });
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("Admin toggles both flags, submits, and DB + UI + revalidatePath reflect the change", async () => {
    const user = userEvent.setup();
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
      // Seed non-default booleans so the toggle is observable.
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });

    const ui = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(ui);

    const gradeCheckbox = screen.getByRole("checkbox", {
      name: /show grade after submit/i,
    });
    const correctCheckbox = screen.getByRole("checkbox", {
      name: /show correct answer after submit/i,
    });

    expect(gradeCheckbox).not.toBeChecked();
    expect(correctCheckbox).not.toBeChecked();

    await user.click(gradeCheckbox);
    await user.click(correctCheckbox);

    const saveBtn = screen.getByRole("button", { name: /save settings/i });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/saved/i);
    });

    const after = await services.testService.getTest(test.id);
    expect(after?.showGradeAfterSubmit).toBe(true);
    expect(after?.showCorrectAnswerAfterSubmit).toBe(true);

    const revalidatedPaths = vi
      .mocked(revalidatePath)
      .mock.calls.map((c) => c[0]);
    expect(revalidatedPaths).toContain(
      `/admin/courses/${course.id}/tests/${test.id}`,
    );
    expect(revalidatedPaths).toContain(`/admin/courses/${course.id}`);
    expect(revalidatedPaths).toContain(
      `/student/courses/${course.id}/tests/${test.id}`,
    );
  });

  it("keeps only the practice line under the time limit and no rule-explaining helpers", async () => {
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
    });

    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    expect(screen.getByText("Practice tests can't be timed.")).toBeVisible();
    expect(
      screen.queryByText(/students see the right answers straight after/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/turn on side-by-side comparison/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/leave blank for an untimed test/i),
    ).not.toBeInTheDocument();
  });

  it("Admin unticks a previously-on flag, submits, and it stays unticked with DB false", async () => {
    const user = userEvent.setup();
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
      // Seed the flag ON so unticking is observable against its mount value.
      showGradeAfterSubmit: true,
    });

    const ui = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(ui);

    const gradeCheckbox = screen.getByRole("checkbox", {
      name: /show grade after submit/i,
    });
    expect(gradeCheckbox).toBeChecked();

    await user.click(gradeCheckbox);
    await user.click(screen.getByRole("button", { name: /save settings/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/saved/i);
    });

    expect(gradeCheckbox).not.toBeChecked();
    const after = await services.testService.getTest(test.id);
    expect(after?.showGradeAfterSubmit).toBe(false);
  });

  it("Admin toggles practice mode on, submits, and DB reflects the change", async () => {
    const user = userEvent.setup();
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
    });

    const ui = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(ui);

    const practiceCheckbox = screen.getByRole("checkbox", {
      name: /practice test/i,
    });
    expect(practiceCheckbox).not.toBeChecked();

    await user.click(practiceCheckbox);
    await user.click(screen.getByRole("button", { name: /save settings/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/saved/i);
    });

    const after = await services.testService.getTest(test.id);
    expect(after?.isPractice).toBe(true);

    // The box (and the time limit it disables) must still reflect the
    // saved choice, not revert to its pre-submit value.
    expect(practiceCheckbox).toBeChecked();
    expect(screen.getByLabelText(/time limit in minutes/i)).toBeDisabled();
  });

  it("hides the saved confirmation once a control changes again without saving", async () => {
    const user = userEvent.setup();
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
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });

    const ui = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(ui);

    await user.click(
      screen.getByRole("checkbox", { name: /show grade after submit/i }),
    );
    await user.click(screen.getByRole("button", { name: /save settings/i }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(/saved/i);
    });

    // Change a different control without saving — the confirmation no
    // longer describes what's on screen, so it must disappear.
    await user.click(
      screen.getByRole("checkbox", {
        name: /show correct answer after submit/i,
      }),
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("On admin auth failure, DB is untouched and error UI is shown", async () => {
    const user = userEvent.setup();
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
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });

    mockRequireAdminSession.mockRejectedValue(new Error("unauthorized"));

    const ui = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(ui);

    const gradeCheckbox = screen.getByRole("checkbox", {
      name: /show grade after submit/i,
    });
    await user.click(gradeCheckbox);

    const saveBtn = screen.getByRole("button", { name: /save settings/i });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/unauthorized: admin access required/i),
      ).toBeInTheDocument();
    });

    const after = await services.testService.getTest(test.id);
    expect(after?.showGradeAfterSubmit).toBe(false);
    expect(after?.showCorrectAnswerAfterSubmit).toBe(false);

    // The ticked checkbox must still read as ticked — not reverted to its
    // stale mount value — so a retry doesn't silently resubmit the old flag.
    expect(gradeCheckbox).toBeChecked();
  });

  it("shows each release date in the What students can see card once grades and correct answers are released", async () => {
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
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });
    await services.testService.releaseGrades(test.id, "admin");
    await services.testService.releaseCorrectAnswers(test.id, "admin");
    const fresh = await services.testService.getTest(test.id);
    if (!fresh) throw new Error("seeded test missing after release mutators");
    const gradesDate = formatVietnamDate(fresh.gradesReleasedAt as Date);
    const answersDate = formatVietnamDate(
      fresh.correctAnswersReleasedAt as Date,
    );

    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    const card = screen.getByRole("region", { name: "What students can see" });
    expect(
      within(card).getByRole("listitem", { name: "Grades" }),
    ).toHaveTextContent(`Released ${gradesDate}`);
    expect(
      within(card).getByRole("listitem", { name: "Correct answers" }),
    ).toHaveTextContent(`Released ${answersDate}`);
    expect(
      within(card).queryByRole("button", { name: /release/i }),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByText(/stay hidden until you release them/),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByText(/Release the whole test or chosen students/),
    ).not.toBeInTheDocument();
  });

  it("offers only Release correct answers… and its sentence once grades are released and the answers are not", async () => {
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
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });
    await services.testService.releaseGrades(test.id, "admin");

    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    const card = screen.getByRole("region", { name: "What students can see" });
    // The header holds the one Release correct answers… button.
    expect(
      within(card).queryByRole("button", { name: "Release correct answers…" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByRole("button", { name: "Release…" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByText(
        "Grades are out. Correct answers stay hidden until you release them.",
      ),
    ).toBeInTheDocument();
  });

  it("shows Not released on both rows with the grades sentence and no Release… button in the card while nothing is released", async () => {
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
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });

    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    const card = screen.getByRole("region", { name: "What students can see" });
    for (const row of ["Grades", "Correct answers"]) {
      const item = within(card).getByRole("listitem", { name: row });
      expect(item).toHaveTextContent("Not released");
      expect(within(item).queryByRole("button")).not.toBeInTheDocument();
    }
    expect(
      within(card).queryByRole("button", { name: "Release…" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByText(
        "Release the whole test or chosen students when grading is done.",
      ),
    ).toBeInTheDocument();
  });

  it("reads Released to 1 of 2 graded students on the Grades row after one of two graded students was released", async () => {
    // Given two graded students and a release to the first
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
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });
    const question = await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Q1",
      content: "c",
      createdBy: "admin",
    });
    const gradedStudent = async (name: string) => {
      const student = await services.studentService.createStudentDocument({
        authUserId: `auth-${name}`,
        username: name.toLowerCase(),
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
        answer: { type: "free_text", text: "an answer" },
      });
      await services.testSubmissionService.submitTest(test.id, student.id);
      await services.gradeService.gradeQuestion({
        testId: test.id,
        questionId: question.id,
        studentId: student.id,
        score: 80,
        feedback: "",
        gradedBy: "admin",
      });
      return student.id;
    };
    const ann = await gradedStudent("Ann");
    await gradedStudent("Bo");
    await services.testSubmissionService.releaseGradesToStudents(
      test.id,
      [ann],
      "admin",
    );

    // When the Settings page renders
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then the Grades row says so and the card still has no Release… button
    const card = screen.getByRole("region", { name: "What students can see" });
    expect(
      within(card).getByRole("listitem", { name: "Grades" }),
    ).toHaveTextContent("Released to 1 of 2 graded students");
    expect(
      within(card).queryByRole("button", { name: "Release…" }),
    ).not.toBeInTheDocument();
  });

  it("offers only Release correct answers… and its sentence once grades are shown on submit", async () => {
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
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: false,
    });

    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    const card = screen.getByRole("region", { name: "What students can see" });
    // The header holds the one Release correct answers… button.
    expect(
      within(card).queryByRole("button", { name: "Release correct answers…" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByRole("button", { name: "Release…" }),
    ).not.toBeInTheDocument();
    expect(
      within(card).getByText(
        "Students already see their grade when they hand in. Correct answers stay hidden until you release them.",
      ),
    ).toBeInTheDocument();
  });
});
