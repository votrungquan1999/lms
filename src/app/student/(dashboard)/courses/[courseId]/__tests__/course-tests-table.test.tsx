// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  CourseRowGroup,
  StudentAction,
  StudentWordTone,
} from "src/lib/student-status-words";
import { describe, expect, it } from "vitest";
import { CourseTestsTable } from "../course-tests-table";
import type { CourseRowData } from "../test-row.ui";

function row(title: string, overrides: Partial<CourseRowData>): CourseRowData {
  return {
    testId: title,
    courseId: "c1",
    title,
    meta: "3 questions",
    timeLimitMinutes: null,
    isPractice: false,
    hasNoQuestions: false,
    label: "To do",
    tone: StudentWordTone.Grey,
    action: StudentAction.Start,
    score: "—",
    group: CourseRowGroup.ToDo,
    ...overrides,
  };
}

/** Six kinds of test, plus one with no questions. */
const FIXTURE: CourseRowData[] = [
  row("Fresh", {}),
  row("Half done", { label: "In progress · 1 of 3" }),
  row("Hidden grade", {
    label: "Submitted — waiting for grades",
    group: CourseRowGroup.Waiting,
    action: StudentAction.Open,
  }),
  row("Marked", {
    label: "Graded",
    group: CourseRowGroup.Graded,
    score: "91 / 100",
    action: StudentAction.SeeResult,
  }),
  row("Redo with score", {
    label: "Redo requested",
    score: "80 / 100",
    action: StudentAction.Continue,
  }),
  row("Drill", {
    label: "Practice",
    isPractice: true,
    group: null,
    score: "No grade",
    action: StudentAction.Open,
  }),
  row("Empty test", {
    label: "Not started",
    hasNoQuestions: true,
    group: null,
    action: StudentAction.Open,
  }),
];

const titlesShown = () =>
  within(screen.getByRole("region", { name: /All tests/ }))
    .getAllByRole("listitem")
    .map((li) => within(li).getAllByRole("link")[0].textContent);

describe("Feature: the course page's chips filter tests by what the student sees", () => {
  it("counts each chip from the status words, so a redo that keeps its score is To do and not Graded, and shows only the members when one is pressed", async () => {
    // Given the six kinds of test and one with no questions
    render(<CourseTestsTable rows={FIXTURE} />);

    // Then each chip counts its members
    const chips = screen.getByRole("group", { name: "Filter tests" });
    const count = (name: string) =>
      within(chips).getByRole("button", { name: new RegExp(`^${name} \\d+$`) })
        .textContent;
    expect(count("All")).toBe("All 7");
    expect(count("To do")).toBe("To do 3");
    expect(count("Waiting")).toBe("Waiting 1");
    expect(count("Graded")).toBe("Graded 1");
    expect(count("Practice")).toBe("Practice 1");

    // When the student presses To do
    await userEvent.click(
      within(chips).getByRole("button", { name: /^To do/ }),
    );

    // Then the pressed chip says so and only the to do tests show, redo included
    expect(
      within(chips).getByRole("button", { name: /^To do/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(titlesShown()).toEqual(["Fresh", "Half done", "Redo with score"]);

    // And Graded shows only the graded one, never the redo that keeps its score
    await userEvent.click(
      within(chips).getByRole("button", { name: /^Graded/ }),
    );
    expect(titlesShown()).toEqual(["Marked"]);

    // And Practice shows the practice test
    await userEvent.click(
      within(chips).getByRole("button", { name: /^Practice/ }),
    );
    expect(titlesShown()).toEqual(["Drill"]);
  });
});

describe("Feature: the course page's heading and chips", () => {
  it("names the list without a count, because the chips carry the counts", () => {
    // Given three tests
    render(
      <CourseTestsTable
        rows={[row("One", {}), row("Two", {}), row("Three", {})]}
      />,
    );

    // Then the heading is just the name and the All chip holds the count
    expect(
      screen.getByRole("heading", { name: "All tests" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All 3" })).toBeInTheDocument();
  });
});

describe("Feature: the course page's search finds tests by title", () => {
  it("finds a title ignoring case and accents, keeps the chip counts, says No tests match, and shows everything for a blank search", async () => {
    // Given three tests, one titled with an accent
    const rows = [
      row("Bài Tâm", {}),
      row("Fractions", {}),
      row("Decimals", {}),
    ];
    render(<CourseTestsTable rows={rows} />);
    const box = screen.getByRole("searchbox", { name: "Search tests" });
    expect(box).toHaveAttribute("placeholder", "Search 3 tests");

    // When the student types without the accent
    await userEvent.type(box, "TAM");

    // Then only the accented title shows, and the chip counts ignore the search
    expect(titlesShown()).toEqual(["Bài Tâm"]);
    expect(
      screen.getByRole("button", { name: "All 3", pressed: true }),
    ).toBeInTheDocument();

    // And a search nothing matches says so
    await userEvent.clear(box);
    await userEvent.type(box, "zzz");
    expect(screen.getByText("No tests match")).toBeInTheDocument();

    // And a blank search shows every test again
    await userEvent.clear(box);
    await userEvent.type(box, "   ");
    expect(titlesShown()).toEqual(["Bài Tâm", "Fractions", "Decimals"]);
  });

  it("combines the Waiting chip with a search, narrowing to waiting tests whose title matches", async () => {
    // Given two waiting tests and a to do test whose titles share a word
    const rows = [
      row("Algebra quiz", {}),
      row("Algebra exam", {
        label: "Submitted — waiting for grades",
        group: CourseRowGroup.Waiting,
        action: StudentAction.Open,
      }),
      row("Geometry exam", {
        label: "Submitted — waiting for grades",
        group: CourseRowGroup.Waiting,
        action: StudentAction.Open,
      }),
    ];
    render(<CourseTestsTable rows={rows} />);

    // When the student presses Waiting
    const chips = screen.getByRole("group", { name: "Filter tests" });
    await userEvent.click(
      within(chips).getByRole("button", { name: /^Waiting/ }),
    );

    // Then only the waiting tests show
    expect(titlesShown()).toEqual(["Algebra exam", "Geometry exam"]);

    // And searching "algebra" keeps the chip and narrows the list to the one test in both
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search tests" }),
      "algebra",
    );
    expect(titlesShown()).toEqual(["Algebra exam"]);
    expect(
      within(chips).getByRole("button", { name: /^Waiting/ }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("says Search 1 test for a course with one test", () => {
    render(<CourseTestsTable rows={[row("Only", {})]} />);
    expect(
      screen.getByRole("searchbox", { name: "Search tests" }),
    ).toHaveAttribute("placeholder", "Search 1 test");
  });
});
