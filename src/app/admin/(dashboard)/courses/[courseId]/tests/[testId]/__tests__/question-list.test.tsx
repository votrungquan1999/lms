// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  type FreeTextQuestion,
  MediaContentType,
  type Question,
} from "src/lib/question-service";
import { TEST_SCHOOL } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TestDetailPage from "../(tabs)/page";
import { QuestionList } from "../question-list";

const mockRequireAdminSession = vi.fn();

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
  unstable_rethrow: vi.fn(),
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

/** Builds a minimal free_text question, media-free, for the read-visibility tests. */
function freeTextQuestion(
  overrides: Partial<FreeTextQuestion> = {},
): FreeTextQuestion {
  return {
    id: "q-1",
    testId: "test-1",
    title: "Describe photosynthesis",
    content: "Describe the process.",
    order: 1,
    createdAt: new Date(0),
    weight: 1,
    media: [],
    type: "free_text",
    ...overrides,
  };
}

/**
 * Feature: Question List media preview
 * As an admin editing a test
 * I want each question's media to show in the preview list
 * So that I can confirm the attachment renders before students see it
 */

describe("Feature: Question List media preview", () => {
  describe("Scenario: A question carries an image attachment", () => {
    it("should render the image using its resolved url", () => {
      // Setup — a question whose media already has a resolved (presigned) url
      const question: Question = {
        id: "q-1",
        testId: "test-1",
        title: "Q1: Arrays",
        content: "What does this diagram show?",
        order: 1,
        createdAt: new Date(0),
        weight: 1,
        type: "free_text",
        media: [
          {
            key: "media/questions/q-1/diagram.png",
            url: "https://s3.example/signed/diagram.png",
            contentType: MediaContentType.PNG,
            order: 0,
          },
        ],
      };

      // Action
      render(<QuestionList questions={[question]} courseId="course-1" />);

      // Assert — the attachment renders as an image pointing at the resolved url
      const image = screen.getByAltText("Picture 1");
      expect(image).toHaveAttribute(
        "src",
        "https://s3.example/signed/diagram.png",
      );
    });
  });
});

/**
 * Feature: The empty state of a test belongs to the page, not the list.
 */
describe("Feature: Question list at zero questions", () => {
  it("renders no cards and no sentence of its own", () => {
    const { container } = render(
      <QuestionList questions={[]} courseId="course-1" />,
    );

    expect(container.textContent).toBe("");
    expect(screen.queryByText(/no questions yet/i)).not.toBeInTheDocument();
  });
});

/**
 * Feature: A teacher can see what a question already holds (Step 19)
 * As a teacher who already wrote a question
 * I want its stored model answer, explanation and answer-reveal setting visible on its card
 * So that I know what I'm changing before I open the edit panel
 */
describe("Feature: Question read-visibility", () => {
  describe("Scenario: a free_text question already carries a model answer, explanation and reveal override", () => {
    it("shows the model answer, explanation and current answer-reveal setting", () => {
      const question = freeTextQuestion({
        referenceAnswer: "Plants convert light into chemical energy.",
        explanation: "Focus on the role of chlorophyll.",
        answerRevealMode: "plain",
      });

      render(<QuestionList questions={[question]} courseId="course-1" />);

      expect(
        screen.getByText(/plants convert light into chemical energy/i),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/focus on the role of chlorophyll/i, {
          selector: "p",
        }),
      ).toBeInTheDocument();
      // The heading is a <span>; the edit panel renders the same wording as a <label>.
      expect(
        screen.getByText("How students see their answer:", {
          selector: "span",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/correct answer written out plainly/i, {
          selector: "p",
        }),
      ).toBeInTheDocument();
    });
  });

  describe("Scenario: a free_text question has no reveal-mode override", () => {
    it("shows the shared inherit label instead of a pool/list-only wording", () => {
      const question = freeTextQuestion({ answerRevealMode: undefined });

      render(<QuestionList questions={[question]} courseId="course-1" />);

      // Scoped to the read-only <p> — the edit panel also offers "Use test setting" as a radio Label.
      expect(
        screen.getByText(/use test setting/i, { selector: "p" }),
      ).toBeInTheDocument();
    });
  });
});

/**
 * Feature: A teacher can see how many students have already answered a
 * question before they change anything about it (Step 23)
 */
describe("Feature: Question card shows the answered-student count", () => {
  describe("Scenario: three distinct students have answered a question", () => {
    it("shows the count on the question card", () => {
      const question = freeTextQuestion();

      render(
        <QuestionList
          questions={[question]}
          courseId="course-1"
          handedInCounts={new Map([[question.id, 3]])}
        />,
      );

      expect(screen.getByText(/3 students answered/i)).toBeInTheDocument();
    });
  });

  describe("Scenario: nobody has answered a question yet", () => {
    it("shows no answered-count text on the card", () => {
      const question = freeTextQuestion();

      render(
        <QuestionList
          questions={[question]}
          courseId="course-1"
          answeredCounts={new Map()}
        />,
      );

      expect(screen.queryByText(/students? answered/i)).not.toBeInTheDocument();
    });
  });
});

/**
 * Feature: the admin test page wires the real answered-student count into
 * the question list (Step 23) — proves `countAnsweredStudentsByQuestionIds`
 * is actually called with every question on the test and its result reaches
 * the rendered card, not just that the component can render a passed-in map.
 */
describe("Feature: Test detail page wires the answered-student count", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("counts a student's revised answer once, from the real database", async () => {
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
    const question = await services.questionService.addQuestion(test.id, {
      title: "Explain gravity",
      content: "In your own words.",
      createdBy: "admin",
    });

    // Same student revises their answer — append-only storage means two rows.
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: "student-1",
      answer: { type: "free_text", text: "First attempt" },
    });
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: "student-1",
      answer: { type: "free_text", text: "Revised attempt" },
    });

    await services.testSubmissionService.submitTest(test.id, "student-1");

    const page = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(page);

    expect(screen.getByText(/1 student answered/i)).toBeInTheDocument();
  });

  it("leaves out a student who answered but has not handed in", async () => {
    // Given one student who handed in and one who is still writing, on the same question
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
    const question = await services.questionService.addQuestion(test.id, {
      title: "Explain gravity",
      content: "In your own words.",
      createdBy: "admin",
    });
    for (const studentId of ["student-1", "student-2"]) {
      await services.answerService.submitAnswer({
        testId: test.id,
        questionId: question.id,
        studentId,
        answer: { type: "free_text", text: `Answer from ${studentId}` },
      });
    }
    await services.testSubmissionService.submitTest(test.id, "student-1");

    // When the teacher opens the test page
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then the strip counts only the student who handed in
    expect(screen.getByText("1 student answered")).toBeInTheDocument();
    expect(screen.queryByText(/2 students answered/)).not.toBeInTheDocument();
  });
});

/**
 * Feature: the admin test page header counts MC questions with fewer than
 * 2 options separately from the needs-an-answer-key count (Step 35 / D72).
 */
describe("Feature: Test detail page wires the needs-answer-options count", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows a header count for questions missing options, distinct from the needs-an-answer-key count", async () => {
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

    // Zero options — this step's new defect.
    await services.questionService.addQuestion(
      test.id,
      {
        type: "single_select",
        title: "Q1",
        content: "Q1",
        options: [],
        createdBy: "admin",
      },
      { allowMissingAnswerKey: true },
    );
    // 2+ options, none correct — the pre-existing, distinct defect.
    await services.questionService.addQuestion(
      test.id,
      {
        type: "single_select",
        title: "Q2",
        content: "Q2",
        options: [
          { text: "a", isCorrect: false },
          { text: "b", isCorrect: false },
        ],
        createdBy: "admin",
      },
      { allowMissingAnswerKey: true },
    );

    const page = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(page);

    expect(
      screen.getByText("1 question needs answer options"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 question needs an answer key"),
    ).toBeInTheDocument();
  });
});

/**
 * Feature: A teacher deletes a question from a test, told what it does to
 * the marks of students who already answered it (Step 29 / D37/D47).
 */
describe("Feature: a teacher deletes a question from a test", () => {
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

  it("removes the question from the test on confirm", async () => {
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
    const question = await services.questionService.addQuestion(test.id, {
      title: "Explain gravity",
      content: "In your own words.",
      createdBy: "admin",
    });

    const page = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(page);

    await user.click(screen.getByRole("button", { name: /delete question/i }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: /^delete$/i,
      }),
    );

    // Wait on the rendered success message, not a direct DB poll — the
    // delete also writes a change-log row after the tombstone commits, and
    // a DB-only wait can observe the tombstone before that write settles,
    // racing this test's own teardown (which closes the DB connection).
    await waitFor(() => {
      expect(screen.getByText("Question deleted")).toBeInTheDocument();
    });

    const remaining = await services.questionService.listQuestions(test.id);
    expect(remaining).toEqual([]);
    expect(question.id).toBeDefined();
  });

  it("names that affected students' scores will change (not go to zero) when the question has been answered", async () => {
    const user = userEvent.setup();
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Explain gravity",
      description: "",
      createdBy: "admin",
    });
    const question = await services.questionService.addQuestion(test.id, {
      title: "Explain gravity",
      content: "In your own words.",
      createdBy: "admin",
    });

    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: "student-1",
      answer: { type: "free_text", text: "My attempt" },
    });

    const page = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(page);

    await user.click(screen.getByRole("button", { name: /delete question/i }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/change/i);
    expect(dialog).not.toHaveTextContent(/to zero/i);
  });

  it("shows a delete control for an image_answer question too", async () => {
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
    await services.questionService.addQuestion(test.id, {
      title: "Solve the integral",
      content: "Upload a photo of your handwritten solution.",
      createdBy: "admin",
      type: "image_answer",
    });

    const page = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(page);

    expect(
      screen.getByRole("button", { name: /delete question/i }),
    ).toBeInTheDocument();
  });
});

/**
 * Feature: each question appears as the student will see it, with a thin
 * teacher-only strip underneath: the answer key, how many students answered,
 * Edit, Delete and the explanation (or an amber prompt to add one).
 */
describe("Feature: the teacher strip under each question card", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows the answer key, answered count, Edit, Delete and explanation under each card, with plain type words and no key on a photo question", async () => {
    // Given a test with a single-choice, a multiple-choice, a written, a photo and a keyless choice question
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
    const single = await services.questionService.addQuestion(test.id, {
      type: "single_select",
      title: "Pick the prime",
      content: "Choose one.",
      options: [
        { text: "Seven", isCorrect: true },
        { text: "Eight", isCorrect: false },
      ],
      explanation: "Seven has two factors.",
      createdBy: "admin",
    });
    await services.questionService.addQuestion(test.id, {
      type: "multi_select",
      title: "Pick the primes",
      content: "Choose all.",
      options: [
        { text: "Two", isCorrect: true },
        { text: "Three", isCorrect: true },
        { text: "Four", isCorrect: false },
      ],
      mcGradingStrategy: "partial",
      createdBy: "admin",
    });
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain gravity",
      content: "In your words.",
      referenceAnswer: "Masses attract.",
      explanation: "Think of apples.",
      createdBy: "admin",
    });
    await services.questionService.addQuestion(test.id, {
      type: "image_answer",
      title: "Show your work",
      content: "Photograph it.",
      createdBy: "admin",
    });
    await services.questionService.addQuestion(
      test.id,
      {
        type: "single_select",
        title: "Unkeyed",
        content: "No key yet.",
        options: [
          { text: "A", isCorrect: false },
          { text: "B", isCorrect: false },
        ],
        createdBy: "admin",
      },
      { allowMissingAnswerKey: true },
    );
    if (single.type !== "single_select")
      throw new Error("expected single_select");
    const singleOptionId = single.options[0].id;
    for (const studentId of ["s-1", "s-2"]) {
      await services.answerService.submitAnswer({
        testId: test.id,
        questionId: single.id,
        studentId,
        answer: { type: "mc", selectedIds: [singleOptionId] },
      });
      await services.testSubmissionService.submitTest(test.id, studentId);
    }

    // When the teacher opens the Questions tab
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );
    const cardOf = (title: string) =>
      screen
        .getByText(new RegExp(`^Question \\d+: ${title}$`))
        .closest('[data-slot="card"]') as HTMLElement;
    const stripOf = (title: string) =>
      within(cardOf(title)).getByRole("complementary", {
        name: "Only you see this",
      });

    // Then a single-choice card names its key, its answered count, Edit, Delete and explanation
    const singleStrip = stripOf("Pick the prime");
    expect(singleStrip).toHaveTextContent("Answer key: Seven");
    expect(singleStrip).toHaveTextContent("2 students answered");
    expect(
      within(singleStrip).getByRole("button", { name: "Edit" }),
    ).toBeInTheDocument();
    expect(
      within(singleStrip).getByRole("button", { name: /^Delete/ }),
    ).toBeInTheDocument();
    expect(singleStrip).toHaveTextContent(
      "Explanation: Seven has two factors.",
    );
    expect(
      within(cardOf("Pick the prime")).getByText("Single choice"),
    ).toBeInTheDocument();

    // And the options read as a list with no answer marks or teacher labels in the card body
    const singleCard = cardOf("Pick the prime");
    expect(within(singleCard).getAllByRole("listitem")).toHaveLength(2);
    expect(singleCard).not.toHaveTextContent("(correct)");
    expect(singleCard).not.toHaveTextContent("Type:");
    expect(singleCard).not.toHaveTextContent("Grading:");

    // And a multiple-choice card joins the correct options and names the grading rule
    const multiStrip = stripOf("Pick the primes");
    expect(multiStrip).toHaveTextContent("Answer key: Two, Three");
    expect(multiStrip).toHaveTextContent("Partial credit");
    expect(
      within(cardOf("Pick the primes")).getByText("Multiple choice"),
    ).toBeInTheDocument();

    // And a choice question with no explanation shows the amber prompt with Add explanation
    expect(multiStrip).toHaveTextContent("No explanation");
    expect(multiStrip).toHaveTextContent(
      "Students see why an answer is right only when there is one.",
    );
    expect(
      within(multiStrip).getByRole("button", { name: "Add explanation" }),
    ).toBeInTheDocument();
    expect(multiStrip).not.toHaveTextContent("students answered");

    // And a written card shows its model answer and explanation
    const writtenStrip = stripOf("Explain gravity");
    expect(writtenStrip).toHaveTextContent("Model answer: Masses attract.");
    expect(writtenStrip).toHaveTextContent("Explanation: Think of apples.");
    expect(
      within(cardOf("Explain gravity")).getByText("Written answer"),
    ).toBeInTheDocument();

    // And a photo card has no key row and no explanation prompt
    const photoStrip = stripOf("Show your work");
    expect(photoStrip).not.toHaveTextContent("Answer key");
    expect(photoStrip).not.toHaveTextContent("No explanation");
    expect(
      within(cardOf("Show your work")).getByText("Photo answer"),
    ).toBeInTheDocument();

    // And a choice question with no correct option has no key row
    expect(stripOf("Unkeyed")).not.toHaveTextContent("Answer key");
  });

  it("flags a missing key on the card with a red badge and a link that opens the editor", async () => {
    // Given a written question with no model answer, a keyless choice question and a keyed one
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
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain gravity",
      content: "In your words.",
      createdBy: "admin",
    });
    await services.questionService.addQuestion(
      test.id,
      {
        type: "single_select",
        title: "Unkeyed",
        content: "No key yet.",
        options: [
          { text: "A", isCorrect: false },
          { text: "B", isCorrect: false },
        ],
        createdBy: "admin",
      },
      { allowMissingAnswerKey: true },
    );
    await services.questionService.addQuestion(test.id, {
      type: "single_select",
      title: "Keyed",
      content: "Has a key.",
      options: [
        { text: "A", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
      createdBy: "admin",
    });

    // When the teacher opens the Questions tab
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );
    const stripOf = (title: string) =>
      within(
        screen
          .getByText(new RegExp(`^Question \\d+: ${title}$`))
          .closest('[data-slot="card"]') as HTMLElement,
      ).getByRole("complementary", { name: "Only you see this" });

    // Then the written card says the model answer is missing and offers to add it
    expect(stripOf("Explain gravity")).toHaveTextContent("No model answer");
    expect(
      within(stripOf("Explain gravity")).getByRole("button", {
        name: "Add model answer",
      }),
    ).toBeInTheDocument();

    // And the choice card says the answer key is missing and offers to add it
    expect(stripOf("Unkeyed")).toHaveTextContent("No answer key");
    const addKey = within(stripOf("Unkeyed")).getByRole("button", {
      name: "Add answer key",
    });

    // And a keyed card shows no missing-key badge
    expect(stripOf("Keyed")).not.toHaveTextContent("No answer key");
    expect(stripOf("Keyed")).not.toHaveTextContent("No model answer");

    // And the link opens that question's editor
    await userEvent.setup().click(addKey);
    expect(
      await screen.findByRole("dialog", { name: /edit question/i }),
    ).toBeInTheDocument();
  });

  it("words a one-option choice card like the outline and never says there is no key next to a printed key", async () => {
    // Given a single choice question with only one option, marked correct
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
    await services.questionService.addQuestion(
      test.id,
      {
        type: "single_select",
        title: "Lonely",
        content: "Only one option.",
        options: [{ text: "A", isCorrect: true }],
        createdBy: "admin",
      },
      { allowMissingAnswerKey: true },
    );

    // When the teacher opens the Questions tab
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );
    const strip = within(
      screen
        .getByText(/^Question \d+: Lonely$/)
        .closest('[data-slot="card"]') as HTMLElement,
    ).getByRole("complementary", { name: "Only you see this" });

    // Then the card says it needs answer options, as the outline does
    expect(strip).toHaveTextContent("Needs answer options");
    expect(
      within(strip).getByRole("button", { name: "Add answer options" }),
    ).toBeInTheDocument();

    // And it never claims there is no key
    expect(strip).not.toHaveTextContent("No answer key");
  });

  it("names the All or nothing rule and shows no key row on a written question without a model answer", async () => {
    // Given a multiple-choice question graded all or nothing and a written question with no model answer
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
    await services.questionService.addQuestion(test.id, {
      type: "multi_select",
      title: "Pick the primes",
      content: "Choose all.",
      options: [
        { text: "Two", isCorrect: true },
        { text: "Three", isCorrect: true },
        { text: "Four", isCorrect: false },
      ],
      mcGradingStrategy: "all_or_nothing",
      createdBy: "admin",
    });
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain gravity",
      content: "In your words.",
      createdBy: "admin",
    });

    // When the teacher opens the Questions tab
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );
    const stripOf = (title: string) =>
      within(
        screen
          .getByText(new RegExp(`^Question \\d+: ${title}$`))
          .closest('[data-slot="card"]') as HTMLElement,
      ).getByRole("complementary", { name: "Only you see this" });

    // Then the multiple-choice strip names the rule in full
    expect(stripOf("Pick the primes")).toHaveTextContent("All or nothing");
    expect(stripOf("Pick the primes")).not.toHaveTextContent("Partial credit");

    // And the written strip has no key row
    expect(stripOf("Explain gravity")).not.toHaveTextContent("Answer key");
  });
});
