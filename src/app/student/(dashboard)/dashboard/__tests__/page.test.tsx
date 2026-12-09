// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Db } from "mongodb";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { addTest, seedStudentInCourse } from "src/tests/student-home-seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentDashboardPage, { metadata } from "../page";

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

/**
 * Feature: The home greets the student by the name teachers see
 * As a student
 * I want my home to say hi with my own name
 * So that I know it is my page
 */
describe("Feature: Student dashboard greets the student by name", () => {
  it('titles the tab with the same "My courses" casing as the top bar', () => {
    expect(metadata.title).toBe("My courses — STEM Venture");
  });

  it("says hi with the nickname the student set, not the username", async () => {
    const { studentService } = getTestServices();
    const student = await studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "student-1",
      name: "Nguyen Thi Olive",
      createdBy: "admin",
    });
    await studentService.setDisplayName(student.id, "Olive", student.id);
    signInAs(
      new StudentSession({
        email: "student@example.com",
        userId: "auth-1",
        username: "student-1",
        studentId: student.id,
        schoolId: TEST_SCHOOL_ID,
      }),
    );

    render(await StudentDashboardPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Hi Olive" }),
    ).toBeInTheDocument();
  });
});

/**
 * Feature: A student in several schools sees only the active school's courses
 * As a student who belongs to two schools
 * I want the dashboard to list only the school I'm working in
 * So that another school's courses never leak into this one
 */
describe("Feature: Student dashboard shows only the active school's courses", () => {
  it("lists the active school's course and not the student's other school's", async () => {
    const schoolB = await addTestSchool("School B");
    const inDefault = getTestServices();
    const inB = getTestServices(schoolB.id);
    const student = await inDefault.studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "student-1",
      name: "Student One",
      createdBy: "self-signup",
    });
    await inB.studentService.addToSchool(student.id);
    const defaultCourse = await inDefault.courseService.createCourse({
      title: "Default School Algebra",
      description: "",
      createdBy: "admin-1",
    });
    const bCourse = await inB.courseService.createCourse({
      title: "School B Geometry",
      description: "",
      createdBy: "admin-b",
    });
    await inDefault.enrollmentService.enrollStudent(
      defaultCourse.id,
      student.id,
      "admin-1",
    );
    await inB.enrollmentService.enrollStudent(
      bCourse.id,
      student.id,
      "admin-b",
    );
    signInAs(
      new StudentSession({
        email: "student@example.com",
        userId: "auth-1",
        username: "student-1",
        studentId: student.id,
        schoolId: schoolB.id,
      }),
    );

    render(await StudentDashboardPage());

    expect(screen.getByText("School B Geometry")).toBeInTheDocument();
    expect(
      screen.queryByText("Default School Algebra"),
    ).not.toBeInTheDocument();
  });
});

/**
 * Feature: Student dashboard shows a pending join request
 * As a student waiting on admin approval to join a course
 * I want to be told my request is still pending
 * So that I know it wasn't lost, whether or not my course list is empty
 */
describe("Feature: Student dashboard shows a pending join request", () => {
  it("shows the pending notice even though the student is already enrolled in another course (R13)", async () => {
    const {
      courseService,
      studentService,
      enrollmentService,
      courseJoinRequestService,
    } = getTestServices();

    const student = await studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "student-1",
      name: "Student One",
      createdBy: "self-signup",
    });
    signInAs(
      new StudentSession({
        email: "student@example.com",
        userId: "auth-1",
        username: "student-1",
        studentId: student.id,
        schoolId: TEST_SCHOOL_ID,
      }),
    );

    // Given the student is already enrolled in one course...
    const enrolledCourse = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    await enrollmentService.enrollStudent(
      enrolledCourse.id,
      student.id,
      "admin-1",
    );

    // ...and ALSO has a pending join request for a second course — the
    // course list is non-empty, so a notice hung off the empty state alone
    // would never fire here (R13)
    const otherCourse = await courseService.createCourse({
      title: "Geometry",
      description: "",
      createdBy: "admin-1",
    });
    await courseJoinRequestService.createRequest({
      courseId: otherCourse.id,
      studentId: student.id,
    });

    const ui = await StudentDashboardPage();
    render(ui);

    // Then the notice names the course
    const notice = screen.getByRole("status");
    expect(
      within(notice).getByText("Join request pending · Geometry"),
    ).toBeInTheDocument();
    expect(
      within(notice).getByText("Waiting for your teacher to approve"),
    ).toBeInTheDocument();
  });

  it("shows the pending notice when the waiting request is for another school's course", async () => {
    // Given a student active in the default school
    const { studentService } = getTestServices();
    const student = await studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "student-1",
      name: "Student One",
      createdBy: "self-signup",
    });
    signInAs(
      new StudentSession({
        email: "student@example.com",
        userId: "auth-1",
        username: "student-1",
        studentId: student.id,
        schoolId: TEST_SCHOOL_ID,
      }),
    );

    // And a pending request for a course in School B
    const schoolB = await addTestSchool("School B");
    const schoolBServices = getTestServices(schoolB.id);
    const course = await schoolBServices.courseService.createCourse({
      title: "Geometry",
      description: "",
      createdBy: "admin-b",
    });
    await schoolBServices.courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    // When the dashboard renders
    render(await StudentDashboardPage());

    // Then the notice names that course
    expect(
      within(screen.getByRole("status")).getByText(
        "Join request pending · Geometry",
      ),
    ).toBeInTheDocument();
  });

  it("shows one notice per request, newest first, across schools", async () => {
    const { studentService, courseService, courseJoinRequestService } =
      getTestServices();
    const student = await studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "student-1",
      name: "Student One",
      createdBy: "self-signup",
    });
    signInAs(
      new StudentSession({
        email: "student@example.com",
        userId: "auth-1",
        username: "student-1",
        studentId: student.id,
        schoolId: TEST_SCHOOL_ID,
      }),
    );
    const algebra = await courseService.createCourse({
      title: "Algebra",
      description: "",
      createdBy: "admin-1",
    });
    await courseJoinRequestService.createRequest({
      courseId: algebra.id,
      studentId: student.id,
    });
    const schoolB = await addTestSchool("School B");
    const schoolBServices = getTestServices(schoolB.id);
    const geometry = await schoolBServices.courseService.createCourse({
      title: "Geometry",
      description: "",
      createdBy: "admin-b",
    });
    const geometryRequest =
      await schoolBServices.courseJoinRequestService.createRequest({
        courseId: geometry.id,
        studentId: student.id,
      });
    await db
      .collection("course_join_request")
      .updateOne(
        { id: geometryRequest.id },
        { $set: { requestedAt: new Date(Date.now() + 60_000) } },
      );

    render(await StudentDashboardPage());

    const notices = screen.getAllByRole("status");
    expect(notices.map((n) => n.textContent)).toEqual([
      expect.stringContaining("Join request pending · Geometry"),
      expect.stringContaining("Join request pending · Algebra"),
    ]);
  });
});

/**
 * Feature: The home lists every test still to do
 * As a student
 * I want one list of what I have to do across my courses
 * So that I never have to open each course to find work
 */
describe("Feature: Student dashboard lists the tests still to do", () => {
  it("lists in-progress tests first, then not-started ones newest first, tagged, and leaves out handed-in tests and tests with no questions", async () => {
    // Given a course with an in-progress test, two not-started tests (one timed, one practice), a handed-in test and a test with no questions
    const { services, student, course } = await seedStudentInCourse();
    await addTest(services, course.id, "Older quiz");
    await addTest(services, course.id, "Timed exam", {
      timeLimitMinutes: 45,
    });
    await addTest(services, course.id, "Practice drill", { isPractice: true });
    const started = await addTest(services, course.id, "Half done", {
      questions: 3,
    });
    const handedIn = await addTest(services, course.id, "Handed in");
    await addTest(services, course.id, "Empty test", { questions: 0 });
    await services.answerService.submitAnswer({
      testId: started.test.id,
      questionId: started.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "partial" },
    });
    await services.answerService.submitAnswer({
      testId: handedIn.test.id,
      questionId: handedIn.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "done" },
    });
    await services.testSubmissionService.submitTest(
      handedIn.test.id,
      student.id,
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then To do lists four tests: in progress first, then the rest newest first
    expect(
      screen.getByRole("heading", { level: 2, name: "To do · 4" }),
    ).toBeInTheDocument();
    const toDo = screen
      .getByRole("heading", { level: 2, name: "To do · 4" })
      .closest("section") as HTMLElement;
    const rows = within(toDo).getAllByRole("listitem");
    expect(
      rows.map(
        (r) =>
          within(r).getByText(
            /^(Half done|Practice drill|Timed exam|Older quiz)$/,
          ).textContent,
      ),
    ).toEqual(["Half done", "Practice drill", "Timed exam", "Older quiz"]);
    // And each row carries its words and action
    expect(
      within(rows[0]).getByText("In progress · 1 of 3 answered"),
    ).toBeInTheDocument();
    expect(
      within(rows[0]).getByRole("link", { name: "Continue" }),
    ).toHaveAttribute(
      "href",
      `/student/courses/${course.id}/tests/${started.test.id}?from=home`,
    );
    expect(within(rows[1]).getByText("Practice")).toBeInTheDocument();
    expect(within(rows[1]).queryByText("To do")).toBeNull();
    expect(
      within(rows[1]).getByText("Algebra I · 2 questions"),
    ).toBeInTheDocument();
    expect(within(rows[2]).getByText("Timed 45 min")).toBeInTheDocument();
    expect(
      within(rows[2]).getByRole("link", { name: "Start" }),
    ).toBeInTheDocument();
    // And handed-in and question-less tests stay out
    expect(within(toDo).queryByText("Handed in")).not.toBeInTheDocument();
    expect(within(toDo).queryByText("Empty test")).not.toBeInTheDocument();
  });

  it("lists a redo for a test the student never handed in as Redo requested, with no score", async () => {
    // Given a test the student never started, and a teacher who requested a redo anyway
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Never done", {
      questions: 1,
    });
    await services.redoRequestService.requestRedo(
      added.test.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then To do shows it as a redo, with no score and no results section
    const toDo = screen
      .getByRole("heading", { name: /To do/ })
      .closest("section") as HTMLElement;
    const row = within(toDo).getByText("Never done").closest("li");
    expect(row).toHaveTextContent("Redo requested");
    expect(row).not.toHaveTextContent("/ 100");
    expect(
      screen.queryByRole("heading", { name: "Recent results" }),
    ).not.toBeInTheDocument();
  });

  it("lists a test once when two redo requests are open on it", async () => {
    // Given a handed-in test with two open redo requests
    const { services, student, course } = await seedStudentInCourse();
    const added = await addTest(services, course.id, "Asked twice", {
      questions: 1,
    });
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: added.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "mine" },
    });
    await services.testSubmissionService.submitTest(added.test.id, student.id);
    for (let i = 0; i < 2; i++) {
      await services.redoRequestService.requestRedo(
        added.test.id,
        student.id,
        "admin-1",
      );
    }

    // When the home renders
    render(await StudentDashboardPage());

    // Then To do has one row for it
    const toDo = screen
      .getByRole("heading", { name: /To do/ })
      .closest("section") as HTMLElement;
    expect(within(toDo).getAllByText("Asked twice")).toHaveLength(1);
    expect(within(toDo).getAllByRole("listitem")).toHaveLength(1);
  });

  it("puts a test with an open redo first, ahead of a newer test in progress and a newer one not begun", async () => {
    // Given an old handed-in test with a redo open, then a newer test in progress and a newest one not begun
    const { services, student, course } = await seedStudentInCourse();
    const redone = await addTest(services, course.id, "Redo quiz", {
      questions: 1,
    });
    const started = await addTest(services, course.id, "Half done");
    await addTest(services, course.id, "Fresh quiz");
    await services.answerService.submitAnswer({
      testId: redone.test.id,
      questionId: redone.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "first try" },
    });
    await services.testSubmissionService.submitTest(redone.test.id, student.id);
    await services.redoRequestService.requestRedo(
      redone.test.id,
      student.id,
      "admin-1",
    );
    await services.answerService.submitAnswer({
      testId: started.test.id,
      questionId: started.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "partial" },
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then the redo comes first, then the test in progress, then the one not begun
    const toDo = screen
      .getByRole("heading", { level: 2, name: "To do · 3" })
      .closest("section") as HTMLElement;
    expect(
      within(toDo)
        .getAllByRole("listitem")
        .map(
          (r) =>
            within(r).getByText(/^(Redo quiz|Half done|Fresh quiz)$/)
              .textContent,
        ),
    ).toEqual(["Redo quiz", "Half done", "Fresh quiz"]);
    // And the redo row says so, instead of reading as in progress
    const redoRow = within(toDo).getAllByRole("listitem")[0];
    expect(within(redoRow).getByText("Redo requested")).toBeInTheDocument();
    expect(within(redoRow).queryByText(/in progress/i)).toBeNull();
    expect(
      within(redoRow).getByRole("link", { name: "Continue" }),
    ).toBeInTheDocument();
  });

  it("shows only the signed-in student's tests, not a classmate's progress", async () => {
    // Given a classmate who has started a test the signed-in student has not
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
    const quiz = await addTest(services, course.id, "Quiz");
    await services.answerService.submitAnswer({
      testId: quiz.test.id,
      questionId: quiz.questions[0].id,
      studentId: classmate.id,
      answer: { type: "free_text", text: "theirs" },
    });

    // When the signed-in student's home renders
    render(await StudentDashboardPage());

    // Then the test is offered to start for them, not as in progress
    const row = screen.getByRole("listitem");
    expect(
      within(row).getByRole("link", { name: "Start" }),
    ).toBeInTheDocument();
    expect(within(row).queryByText(/In progress/)).not.toBeInTheDocument();
  });

  it("hands in an expired timed attempt when the home opens, listing it under Waiting for grades and never offering Continue", async () => {
    // Given a timed test whose attempt started three hours ago with one answer saved
    const { services, student, course } = await seedStudentInCourse();
    const exam = await addTest(services, course.id, "Timed exam", {
      timeLimitMinutes: 30,
    });
    await services.answerService.submitAnswer({
      testId: exam.test.id,
      questionId: exam.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "saved" },
    });
    const startedAt = new Date(Date.now() - 3 * 60 * 60 * 1000);
    await services.testStartService.recordStart(
      exam.test.id,
      student.id,
      startedAt,
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then the hand-in is written at the deadline, and the test is not offered
    const submission = await services.testSubmissionService.getActiveSubmission(
      exam.test.id,
      student.id,
    );
    expect(submission?.submittedAt).toEqual(
      new Date(startedAt.getTime() + 30 * 60_000),
    );
    expect(
      screen.queryByRole("link", { name: "Continue" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Nothing to do right now.")).toBeInTheDocument();
    const waiting = screen
      .getByRole("heading", { level: 2, name: "Waiting for grades · 1" })
      .closest("section") as HTMLElement;
    expect(
      within(waiting).getByRole("link", { name: /Timed exam/ }),
    ).toBeInTheDocument();
  });

  it("shows the first five rows and reveals the rest with Show all, then folds them back", async () => {
    // Given seven tests to do
    const { services, course } = await seedStudentInCourse();
    for (let i = 1; i <= 7; i++) {
      await addTest(services, course.id, `Quiz ${i}`);
    }
    render(await StudentDashboardPage());
    expect(screen.getAllByRole("listitem")).toHaveLength(5);

    // When the student presses Show all 7
    await userEvent.click(screen.getByRole("button", { name: "Show all 7" }));

    // Then all seven show, and Show fewer folds them back
    expect(screen.getAllByRole("listitem")).toHaveLength(7);
    await userEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
});

/**
 * Feature: My courses cards say what is left in each course
 * As a student
 * I want each course card to tell me how many tests it has and how many are to do
 * So that I can pick the course that needs me
 */
describe("Feature: Student dashboard course cards", () => {
  it("says how many tests a course has and how many are to do, and opens the course", async () => {
    // Given a course with three tests of which one is handed in, and a course with nothing to do
    const { services, student, course } =
      await seedStudentInCourse("Stem T-coding");
    await addTest(services, course.id, "A");
    await addTest(services, course.id, "B");
    const done = await addTest(services, course.id, "C");
    await services.answerService.submitAnswer({
      testId: done.test.id,
      questionId: done.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "x" },
    });
    await services.testSubmissionService.submitTest(done.test.id, student.id);
    const bio = await services.courseService.createCourse({
      title: "Bio",
      description: "",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      bio.id,
      student.id,
      "admin-1",
    );

    // When the home renders
    render(await StudentDashboardPage());

    // Then each card carries its counts and its title links to its course
    expect(screen.getByRole("link", { name: "Stem T-coding" })).toHaveAttribute(
      "href",
      `/student/courses/${course.id}`,
    );
    expect(screen.getByText("3 tests · 2 to do")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bio" })).toHaveAttribute(
      "href",
      `/student/courses/${bio.id}`,
    );
    expect(screen.getByText("0 tests · nothing to do")).toBeInTheDocument();
  });
});
