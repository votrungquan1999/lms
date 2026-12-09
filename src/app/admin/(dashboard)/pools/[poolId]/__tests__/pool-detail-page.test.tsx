// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { Db } from "mongodb";
import { MediaContentType } from "src/lib/question-service";
import { TEST_SCHOOL, TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PoolDetailPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({
    requireAdminSession: vi.fn(async () => ({
      userId: "admin-1",
      school: TEST_SCHOOL,
    })),
  })),
}));

describe("Feature: Pool detail page — question preview formatting", () => {
  let db: Db;

  beforeEach(async () => {
    ({ db } = await setupTestDb());
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("renders a pool question's content through the markdown renderer, not as raw source", async () => {
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      title: "Q1",
      content: "This is **bold** text.",
      createdBy: "admin-1",
    });

    const ui = await PoolDetailPage({
      params: Promise.resolve({ poolId: pool.id }),
    });
    render(ui);

    // Bold renders as an element, not literal asterisks — scoped to the
    // rendered preview, since the Edit modal legitimately keeps
    // the raw markdown source in its own (unrelated) textarea.
    const strongEl = screen.getByText("bold", { selector: "strong" });
    const preview = strongEl.closest(".prose");
    if (!preview) throw new Error("Expected a rendered markdown preview");
    expect(within(preview as HTMLElement).queryByText(/\*\*bold\*\*/)).toBe(
      null,
    );
  });

  it("shows a multi-select question as a student would see it, with its key, settings and picture", async () => {
    // Given: a multi-select pool question with a picture and an explanation
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    const key = `media/schools/${TEST_SCHOOL_ID}/questions/aaaaaaaa-0000.png`;
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      title: "Pick the primes",
      content:
        "Which of these numbers are prime, as the long text goes on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on?",
      createdBy: "admin-1",
      type: "multi_select",
      options: [
        { text: "2", isCorrect: true },
        { text: "4", isCorrect: false },
        { text: "7", isCorrect: true },
      ],
      mcGradingStrategy: "partial",
      explanation: "Primes have exactly two divisors.",
      media: [
        {
          key,
          contentType: MediaContentType.PNG,
          order: 0,
          size: 100,
          fileName: "a.png",
        },
      ],
    });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: the card reads like the student's, with the teacher-only key beneath
    const heading = screen.getByText("Question 1: Pick the primes");
    const card = heading.closest('[data-slot="card"]');
    if (!(card instanceof HTMLElement)) throw new Error("Expected a card");
    // The still-inline edit form also holds the text, so read the rendered markdown
    expect(card.querySelector(".prose")).toHaveTextContent(/and on\?/);
    expect(card).not.toHaveTextContent("…");
    const header = heading.closest('[data-slot="card-header"]');
    if (!(header instanceof HTMLElement)) throw new Error("Expected a header");
    expect(within(header).getByText("Multiple choice")).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: /delete question/i }),
    ).toBeInTheDocument();
    expect(
      within(header).getByRole("button", { name: /^edit/i }),
    ).toBeInTheDocument();
    // Each option shows a Correct mark only when it is a right answer
    const optionRow = (text: string) => {
      const row = within(card)
        .getByText(text, { selector: "li span" })
        .closest("li");
      if (!row) throw new Error(`Expected an option row for ${text}`);
      return row;
    };
    expect(within(optionRow("2")).getByText("Correct")).toBeInTheDocument();
    expect(within(optionRow("4")).queryByText("Correct")).toBeNull();
    expect(within(optionRow("7")).getByText("Correct")).toBeInTheDocument();
    // The teacher strip says who sees it and lists the key and settings
    const strip = within(card).getByRole("complementary", {
      name: "Only you see this",
    });
    expect(within(strip).getByText("Correct: 2, 7")).toBeInTheDocument();
    expect(
      within(strip)
        .getByText(/^Grading:$/)
        .closest("p"),
    ).toHaveTextContent("Partial credit");
    expect(
      within(strip)
        .getByText(/^Explanation:$/)
        .closest("p"),
    ).toHaveTextContent("Primes have exactly two divisors.");
    const picture = within(card).getByRole("img", { name: "Picture 1" });
    expect(picture).toHaveAttribute("src", `https://fake-s3.local/get/${key}`);
  });

  it("shows a free-text question's model answer and answer-reveal setting, with no answered count", async () => {
    // Given: a free-text pool question with a model answer and a reveal override
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      title: "Explain gravity",
      content: "In your own words.",
      createdBy: "admin-1",
      referenceAnswer: "Masses attract each other.",
      answerRevealMode: "diff",
    });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: the key shows the model answer and the reveal setting, nothing test-only
    const card = screen
      .getByText("Question 1: Explain gravity")
      .closest('[data-slot="card"]');
    if (!(card instanceof HTMLElement)) throw new Error("Expected a card");
    expect(
      within(card)
        .getByText(/^Model answer:$/)
        .closest("p"),
    ).toHaveTextContent("Masses attract each other.");
    expect(
      within(card)
        .getByText(/^How students see their answer:$/)
        .closest("p"),
    ).toHaveTextContent("Side-by-side comparison");
    expect(card).not.toHaveTextContent(/have answered this/);
    expect(card).not.toHaveTextContent(/Needs an answer key/);
  });

  it("shows a strip with one box per question, coloured by what it lacks, and a box jumps to its question", async () => {
    // Given: five questions in different states of readiness
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    const add = (title: string, extra: Record<string, unknown>) =>
      services.poolQuestionService.addPoolQuestion(pool.id, {
        title,
        content: "Body",
        createdBy: "admin-1",
        ...extra,
      });
    // Written with no model answer: no answer key
    await add("Written, no key", {});
    // Choice with a key but no explanation: no explanation
    await add("Choice, no explanation", {
      type: "single_select",
      options: [
        { text: "Yes", isCorrect: true },
        { text: "No", isCorrect: false },
      ],
    });
    // Complete: ready
    await add("Complete", {
      referenceAnswer: "A model answer.",
      explanation: "Because.",
    });
    // A model answer of only spaces counts as missing
    await add("Spaces only", {
      referenceAnswer: "   ",
      explanation: "Because.",
    });
    // The service refuses a one-option choice question, so cut an option by hand
    const single = await add("One option", {
      type: "single_select",
      options: [
        { text: "Yes", isCorrect: true },
        { text: "No", isCorrect: false },
      ],
      explanation: "Because.",
    });
    await db
      .collection("pool_question")
      .updateOne({ id: single.id }, { $pop: { options: 1 } });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: the strip has a box per question, in order, linking to its card
    const strip = screen.getByRole("region", { name: "Question outline" });
    const boxes = within(strip).getAllByRole("link");
    expect(boxes.map((box) => box.getAttribute("href"))).toEqual([
      "#question-1",
      "#question-2",
      "#question-3",
      "#question-4",
      "#question-5",
    ]);
    expect(boxes[0]).toHaveAccessibleName("Question 1, written, no answer key");
    expect(boxes[1]).toHaveAccessibleName(
      "Question 2, single choice, no explanation",
    );
    expect(boxes[2]).toHaveAccessibleName("Question 3, written");
    expect(boxes[3]).toHaveAccessibleName("Question 4, written, no answer key");
    expect(boxes[4]).toHaveAccessibleName(
      "Question 5, single choice, needs answer options",
    );
    // And: the box colour tells what the question lacks (red no key or too few options, amber no explanation, grey ready)
    expect(boxes[0]).toHaveClass("text-destructive");
    expect(boxes[1]).toHaveClass("text-warning");
    expect(boxes[2]).toHaveClass("text-muted-foreground");
    expect(boxes[3]).toHaveClass("text-destructive");
    expect(boxes[4]).toHaveClass("text-destructive");
    // And: the legend counts every card badge, so the no-key written question with no explanation counts under both
    expect(
      within(strip).getByText("No answer key or model answer 3"),
    ).toBeInTheDocument();
    expect(within(strip).getByText("No explanation 2")).toBeInTheDocument();
    expect(within(strip).getByText("Ready 1")).toBeInTheDocument();
    // And: each box's target exists, and the page has a top to go back to
    for (const order of [1, 2, 3, 4, 5]) {
      expect(document.getElementById(`question-${order}`)).not.toBeNull();
    }
    // And: every question's card header carries its Edit and Delete buttons
    for (const order of [1, 2, 3, 4, 5]) {
      const header = document
        .getElementById(`question-${order}`)
        ?.querySelector('[data-slot="card-header"]');
      if (!(header instanceof HTMLElement)) {
        throw new Error(`Expected a header on question ${order}`);
      }
      expect(
        within(header).getByRole("button", { name: /^edit/i }),
      ).toBeInTheDocument();
      expect(
        within(header).getByRole("button", { name: /delete question/i }),
      ).toBeInTheDocument();
    }
    expect(document.getElementById("top")).not.toBeNull();
  });

  it("names the red legend entry after what the cards say when every counted question is a choice question or every one is written", async () => {
    // Given: a pool whose only flagged question is a choice question with too few options
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Choice pool",
      description: "",
      createdBy: "admin-1",
    });
    const single = await services.poolQuestionService.addPoolQuestion(pool.id, {
      title: "One option",
      content: "Body",
      createdBy: "admin-1",
      type: "single_select",
      options: [
        { text: "Yes", isCorrect: true },
        { text: "No", isCorrect: false },
      ],
      explanation: "Because.",
    });
    // The service refuses a one-option choice question, so cut an option by hand
    await db
      .collection("pool_question")
      .updateOne({ id: single.id }, { $pop: { options: 1 } });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: the legend uses the choice cards' word
    const strip = screen.getByRole("region", { name: "Question outline" });
    expect(within(strip).getByText("No answer key 1")).toBeInTheDocument();
  });

  it("shows no strip for a pool with no questions", async () => {
    // Given: an empty pool
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Empty pool",
      description: "",
      createdBy: "admin-1",
    });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: there is no outline and no legend
    expect(
      screen.queryByRole("region", { name: "Question outline" }),
    ).toBeNull();
    expect(screen.queryByText(/No answer key/)).toBeNull();
  });

  it("puts the description and the question count on one subtitle line, and just the count when there is no description", async () => {
    // Given: a described pool with one question and an undescribed empty pool
    const services = getTestServices();
    const described = await services.questionPoolService.createPool({
      name: "Described",
      description: "Linear equations",
      createdBy: "admin-1",
    });
    await services.poolQuestionService.addPoolQuestion(described.id, {
      title: "Q1",
      content: "Body",
      createdBy: "admin-1",
    });
    const plain = await services.questionPoolService.createPool({
      name: "Plain",
      description: "",
      createdBy: "admin-1",
    });

    // When / Then: each subtitle reads as one line
    const { unmount } = render(
      await PoolDetailPage({
        params: Promise.resolve({ poolId: described.id }),
      }),
    );
    expect(
      screen.getByText("Linear equations · 1 question"),
    ).toBeInTheDocument();
    unmount();
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: plain.id }) }),
    );
    expect(screen.getByText("0 questions")).toBeInTheDocument();
  });

  it("says 'None yet' for a blank model answer or explanation and 'Use test setting' for an unset reveal mode", async () => {
    // Given: a written question with a spaces-only model answer and nothing else set
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      title: "Explain gravity",
      content: "In your own words.",
      createdBy: "admin-1",
      referenceAnswer: "   ",
    });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: each blank line says so in the strip's words
    const strip = screen.getByRole("complementary", {
      name: "Only you see this",
    });
    const line = (label: RegExp) => {
      const paragraph = within(strip).getByText(label).closest("p");
      if (!paragraph) throw new Error(`Expected a line for ${label}`);
      return paragraph;
    };
    expect(line(/^Model answer:$/)).toHaveTextContent("None yet");
    expect(line(/^Explanation:$/)).toHaveTextContent("None yet");
    expect(line(/^How students see their answer:$/)).toHaveTextContent(
      "Use test setting",
    );
  });

  it("lists a single-choice question's key without a grading line, and shows no key line when no option is marked", async () => {
    // Given: a single-choice question with a key and one whose key was cleared by hand
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    const options = [
      { text: "Paris", isCorrect: true },
      { text: "Berlin", isCorrect: false },
    ];
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      title: "Capital",
      content: "Pick one",
      createdBy: "admin-1",
      type: "single_select",
      options,
    });
    const keyless = await services.poolQuestionService.addPoolQuestion(
      pool.id,
      {
        title: "Keyless",
        content: "Pick one",
        createdBy: "admin-1",
        type: "single_select",
        options,
      },
    );
    await db
      .collection("pool_question")
      .updateOne(
        { id: keyless.id },
        { $set: { "options.$[].isCorrect": false } },
      );

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: only the keyed question has a Correct line, and neither has a grading line
    const strips = screen.getAllByRole("complementary", {
      name: "Only you see this",
    });
    expect(within(strips[0]).getByText("Correct: Paris")).toBeInTheDocument();
    expect(within(strips[1]).queryByText(/^Correct:/)).toBeNull();
    expect(screen.queryByText(/^Grading:$/)).toBeNull();
  });

  it("offers a header link to the add form", async () => {
    // Given: a pool whose questions 1 to 3 were written, then question 3 and 1 deleted
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Python loops",
      description: "",
      createdBy: "admin-1",
    });
    const written = [];
    for (const title of ["Q1", "Q2", "Q3"]) {
      written.push(
        await services.poolQuestionService.addPoolQuestion(pool.id, {
          title,
          content: "Body",
          createdBy: "admin-1",
        }),
      );
    }
    await services.poolQuestionService.deletePoolQuestion(
      written[2].id,
      "admin-1",
    );
    await services.poolQuestionService.deletePoolQuestion(
      written[0].id,
      "admin-1",
    );

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: the header link points at the form
    expect(screen.getByRole("link", { name: "Add question" })).toHaveAttribute(
      "href",
      "#add-q",
    );
  });

  it("tells a teacher an empty pool has no questions yet, above the add form", async () => {
    // Given: an empty pool
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Fresh pool",
      description: "",
      createdBy: "admin-1",
    });

    // When: the teacher opens the pool page
    render(
      await PoolDetailPage({ params: Promise.resolve({ poolId: pool.id }) }),
    );

    // Then: the empty line shows above the add form
    expect(screen.getByText("No questions yet")).toBeInTheDocument();
    expect(document.getElementById("add-q")).toBeInTheDocument();
  });
});
