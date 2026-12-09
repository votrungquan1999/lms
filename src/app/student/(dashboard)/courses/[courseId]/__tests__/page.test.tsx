// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import {
  addTest,
  handInAndGrade,
  seedStudentInCourse,
} from "src/tests/student-home-seed";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentCourseDetailPage from "../page";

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
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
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

/** The All tests row of the test with this title. */
function rowOf(title: string): HTMLElement {
  const allTests = screen.getByRole("region", { name: /All tests/ });
  const row = within(allTests).getByRole("link", { name: title }).closest("li");
  if (!row) throw new Error(`no row for ${title}`);
  return row;
}

/**
 * Seeds a course + test + 1 free-text question, submitted and graded so the
 * test is internally Graded, for a student enrolled in it.
 */
async function seedInternallyGradedScenario(opts: {
  showGradeAfterSubmit: boolean;
}) {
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
    showGradeAfterSubmit: opts.showGradeAfterSubmit,
  });
  const question = await services.questionService.addQuestion(test.id, {
    title: "Q1",
    content: "Explain",
    createdBy: "admin",
    type: "free_text",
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
  await services.answerService.submitAnswer({
    testId: test.id,
    questionId: question.id,
    studentId: student.id,
    answer: { type: "free_text", text: "my answer" },
  });
  await services.testSubmissionService.submitTest(test.id, student.id);
  await services.gradeService.gradeQuestion({
    testId: test.id,
    questionId: question.id,
    studentId: student.id,
    score: 80,
    feedback: "Good",
    gradedBy: "admin",
  });
  return { services, course, test, student };
}

/**
 * Feature: Student course page hides a Graded-but-withheld test's score
 * As a student whose teacher hasn't released a test's grades
 * I want the course page to treat it as not-yet-graded
 * So that I never see a score or a "graded" count the teacher hasn't released
 */
describe("Feature: Student course page — Graded-but-withheld tests stay hidden", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("hides the score, counts the test as waiting in the subtitle, and reads Submitted — waiting for grades in its row while grades are withheld", async () => {
    const { course, student } = await seedInternallyGradedScenario({
      showGradeAfterSubmit: false,
    });
    // No releaseGrades, no releaseGradeToStudent — internally Graded, but
    // nothing has been released to this student.

    mockStudentSession(student.id);

    const ui = await StudentCourseDetailPage({
      params: Promise.resolve({ courseId: course.id }),
    });
    render(ui);

    // No leaked average score anywhere on the page.
    expect(screen.queryByText(/80\s*\/\s*100/)).toBeNull();
    // The subtitle counts the test as waiting, not graded.
    expect(
      screen.getByText("1 test · 1 waiting for grades"),
    ).toBeInTheDocument();
    // The row reads waiting with no score, and never Graded.
    const row = rowOf("Test");
    expect(
      within(row).getByText("Submitted — waiting for grades"),
    ).toBeInTheDocument();
    expect(within(row).getByText("—")).toBeInTheDocument();
    expect(within(row).queryByText("Graded")).not.toBeInTheDocument();
  });

  it("shows the score and counts the test as graded once grades are released", async () => {
    const { services, course, test, student } =
      await seedInternallyGradedScenario({ showGradeAfterSubmit: false });
    // An explicit test-wide release, not auto-show.
    await services.testService.releaseGrades(test.id, "admin");

    mockStudentSession(student.id);

    const ui = await StudentCourseDetailPage({
      params: Promise.resolve({ courseId: course.id }),
    });
    render(ui);

    expect(screen.getByText("1 test · 1 graded")).toBeInTheDocument();
    const row = rowOf("Test");
    expect(within(row).getByText("Graded")).toBeInTheDocument();
    expect(within(row).getByText("80 / 100")).toBeInTheDocument();
    expect(
      within(row).getByRole("link", { name: "See result" }),
    ).toBeInTheDocument();
  });
});

describe("Feature: Student course page rows under an open redo", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("keeps a released score in the row under an open redo, reads Redo requested with Continue, and counts the test under to do, not graded", async () => {
    // Given a graded test released to everyone, then a redo requested on it
    const { services, student, course } = await seedStudentInCourse();
    const quiz = await addTest(services, course.id, "Quiz", { questions: 1 });
    await handInAndGrade(services, student.id, quiz, 80);
    await services.testService.releaseGrades(quiz.test.id, "admin-1");
    await services.redoRequestService.requestRedo(
      quiz.test.id,
      student.id,
      "admin-1",
    );

    // When the course page renders
    render(
      await StudentCourseDetailPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    // Then the row keeps the old score beside Redo requested, with Continue
    const row = rowOf("Quiz");
    expect(within(row).getByText("Redo requested")).toBeInTheDocument();
    expect(within(row).getByText("80 / 100")).toBeInTheDocument();
    expect(
      within(row).getByRole("link", { name: "Continue" }),
    ).toBeInTheDocument();
    expect(within(row).queryByText("Graded")).not.toBeInTheDocument();
    // And the subtitle counts it as to do, never as graded
    expect(screen.getByText("1 test · 1 to do")).toBeInTheDocument();
  });

  it("shows no score under an open redo when the held hand-in was graded but never released", async () => {
    // Given a graded test nobody released, then a redo requested on it
    const { services, student, course } = await seedStudentInCourse();
    const quiz = await addTest(services, course.id, "Quiz", { questions: 1 });
    await handInAndGrade(services, student.id, quiz, 80);
    await services.redoRequestService.requestRedo(
      quiz.test.id,
      student.id,
      "admin-1",
    );

    // When the course page renders
    render(
      await StudentCourseDetailPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    // Then the row says Redo requested with a dash, and the score appears nowhere
    const row = rowOf("Quiz");
    expect(within(row).getByText("Redo requested")).toBeInTheDocument();
    expect(within(row).getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/80/)).toBeNull();
  });
});

describe("Feature: Student course page rows for every kind of test", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  async function renderCourse(courseId: string) {
    render(
      await StudentCourseDetailPage({
        params: Promise.resolve({ courseId }),
      }),
    );
  }

  it("hands in an expired timed attempt when the page opens, so its row reads waiting and never offers Continue", async () => {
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
    await services.testStartService.recordStart(
      exam.test.id,
      student.id,
      new Date(Date.now() - 3 * 60 * 60 * 1000),
    );

    // When the course page renders
    await renderCourse(course.id);

    // Then the hand-in exists and the row reads waiting with Open
    const submission = await services.testSubmissionService.getActiveSubmission(
      exam.test.id,
      student.id,
    );
    expect(submission).not.toBeNull();
    const row = rowOf("Timed exam");
    expect(
      within(row).getByText("Submitted — waiting for grades"),
    ).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Open" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Continue" }),
    ).not.toBeInTheDocument();
  });

  it("reads a handed-in practice test as Submitted · practice with No grade, and a test with no questions as Open with a dash", async () => {
    // Given a handed-in practice test and a test with no questions
    const { services, student, course } = await seedStudentInCourse();
    const drill = await addTest(services, course.id, "Drill", {
      questions: 1,
      isPractice: true,
    });
    await services.answerService.submitAnswer({
      testId: drill.test.id,
      questionId: drill.questions[0].id,
      studentId: student.id,
      answer: { type: "free_text", text: "done" },
    });
    await services.testSubmissionService.submitTest(drill.test.id, student.id);
    await addTest(services, course.id, "Empty test", { questions: 0 });

    // When the course page renders
    await renderCourse(course.id);

    // Then the practice row has its own words and the empty test is out of To do
    const practiceRow = rowOf("Drill");
    expect(
      within(practiceRow).getByText("Submitted · practice"),
    ).toBeInTheDocument();
    expect(within(practiceRow).getByText("No grade")).toBeInTheDocument();
    const emptyRow = rowOf("Empty test");
    expect(within(emptyRow).getByText("No questions yet")).toBeInTheDocument();
    expect(within(emptyRow).getByText("—")).toBeInTheDocument();
    expect(
      within(emptyRow).getByRole("link", { name: "Open" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: /^To do/ }),
    ).not.toBeInTheDocument();
  });

  it("lists a test to do in both To do and All tests, with its meta line and tags but not its description", async () => {
    // Given a timed test with a description and mixed question types
    const { services, course } = await seedStudentInCourse();
    await addTest(services, course.id, "Timed exam", {
      questions: 2,
      timeLimitMinutes: 45,
      description: "Bring a calculator",
    });

    // When the course page renders
    await renderCourse(course.id);

    // Then both regions list it, once each, with the tag and meta, and no description
    const toDo = screen.getByRole("region", { name: "To do (1)" });
    expect(
      within(toDo).getByRole("link", { name: "Start" }),
    ).toBeInTheDocument();
    const row = rowOf("Timed exam");
    expect(within(row).getByText("Timed 45 min")).toBeInTheDocument();
    expect(within(row).getByText("2 questions")).toBeInTheDocument();
    expect(within(row).queryByText(/written/)).toBeNull();
    expect(screen.queryByText(/Bring a calculator/)).toBeNull();
  });

  it("says a course with no tests has none, and offers the way back", async () => {
    // Given a course with no tests
    const { course } = await seedStudentInCourse("Robotics Club");

    // When the course page renders
    await renderCourse(course.id);

    // Then it says so
    expect(screen.getByText("0 tests")).toBeInTheDocument();
    expect(screen.getByText("No tests yet")).toBeInTheDocument();
    expect(
      screen.getByText(
        "When your teacher adds a test to this course, it shows here and under To do on your home page.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to My courses" }),
    ).toHaveAttribute("href", "/student/dashboard");
    // And the breadcrumb spells it "My courses", as the top bar does
    expect(screen.getByRole("link", { name: "My courses" })).toHaveAttribute(
      "href",
      "/student/dashboard",
    );
  });

  it("orders the To do card with an open redo first, then in progress, then not started, each newest first", async () => {
    // Given an old test under a redo, then a test in progress, then two not started
    const { services, student, course } = await seedStudentInCourse();
    const redone = await addTest(services, course.id, "Redo quiz", {
      questions: 1,
    });
    const started = await addTest(services, course.id, "Half done");
    await addTest(services, course.id, "Older fresh");
    await addTest(services, course.id, "Newer fresh");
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

    // When the course page renders
    await renderCourse(course.id);

    // Then the card lists them in that order
    const toDo = screen.getByRole("region", { name: "To do (4)" });
    expect(
      within(toDo)
        .getAllByRole("listitem")
        .map((row) => within(row).getAllByRole("link")[0].textContent),
    ).toEqual(["Redo quiz", "Half done", "Newer fresh", "Older fresh"]);
  });

  it("lists only this course's tests with the signed-in student's own status, never a classmate's released score", async () => {
    // Given the student in two courses, and a classmate enrolled after her whose released score is 55
    const { services, student, course } = await seedStudentInCourse();
    const quiz = await addTest(services, course.id, "Quiz", { questions: 1 });
    const geometry = await services.courseService.createCourse({
      title: "Geometry",
      description: "",
      createdBy: "admin-1",
    });
    await services.enrollmentService.enrollStudent(
      geometry.id,
      student.id,
      "admin-1",
    );
    await addTest(services, geometry.id, "Geometry quiz");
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
    await handInAndGrade(services, classmate.id, quiz, 55);
    await services.testService.releaseGrades(quiz.test.id, "admin-1");

    // When the first course's page renders for her
    await renderCourse(course.id);

    // Then only that course's test shows, as still to do for her, and the classmate's score appears nowhere
    expect(screen.getByText("1 test · 1 to do")).toBeInTheDocument();
    const row = rowOf("Quiz");
    expect(within(row).getByText("To do")).toBeInTheDocument();
    expect(
      within(row).getByRole("link", { name: "Start" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Geometry quiz")).toBeNull();
    expect(screen.queryByText(/55/)).toBeNull();
  });
});
