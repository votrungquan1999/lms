// @vitest-environment jsdom
import { render } from "@testing-library/react";
import type { StudentOption } from "src/components/student-question-card.ui";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentTestDetailPage from "../page";

const mockGetSession = vi.fn();
const mockRequireStudentSession = vi.fn();
// What the server hands the client answer form, as a client bundle would receive it.
const formOptions: StudentOption[][] = [];
const formReveals: {
  questionId: string;
  hasReveal: boolean;
  keys: string[];
}[] = [];

/** Every prop key reachable in a value, walking into React elements' props. */
function collectKeys(value: unknown, keys: Set<string>) {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
    return;
  }
  if (typeof value !== "object" || value === null) return;
  const node = value as Record<string, unknown>;
  const children = "$$typeof" in node ? node.props : node;
  if (typeof children !== "object" || children === null) return;
  for (const [key, inner] of Object.entries(children)) {
    keys.add(key);
    collectKeys(inner, keys);
  }
}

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
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
  cookies: vi.fn(),
}));
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn().mockResolvedValue({
    getSession: (...args: unknown[]) => mockGetSession(...args),
    requireStudentSession: (...args: unknown[]) =>
      mockRequireStudentSession(...args),
  }),
}));
vi.mock("../answer-form", () => ({
  AnswerForm: (props: {
    questionId: string;
    options?: StudentOption[];
    reveal?: unknown;
  }) => {
    if (props.options) {
      formOptions.push(JSON.parse(JSON.stringify(props.options)));
    }
    const keys = new Set<string>();
    collectKeys(props, keys);
    formReveals.push({
      questionId: props.questionId,
      hasReveal: props.reveal !== undefined,
      keys: [...keys],
    });
    return null;
  },
}));

/**
 * Feature: an unanswered question never carries the answer key to the browser
 * As a teacher who left the test settings at their defaults
 * I want students who have not answered yet to receive no correct-answer marks
 * So that the answer key cannot be read from the page before answering.
 */
describe("Feature: Student test page — unanswered answer key", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    formOptions.length = 0;
    formReveals.length = 0;
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  /** Seeds an enrolled, signed-in student and a default-settings test with one MC question. */
  async function seedStudentWithCapitalQuestion() {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    // Default settings: correct answers are revealed after submitting.
    const test = await services.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(test.id, {
      title: "Capital",
      content: "Capital of France?",
      createdBy: "admin",
      type: "single_select",
      options: [
        { text: "Paris", isCorrect: true },
        { text: "Lyon", isCorrect: false },
      ],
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
    const session = new StudentSession({
      email: "student@example.com",
      userId: "auth-1",
      username: "u1",
      studentId: student.id,
      schoolId: TEST_SCHOOL_ID,
    });
    signInAs(session);
    mockGetSession.mockResolvedValue(session);
    mockRequireStudentSession.mockResolvedValue(session);
    return { services, course, test, question, student };
  }

  async function renderStudentPage(courseId: string, testId: string) {
    render(
      await StudentTestDetailPage({
        params: Promise.resolve({ courseId, testId }),
        searchParams: Promise.resolve({}),
      }),
    );
  }

  it("hands the answer form options without an answer key on a default-settings test", async () => {
    const { course, test } = await seedStudentWithCapitalQuestion();

    await renderStudentPage(course.id, test.id);

    expect(formOptions).toHaveLength(1);
    expect(formOptions[0].map((option) => option.text)).toEqual([
      "Paris",
      "Lyon",
    ]);
    expect(formOptions[0].map((option) => Object.keys(option).sort())).toEqual([
      ["id", "text"],
      ["id", "text"],
    ]);
  });

  it("keeps the key off the answer form during a redo, though the reveal gate is open", async () => {
    const { services, course, test, question, student } =
      await seedStudentWithCapitalQuestion();
    const paris = question.options?.[0];
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [paris?.id ?? ""] },
    });
    await services.testSubmissionService.submitTest(test.id, student.id);
    await services.redoRequestService.requestRedo(test.id, student.id, "admin");

    await renderStudentPage(course.id, test.id);

    expect(formOptions).toHaveLength(1);
    expect(formOptions[0].map((option) => Object.keys(option).sort())).toEqual([
      ["id", "text"],
      ["id", "text"],
    ]);
  });
  it("hands the revealed question a ready view with no answer key and its unanswered sibling no reveal, in a practice test", async () => {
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
      isPractice: true,
    });
    const addQuestion = (title: string) =>
      services.questionService.addQuestion(test.id, {
        title,
        content: "Pick one",
        createdBy: "admin",
        type: "single_select",
        explanation: `${title} explained`,
        options: [
          { text: `${title} right`, isCorrect: true },
          { text: `${title} wrong`, isCorrect: false },
        ],
      });
    const revealed = await addQuestion("Q1");
    const unrevealed = await addQuestion("Q2");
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
    const session = new StudentSession({
      email: "student@example.com",
      userId: "auth-1",
      username: "u1",
      studentId: student.id,
      schoolId: TEST_SCHOOL_ID,
    });
    signInAs(session);
    mockGetSession.mockResolvedValue(session);
    mockRequireStudentSession.mockResolvedValue(session);
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: revealed.id,
      studentId: student.id,
      answer: { type: "mc", selectedIds: [revealed.options?.[1].id ?? ""] },
    });

    await renderStudentPage(course.id, test.id);

    const forQ1 = formReveals.find((r) => r.questionId === revealed.id);
    const forQ2 = formReveals.find((r) => r.questionId === unrevealed.id);
    expect(forQ1?.hasReveal).toBe(true);
    // The walker reaches the marked options, so the missing key means something.
    expect(forQ1?.keys).toContain("data-state");
    expect(forQ1?.keys).not.toContain("isCorrect");
    expect(forQ2?.hasReveal).toBe(false);
  });
});
