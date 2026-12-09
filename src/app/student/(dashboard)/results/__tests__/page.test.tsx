// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { redirect } from "next/navigation";
import {
  addTestSchool,
  getTestServices,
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
import StudentResultsPage from "../page";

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

/** The rows of the result list: the one list item around each "See result" link. */
function rowsOf(): HTMLElement[] {
  return screen
    .queryAllByRole("link", { name: /See result/ })
    .map((link) => link.closest("li") as HTMLElement);
}

/** Waits so the next release stamp is later than the last. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

/**
 * Feature: All results lists every released result
 * As a student
 * I want one page with all my released scores
 * So that I can find an old result without opening each course
 */
describe("Feature: All results page", () => {
  it("lists every released result newest release first, one row each with score, test, course and a link to the test", async () => {
    // Given five released results, released one after another
    const { services, student, course } =
      await seedStudentInCourse("Algebra I");
    const ids: string[] = [];
    for (const [title, score] of [
      ["Result A", 71],
      ["Result B", 72],
      ["Result C", 73],
      ["Result D", 74],
      ["Result E", 75],
    ] as const) {
      const added = await addTest(services, course.id, title, { questions: 1 });
      await handInAndGrade(services, student.id, added, score);
      await services.testService.releaseGrades(added.test.id, "admin-1");
      ids.push(added.test.id);
      await tick();
    }

    // When the page renders
    render(await StudentResultsPage());

    // Then it is titled All results and lists all five, newest first
    expect(
      screen.getByRole("heading", { level: 1, name: "All results" }),
    ).toBeInTheDocument();
    const rows = rowsOf();
    expect(
      rows.map((r) => /Result [A-E]/.exec(r.textContent ?? "")?.[0]),
    ).toEqual(["Result E", "Result D", "Result C", "Result B", "Result A"]);
    // And each row carries its score out of 100, its course and its link
    expect(rows[0]).toHaveTextContent("75");
    expect(rows[0]).toHaveTextContent("/ 100");
    expect(rows[0]).toHaveTextContent("Algebra I");
    expect(
      within(rows[0]).getByRole("link", { name: /See result/ }),
    ).toHaveAttribute(
      "href",
      `/student/courses/${course.id}/tests/${ids[4]}?from=results`,
    );
  });
  it("says No results yet with the back link when nothing is released", async () => {
    // Given a student whose only graded test is not released
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Held back", {
      questions: 1,
    });
    await handInAndGrade(services, student.id, added, 90);

    // When the page renders
    render(await StudentResultsPage());

    // Then it says there are no results and offers the way back
    expect(
      screen.getByRole("heading", { level: 1, name: "All results" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No results yet")).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /My courses/ })[0],
    ).toHaveAttribute("href", "/student/dashboard");
    expect(screen.queryByText("Held back")).not.toBeInTheDocument();
  });

  it("has the breadcrumb on a wide screen and a My courses back link on a phone", async () => {
    // Given any signed-in student
    await seedStudentInCourse();

    // When the page renders
    render(await StudentResultsPage());

    // Then the breadcrumb names My courses and All results, and the phone back link goes to My courses
    const breadcrumb = screen.getByRole("navigation", { name: "breadcrumb" });
    expect(
      within(breadcrumb).getByRole("link", { name: "My courses" }),
    ).toHaveAttribute("href", "/student/dashboard");
    expect(within(breadcrumb).getByText("All results")).toBeInTheDocument();
    const back = screen.getByRole("link", { name: "‹ My courses" });
    expect(back).toHaveAttribute("href", "/student/dashboard");
    expect(back.className).toContain("min-h-11");
    expect(back.className).toContain("md:hidden");
  });

  it("never lists a graded result the teacher has not released, with or without an open redo over it", async () => {
    // Given two graded tests with no release, one of them with a redo open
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

    // When the page renders
    render(await StudentResultsPage());

    // Then no row and no score shows
    expect(rowsOf()).toHaveLength(0);
    expect(screen.queryByText(/\/ 100/)).not.toBeInTheDocument();
    expect(screen.getByText("No results yet")).toBeInTheDocument();
  });

  it("keeps a released result under an open redo with its old score and Redo requested", async () => {
    // Given a released result with a redo over it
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

    // When the page renders
    render(await StudentResultsPage());

    // Then its row keeps the old score beside an amber Redo requested
    const [row] = rowsOf();
    expect(row).toHaveTextContent("Fractions");
    expect(row).toHaveTextContent("84");
    expect(row).toHaveTextContent("Redo requested");
  });

  it("leaves out a practice test, a classmate's result, a course the student is not in and the student's other school", async () => {
    // Given the student in two schools, active in the default one
    const { services, student, course } =
      await seedStudentInCourse("Algebra I");
    const schoolB = await addTestSchool("School B");
    const inB = getTestServices(schoolB.id);
    await inB.studentService.addToSchool(student.id);
    // And a released result in School B's course, which she is enrolled in
    const bCourse = await inB.courseService.createCourse({
      title: "School B Geometry",
      description: "",
      createdBy: "admin-b",
    });
    await inB.enrollmentService.enrollStudent(
      bCourse.id,
      student.id,
      "admin-b",
    );
    const bTest = await addTest(inB, bCourse.id, "School B result", {
      questions: 1,
    });
    await handInAndGrade(inB, student.id, bTest, 92);
    await inB.testService.releaseGrades(bTest.test.id, "admin-b");
    // And a released practice test, a classmate's released result and her own result in a course she is not in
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
    // And one real released result
    const mine = await addTest(services, course.id, "Mine", { questions: 1 });
    await handInAndGrade(services, student.id, mine, 88);
    await services.testService.releaseGrades(mine.test.id, "admin-1");

    // When the page renders in the default school
    render(await StudentResultsPage());

    // Then only her own released result in this school's course is listed
    const rows = rowsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Mine");
    expect(rows[0]).toHaveTextContent("88");
    for (const hidden of [
      "School B result",
      "Practice drill",
      "Classmate only",
      "Elsewhere",
    ]) {
      expect(screen.queryByText(hidden)).not.toBeInTheDocument();
    }
  });

  it("hands in an expired attempt on a show-grades-on-submit test and lists its score when opened first", async () => {
    // Given a timed test with grades shown on submit, one choice question answered, and an attempt that ran out hours ago
    const { services, student, course } = await seedStudentInCourse();
    const test = await services.testService.createTest(course.id, {
      title: "Timed quiz",
      description: "",
      createdBy: "admin-1",
      showGradeAfterSubmit: true,
      timeLimitMinutes: 30,
    });
    const question = await services.questionService.addQuestion(test.id, {
      title: "Q1",
      content: "Pick one",
      createdBy: "admin-1",
      type: "single_select",
      options: [
        { text: "Right", isCorrect: true },
        { text: "Wrong", isCorrect: false },
      ],
    });
    const [right] = question.options ?? [];
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [right.id] },
    });
    await services.testStartService.recordStart(
      test.id,
      student.id,
      new Date(Date.now() - 3 * 60 * 60 * 1000),
    );

    // When the student opens All results before opening the test
    render(await StudentResultsPage());

    // Then the hand-in was written and its auto-graded score is listed
    const submission = await services.testSubmissionService.getActiveSubmission(
      test.id,
      student.id,
    );
    expect(submission).not.toBeNull();
    const [row] = rowsOf();
    expect(row).toHaveTextContent("Timed quiz");
    expect(row).toHaveTextContent("100");
  });

  it("sends a session that is not a student's to the admin home", async () => {
    // Given an admin session, which the harness signs in by default
    // When the page is opened
    // Then the student guard redirects it to the admin home
    await expect(StudentResultsPage()).rejects.toThrow("redirect called");
    expect(redirect).toHaveBeenCalledWith("/admin/grading");
  });
});
