import type { ReactElement } from "react";
import { isValidElement } from "react";
import {
  QuestionGradeStatus,
  type StudentResultsReport,
} from "src/lib/results-report-assembler";
import {
  ResultsReportDocument,
  renderResultsReportToBuffer,
} from "src/lib/results-report-pdf";
import { TestStatus } from "src/lib/test-status-service";
import { TEST_SCHOOL_ID, withTestDb } from "src/tests/create-test-db";
import { describe, expect, it } from "vitest";
import { makeAssembler } from "./results-report-assembler.helpers";

const dbIt = withTestDb(it);

/**
 * Recursively collects every rendered text fragment from a React element tree,
 * so structural presence can be asserted without scraping binary PDF bytes.
 * @param node - A React node (element, string, number, array, or nullish).
 */
function collectText(node: unknown): string[] {
  if (node == null || typeof node === "boolean") return [];
  if (typeof node === "string") return [node];
  if (typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(collectText);
  if (isValidElement(node)) {
    const { children } = (node as ReactElement<{ children?: unknown }>).props;
    return collectText(children);
  }
  return [];
}

/**
 * A fully-assembled two-test report model for one student, with per-question
 * breakdowns covering a graded question and a pending one.
 */
function makeModel(): StudentResultsReport {
  return {
    student: {
      id: "s-1",
      username: "alice",
      name: "Alice",
      storedName: "Alice",
      createdBy: "admin",
      schoolIds: [TEST_SCHOOL_ID],
    },
    tests: [
      {
        testId: "t-A",
        title: "Test A",
        score: 80,
        gradeStatus: QuestionGradeStatus.Graded,
        status: TestStatus.Graded,
        overallFeedback: "Great work on A",
        questions: [
          {
            questionId: "q-1",
            title: "Explain X",
            answer: ["My answer"],
            gradeStatus: QuestionGradeStatus.Graded,
            score: 8,
            feedback: "Good",
            hasAnswer: true,
          },
        ],
      },
      {
        testId: "t-B",
        title: "Test B",
        score: null,
        gradeStatus: QuestionGradeStatus.Pending,
        status: TestStatus.Submitted,
        overallFeedback: null,
        questions: [
          {
            questionId: "q-2",
            title: "Capital of France?",
            answer: ["Paris"],
            gradeStatus: QuestionGradeStatus.Pending,
            score: null,
            feedback: null,
            hasAnswer: true,
          },
        ],
      },
    ],
  };
}

describe("renderResultsReportToBuffer", () => {
  it("renders a multi-test report model to a non-empty PDF buffer", async () => {
    // Given a fully-assembled two-test report model.
    const model = makeModel();

    // When the renderer produces PDF output for the model.
    const buffer = await renderResultsReportToBuffer(model);

    // Then the output is a non-empty PDF (byte signature present, length > 0).
    expect(buffer.length).toBeGreaterThan(0);
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("includes the student name and every selected test's title and question titles in the document tree", () => {
    // Given a two-test report model with per-question breakdowns.
    const model = makeModel();

    // When the document element tree is built.
    const text = collectText(ResultsReportDocument(model));

    // Then it surfaces the student and each selected test + question title.
    expect(text.some((t) => t.includes("Alice"))).toBe(true);
    expect(text).toContain("Test A");
    expect(text).toContain("Test B");
    expect(text).toContain("Explain X");
    expect(text).toContain("Capital of France?");
  });

  it("titles the report with the name the teacher typed, not the nickname", () => {
    // Given a student whose nickname differs from the name the teacher typed
    const base = makeModel();
    const model: StudentResultsReport = {
      ...base,
      student: {
        ...base.student,
        name: "Olive",
        storedName: "Nguyen Thi Olive",
      },
    };

    // When the document tree is rendered
    const text = collectText(ResultsReportDocument(model));

    // Then the title carries the typed name
    expect(text.join("")).toContain("Results report — Nguyen Thi Olive");
  });

  it("prints each test's own plain status word next to its title instead of the stored code name", () => {
    // Given one test per status, each with a distinct title.
    const base = makeModel().tests[0];
    const expectedWords: Array<[TestStatus, string]> = [
      [TestStatus.NotStarted, "Not started"],
      [TestStatus.InProgress, "In progress"],
      [TestStatus.Submitted, "Submitted — waiting for grades"],
      [TestStatus.Graded, "Graded"],
    ];
    const model = makeModel();
    model.tests = expectedWords.map(([status]) => ({
      ...base,
      testId: status,
      title: `Title for ${status}`,
      status,
    }));

    // When the document element tree is built.
    const text = collectText(ResultsReportDocument(model));

    // Then the word right after each test's own "Status: " label is that status's phrase.
    for (const [status, word] of expectedWords) {
      const sectionStart = text.indexOf(`Title for ${status}`);
      const statusLabel = text.indexOf("Status: ", sectionStart);
      expect(text[statusLabel + 1]).toBe(word);
    }
    for (const code of Object.values(TestStatus)) {
      expect(text).not.toContain(code);
    }
  });

  it("shows 'Overall score: Pending' for a test that is not started", () => {
    // Given a not-started test with no score yet.
    const model = makeModel();
    model.tests = [
      {
        ...makeModel().tests[1],
        status: TestStatus.NotStarted,
        questions: [],
      },
    ];

    // When the document element tree is built.
    const text = collectText(ResultsReportDocument(model));

    // Then the overall score reads Pending.
    const label = text.indexOf("Overall score: ");
    expect(text[label + 1]).toBe("Pending");
  });

  it("labels a counted-blank question's score '0 (no answer)' but a genuinely graded question's score plainly", () => {
    // Given a submitted, graded test with a blank question (counted 0) next
    // to an answered, scored question.
    const model: StudentResultsReport = {
      student: {
        id: "s-1",
        username: "alice",
        name: "Alice",
        storedName: "Alice",
        createdBy: "admin",
        schoolIds: [TEST_SCHOOL_ID],
      },
      tests: [
        {
          testId: "t-A",
          title: "Test A",
          score: 4,
          gradeStatus: QuestionGradeStatus.Graded,
          status: TestStatus.Graded,
          overallFeedback: null,
          questions: [
            {
              questionId: "q-blank",
              title: "Blank question",
              answer: [],
              gradeStatus: QuestionGradeStatus.Graded,
              score: 0,
              feedback: null,
              hasAnswer: false,
            },
            {
              questionId: "q-answered",
              title: "Answered question",
              answer: ["My answer"],
              gradeStatus: QuestionGradeStatus.Graded,
              score: 8,
              feedback: null,
              hasAnswer: true,
            },
          ],
        },
      ],
    };

    // When the document element tree is built.
    const text = collectText(ResultsReportDocument(model));

    // Then the blank's row names the counted zero as having no answer, and
    // the answered row's real score has no such suffix.
    expect(text).toContain("0 (no answer)");
    expect(text).toContain("8");
    expect(text).not.toContain("8 (no answer)");
  });
});

describe("Feature: a report assembled for a student with a nickname", () => {
  dbIt(
    "titles the PDF with the typed name, read through the assembler",
    async ({ db }) => {
      // Given a student a teacher typed as "Nguyen Thi Olive" who chose the nickname "Olive"
      const { assembler, studentService } = makeAssembler(db);
      const student = await studentService.createStudentDocument({
        authUserId: "auth-olive",
        username: "olive",
        name: "Nguyen Thi Olive",
        createdBy: "admin-1",
      });
      await studentService.setDisplayName(student.id, "Olive", student.id);

      // When the report is assembled and its document tree built
      const report = await assembler.buildReport(student.id, []);
      const text = collectText(ResultsReportDocument(report));

      // Then the title carries the typed name and not the nickname
      expect(text.join("")).toContain("Results report — Nguyen Thi Olive");
      expect(text.join("")).not.toContain("Results report — Olive");
    },
  );
});
