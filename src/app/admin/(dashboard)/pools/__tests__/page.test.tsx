// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { TEST_SCHOOL } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PoolsPage from "../page";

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

const questionInput = { content: "Body", createdBy: "admin-1" };

describe("Feature: Question bank page", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lists a pool as a row with its description, question count and an Open link", async () => {
    // Given: one pool holding two questions
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Algebra basics",
      description: "Linear equations",
      createdBy: "admin-1",
    });
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      ...questionInput,
      title: "Q1",
    });
    await services.poolQuestionService.addPoolQuestion(pool.id, {
      ...questionInput,
      title: "Q2",
    });

    // When: the teacher opens the question bank
    render(await PoolsPage());

    // Then: the page names itself and summarises the bank
    expect(
      screen.getByRole("heading", { name: "Question bank" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "1 pool · reusable questions you can draw into any test",
      ),
    ).toBeInTheDocument();
    // The table title is plain text so the page keeps one heading.
    expect(screen.getByText("Pools (1)")).toBeInTheDocument();
    expect(screen.getAllByRole("heading")).toHaveLength(1);

    // And: the row carries the pool's facts and opens the pool
    const row = screen.getByTestId("pool-row");
    expect(within(row).getByText("Algebra basics")).toBeInTheDocument();
    expect(within(row).getByText("Linear equations")).toBeInTheDocument();
    expect(within(row).getByText("2 questions")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: /^Open/ })).toHaveAttribute(
      "href",
      `/admin/pools/${pool.id}`,
    );

    // And: the footnote says how to use a pool, as plain text
    expect(
      screen.getByText(
        "To use a pool, open a test and choose Add question ▾ → From question bank.",
      ),
    ).toBeInTheDocument();
  });

  it("says '1 question' for one question and 'No questions yet' for an empty pool, never '0 questions'", async () => {
    // Given: a pool with one question and a pool with none
    const services = getTestServices();
    const filled = await services.questionPoolService.createPool({
      name: "Filled",
      description: "",
      createdBy: "admin-1",
    });
    await services.questionPoolService.createPool({
      name: "Empty",
      description: "",
      createdBy: "admin-1",
    });
    await services.poolQuestionService.addPoolQuestion(filled.id, {
      ...questionInput,
      title: "Q1",
    });

    // When: the teacher opens the question bank
    render(await PoolsPage());

    // Then: each row words its count on its own
    const rowNamed = (name: string) => {
      const row = screen
        .getByText(name)
        .closest<HTMLElement>('[data-testid="pool-row"]');
      if (!row) throw new Error(`Expected a row for ${name}`);
      return row;
    };
    const filledRow = rowNamed("Filled");
    const emptyRow = rowNamed("Empty");
    expect(within(filledRow).getByText("1 question")).toBeInTheDocument();
    expect(within(emptyRow).getByText("No questions yet")).toBeInTheDocument();
    expect(screen.queryByText(/0 questions/)).not.toBeInTheDocument();
    // And: a pool without a description has only its name in the text column
    expect(filledRow.querySelectorAll("p")).toHaveLength(0);
  });

  it("does not count a question the teacher deleted", async () => {
    // Given: a pool whose only question was deleted
    const services = getTestServices();
    const pool = await services.questionPoolService.createPool({
      name: "Pool",
      description: "",
      createdBy: "admin-1",
    });
    const question = await services.poolQuestionService.addPoolQuestion(
      pool.id,
      { ...questionInput, title: "Q1" },
    );
    await services.poolQuestionService.deletePoolQuestion(
      question.id,
      "admin-1",
    );

    // When: the teacher opens the question bank
    render(await PoolsPage());

    // Then: the pool reads as empty
    expect(screen.getByText("No questions yet")).toBeInTheDocument();
  });

  it("tells a teacher with no pools to use New pool, with no table", async () => {
    // Given: a school with no pools
    // When: the teacher opens the question bank
    render(await PoolsPage());

    // Then: the subtitle counts zero and the empty line names the New pool button
    expect(
      screen.getByText(
        "0 pools · reusable questions you can draw into any test",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('No pools yet. Click "New pool" to create one.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Pools \(/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("pool-row")).not.toBeInTheDocument();
  });
});
