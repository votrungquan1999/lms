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
    expect(within(card).getByText("2 (correct)")).toBeInTheDocument();
    expect(within(card).getByText("4")).toBeInTheDocument();
    expect(within(card).getByText("7 (correct)")).toBeInTheDocument();
    expect(
      within(card)
        .getByText(/^Grading:$/)
        .closest("p"),
    ).toHaveTextContent("Partial credit");
    expect(
      within(card)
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
    // And: the legend counts add up to the five questions, in the test page's words
    expect(within(strip).getByText("No answer key 3")).toBeInTheDocument();
    expect(within(strip).getByText("No explanation 1")).toBeInTheDocument();
    expect(within(strip).getByText("Ready 1")).toBeInTheDocument();
    // And: each box's target exists, and the page has a top to go back to
    for (const order of [1, 2, 3, 4, 5]) {
      expect(document.getElementById(`question-${order}`)).not.toBeNull();
    }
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
});
