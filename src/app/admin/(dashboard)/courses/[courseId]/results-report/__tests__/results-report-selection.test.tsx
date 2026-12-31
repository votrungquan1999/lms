// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Student } from "src/lib/student-service";
import type { Test } from "src/lib/test-service";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import { describe, expect, it, vi } from "vitest";
import { ResultsReportSelectionProvider } from "../results-report-selection.state";
import {
  ExportButton,
  StudentChoiceList,
  TestChoiceList,
} from "../results-report-selection.ui";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

function makeStudents(): Student[] {
  return [
    {
      id: "stu-alice",
      username: "alice",
      name: "Alice",
      storedName: "Alice",
      createdBy: "admin",
      schoolIds: [TEST_SCHOOL_ID],
    },
    {
      id: "stu-bob",
      username: "bob",
      name: "Bob",
      storedName: "Bob",
      createdBy: "admin",
      schoolIds: [TEST_SCHOOL_ID],
    },
  ];
}

function makeTests(): Test[] {
  const base = {
    courseId: "course-1",
    description: "",
    showCorrectAnswerAfterSubmit: true,
    showGradeAfterSubmit: true,
    timeLimitMinutes: null,
    isPractice: false,
    answerRevealMode: "diff" as const,
    correctAnswersReleasedAt: null,
    gradesReleasedAt: null,
    createdAt: new Date(),
  };
  return [
    { ...base, id: "test-A", title: "Test A" },
    { ...base, id: "test-B", title: "Test B" },
    { ...base, id: "test-C", title: "Test C" },
  ];
}

/**
 * Renders the export view island the way the server page composes it.
 */
function renderView() {
  return render(
    <ResultsReportSelectionProvider
      courseId="course-1"
      students={makeStudents()}
      tests={makeTests()}
    >
      <StudentChoiceList labelledBy="s" />
      <TestChoiceList labelledBy="t" />
      <ExportButton />
    </ResultsReportSelectionProvider>,
  );
}

describe("results-report export view", () => {
  it("lists every enrolled student and course test as selectable options", () => {
    // Given the export view rendered with two students and three tests.
    renderView();

    // Then both students and all three tests are shown.
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("Test A")).toBeInTheDocument();
    expect(screen.getByText("Test B")).toBeInTheDocument();
    expect(screen.getByText("Test C")).toBeInTheDocument();
  });

  it("navigates to the download route with the picked student and only the checked tests", async () => {
    // Given the export view.
    const user = userEvent.setup();
    push.mockClear();
    renderView();

    // When the admin picks Alice, checks tests A and C, then clicks Export.
    await user.click(screen.getByRole("radio", { name: /Alice/ }));
    await user.click(screen.getByLabelText("Test A"));
    await user.click(screen.getByLabelText("Test C"));
    await user.click(screen.getByRole("button", { name: "Export PDF" }));

    // Then navigation targets the download route with Alice + A + C, not B.
    expect(push).toHaveBeenCalledTimes(1);
    const url = push.mock.calls[0][0] as string;
    expect(url).toContain("/admin/courses/course-1/results-report/download");
    expect(url).toContain("studentId=stu-alice");
    expect(url).toContain("testId=test-A");
    expect(url).toContain("testId=test-C");
    expect(url).not.toContain("test-B");
  });

  it("hard-blocks Export until both a student and at least one test are selected", async () => {
    // Given the export view with nothing selected.
    const user = userEvent.setup();
    push.mockClear();
    renderView();
    const exportButton = screen.getByRole("button", { name: "Export PDF" });

    // Then Export is disabled and clicking it does not navigate.
    expect(exportButton).toBeDisabled();
    await user.click(exportButton);
    expect(push).not.toHaveBeenCalled();

    // And selecting only a student keeps it disabled.
    await user.click(screen.getByRole("radio", { name: /Alice/ }));
    expect(exportButton).toBeDisabled();

    // When the admin also selects at least one test, Export becomes enabled.
    await user.click(screen.getByLabelText("Test A"));
    expect(exportButton).toBeEnabled();
  });

  it("hints why Export PDF is disabled until a student and a test are picked", async () => {
    // Given the export view with nothing selected.
    const user = userEvent.setup();
    renderView();

    // Then the disabled button carries a hint explaining what it needs.
    expect(
      screen.getByText("Pick a student and at least one test"),
    ).toBeInTheDocument();

    // When the admin picks a student and a test, the hint disappears.
    await user.click(screen.getByRole("radio", { name: /Alice/ }));
    await user.click(screen.getByLabelText("Test A"));
    expect(
      screen.queryByText("Pick a student and at least one test"),
    ).not.toBeInTheDocument();
  });

  it("narrows the students to those whose name or @username matches the search", async () => {
    // Given the export view with a student whose name has accents
    const user = userEvent.setup();
    render(
      <ResultsReportSelectionProvider
        courseId="course-1"
        students={[
          {
            id: "s1",
            storedName: "Nguyễn Thị Phương Thảo",
            username: "thao9a",
          },
          { id: "s2", storedName: "Trần Hoàng Bảo Ngọc", username: "ngoc9a" },
        ]}
        tests={makeTests()}
      >
        <StudentChoiceList labelledBy="s" />
        <ExportButton />
      </ResultsReportSelectionProvider>,
    );
    const search = screen.getByRole("searchbox", { name: "Search students" });
    const shownNames = () =>
      screen
        .queryAllByRole("radio")
        .map((radio) => radio.parentElement?.textContent);

    // When the admin types part of the name without accents
    await user.type(search, "phuong thao");

    // Then only that student is left
    expect(shownNames()).toEqual(["Nguyễn Thị Phương Thảo @thao9a"]);

    // When the admin picks that student and searches another by @username
    await user.click(screen.getByRole("radio"));
    await user.clear(search);
    await user.type(search, "@ngoc");

    // Then the other student is listed and the pick is kept
    expect(shownNames()).toEqual(["Trần Hoàng Bảo Ngọc @ngoc9a"]);
    expect(
      screen.getByText(/One PDF for Nguyễn Thị Phương Thảo/),
    ).toBeInTheDocument();

    // When nothing matches, the list says so
    await user.clear(search);
    await user.type(search, "zzz");
    expect(shownNames()).toEqual([]);
    expect(screen.getByText("No students match")).toBeInTheDocument();
  });

  it("explains why each list is empty and links back to the course page", () => {
    // Given a course with no enrolled students and no tests.
    render(
      <ResultsReportSelectionProvider
        courseId="course-1"
        students={[]}
        tests={[]}
      >
        <StudentChoiceList labelledBy="s" />
        <TestChoiceList labelledBy="t" />
      </ResultsReportSelectionProvider>,
    );

    // Then the student list links to the Students tab, where students are added, and the test list to the Tests tab.
    expect(
      screen.getByRole("link", { name: /no students enrolled yet/i }),
    ).toHaveAttribute("href", "/admin/courses/course-1/students");
    expect(screen.getByRole("link", { name: /no tests yet/i })).toHaveAttribute(
      "href",
      "/admin/courses/course-1",
    );
  });

  it("lets each list decide its own empty state independently", () => {
    // Given a course with students enrolled but no tests yet.
    render(
      <ResultsReportSelectionProvider
        courseId="course-1"
        students={makeStudents()}
        tests={[]}
      >
        <StudentChoiceList labelledBy="s" />
        <TestChoiceList labelledBy="t" />
      </ResultsReportSelectionProvider>,
    );

    // Then only the empty tests list shows its explanation.
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /no tests yet/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/no students enrolled yet/i),
    ).not.toBeInTheDocument();
  });
});
