// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { composeFromPoolsAction } from "../compose-from-pools-actions";
import { ComposeFromPoolsForm } from "../compose-from-pools-form";

vi.mock("../compose-from-pools-actions", () => ({
  composeFromPoolsAction: vi.fn(),
}));

const POOLS = [
  {
    id: "pool-1",
    name: "Algebra",
    description: "Equations and graphs",
    questionCount: 5,
  },
  { id: "pool-2", name: "Geometry", description: "", questionCount: 3 },
];

const PAGE = {
  testId: "t1",
  courseId: "c1",
  testTitle: "Unit Test",
  highestExistingQuestionNumber: 2,
};

/**
 * Feature: From question bank
 * As an admin editing a test
 * I want to draw questions from question pools
 * So that I can compose a test from a shared bank.
 */

describe("Feature: From question bank form", () => {
  it("renders a row for each available pool", () => {
    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    expect(screen.getAllByTestId("compose-pool-row")).toHaveLength(2);
    expect(screen.getByText("Algebra")).toBeInTheDocument();
    expect(screen.getByText("Geometry")).toBeInTheDocument();
  });

  it("submits the selected pool and its count to the compose action", async () => {
    const user = userEvent.setup();
    vi.mocked(composeFromPoolsAction).mockResolvedValue({
      success: true,
      message: "Added 2 questions from the question bank.",
    });

    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    await user.click(screen.getByLabelText("Use pool Algebra"));
    const countInput = screen.getByLabelText("How many from Algebra");
    fireEvent.change(countInput, { target: { value: "2" } });
    await user.click(
      screen.getByRole("button", { name: /^Add \d+ questions?$/ }),
    );

    await waitFor(() => expect(composeFromPoolsAction).toHaveBeenCalled());

    // The submitted FormData carries only the selected pool with its count.
    const formData = vi.mocked(composeFromPoolsAction).mock.calls[0][1];
    const selections = JSON.parse(formData.get("selections") as string);
    expect(selections).toEqual([{ poolId: "pool-1", count: 2 }]);

    expect(
      await screen.findByText("Added 2 questions from the question bank."),
    ).toBeInTheDocument();
  });

  it("clears the selection so the checkbox and count box agree after a successful compose", async () => {
    const user = userEvent.setup();
    vi.mocked(composeFromPoolsAction).mockResolvedValue({
      success: true,
      message: "Added 2 questions from the question bank.",
    });

    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    await user.click(screen.getByLabelText("Use pool Algebra"));
    fireEvent.change(screen.getByLabelText("How many from Algebra"), {
      target: { value: "2" },
    });
    await user.click(
      screen.getByRole("button", { name: /^Add \d+ questions?$/ }),
    );
    await screen.findByText("Added 2 questions from the question bank.");

    expect(screen.getByLabelText("Use pool Algebra")).not.toBeChecked();
    expect(screen.getByLabelText("How many from Algebra")).toBeDisabled();
  });

  it("keeps the selection so a retry doesn't need re-picking after a refused compose", async () => {
    const user = userEvent.setup();
    vi.mocked(composeFromPoolsAction).mockResolvedValue({
      success: false,
      message: "Unauthorized: admin access required",
    });

    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    await user.click(screen.getByLabelText("Use pool Algebra"));
    fireEvent.change(screen.getByLabelText("How many from Algebra"), {
      target: { value: "2" },
    });
    await user.click(
      screen.getByRole("button", { name: /^Add \d+ questions?$/ }),
    );
    await screen.findByText("Unauthorized: admin access required");

    expect(screen.getByLabelText("Use pool Algebra")).toBeChecked();
    const countInput = screen.getByLabelText("How many from Algebra");
    expect(countInput).toBeEnabled();
    expect(countInput).toHaveValue(2);
  });

  it("keeps the add button disabled until a pool is ticked", async () => {
    const user = userEvent.setup();
    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    const add = screen.getByRole("button", { name: /^Add \d+ questions?$/ });
    expect(add).toBeDisabled();
    expect(add).toHaveTextContent("Add 0 questions");

    await user.click(screen.getByLabelText("Use pool Algebra"));
    expect(
      screen.getByRole("button", { name: "Add 1 question" }),
    ).toBeEnabled();
  });

  it("sums the ticked pools in the summary and says which question numbers they become", async () => {
    const user = userEvent.setup();
    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    await user.click(screen.getByLabelText("Use pool Algebra"));
    await user.click(screen.getByLabelText("Use pool Geometry"));
    fireEvent.change(screen.getByLabelText("How many from Algebra"), {
      target: { value: "4" },
    });
    // A count above what the pool holds is capped at its size
    fireEvent.change(screen.getByLabelText("How many from Geometry"), {
      target: { value: "9" },
    });

    const summary = screen.getByRole("complementary", {
      name: "What will be added",
    });
    expect(summary).toHaveTextContent("7 questions");
    expect(summary).toHaveTextContent("4 of 5");
    expect(summary).toHaveTextContent("3 of 3");
    expect(summary).toHaveTextContent(
      "They join Unit Test after Question 2, so they become Questions 3–9.",
    );
    expect(
      screen.getByRole("button", { name: "Add 7 questions" }),
    ).toBeEnabled();
  });

  it("names the first question number when the test has no questions yet", async () => {
    const user = userEvent.setup();
    render(
      <ComposeFromPoolsForm
        {...PAGE}
        highestExistingQuestionNumber={0}
        pools={POOLS}
      />,
    );

    await user.click(screen.getByLabelText("Use pool Algebra"));
    fireEvent.change(screen.getByLabelText("How many from Algebra"), {
      target: { value: "3" },
    });

    expect(
      screen.getByRole("complementary", { name: "What will be added" }),
    ).toHaveTextContent("it has none yet, so they become Questions 1–3");
  });

  it("offers the test after a successful add and empties the summary", async () => {
    const user = userEvent.setup();
    vi.mocked(composeFromPoolsAction).mockResolvedValue({
      success: true,
      message: "Added 1 question from the question bank.",
    });
    render(<ComposeFromPoolsForm {...PAGE} pools={POOLS} />);

    await user.click(screen.getByLabelText("Use pool Algebra"));
    await user.click(screen.getByRole("button", { name: "Add 1 question" }));

    expect(
      await screen.findByText("Added 1 question from the question bank."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the test" })).toHaveAttribute(
      "href",
      "/admin/courses/c1/tests/t1",
    );
    expect(
      screen.getByRole("complementary", { name: "What will be added" }),
    ).toHaveTextContent("0 questions");
  });

  it("keeps a ticked pool checked and clickable after a refusal reveals it emptied", async () => {
    const user = userEvent.setup();
    vi.mocked(composeFromPoolsAction).mockResolvedValue({
      success: false,
      message: "Algebra has no questions to draw",
    });

    const { rerender } = render(
      <ComposeFromPoolsForm {...PAGE} pools={POOLS} />,
    );

    await user.click(screen.getByLabelText("Use pool Algebra"));
    await user.click(
      screen.getByRole("button", { name: /^Add \d+ questions?$/ }),
    );
    await screen.findByText("Algebra has no questions to draw");

    // Mirrors the server's revalidatePath refreshing the pools prop after
    // the refusal discovered Algebra was actually empty.
    rerender(
      <ComposeFromPoolsForm
        {...PAGE}
        pools={[
          { id: "pool-1", name: "Algebra", description: "", questionCount: 0 },
          { id: "pool-2", name: "Geometry", description: "", questionCount: 3 },
        ]}
      />,
    );

    const checkbox = screen.getByLabelText("Use pool Algebra");
    expect(checkbox).toBeChecked();
    expect(checkbox).toBeEnabled();

    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();
  });

  it("disables the checkbox for a pool with no questions to draw", () => {
    const pools = [
      { id: "pool-1", name: "Algebra", description: "", questionCount: 5 },
      { id: "pool-2", name: "Empty", description: "", questionCount: 0 },
    ];
    render(<ComposeFromPoolsForm {...PAGE} pools={pools} />);

    expect(screen.getByLabelText("Use pool Algebra")).toBeEnabled();
    expect(screen.getByLabelText("Use pool Empty")).toBeDisabled();
  });

  it("explains and disables the button when every pool has no questions", () => {
    const pools = [
      { id: "pool-1", name: "Empty A", description: "", questionCount: 0 },
      { id: "pool-2", name: "Empty B", description: "", questionCount: 0 },
    ];
    render(<ComposeFromPoolsForm {...PAGE} pools={pools} />);

    expect(screen.getByText(/No pool has questions yet/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Add \d+ questions?$/ }),
    ).toBeDisabled();
  });

  it("tells the teacher when no pools exist", () => {
    render(<ComposeFromPoolsForm {...PAGE} pools={[]} />);

    expect(
      screen.getByText(/No question pools exist yet/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open question bank" }),
    ).toHaveAttribute("href", "/admin/pools");
  });
});
