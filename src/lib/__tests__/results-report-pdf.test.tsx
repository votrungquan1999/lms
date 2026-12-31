import type { ReactElement } from "react";
import { isValidElement } from "react";
import { extractTextFromPdf } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/import-ai/document-extract";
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

/**
 * Makes the PDF and reads its text back. Spaces are dropped because a PDF
 * splits a line into pieces wherever the font changes.
 * @param model - The report to print.
 */
async function readPrintedText(model: StudentResultsReport): Promise<string> {
  const pdf = await renderResultsReportToBuffer(model);
  const file = new File([new Uint8Array(pdf)], "report.pdf");
  return withoutSpaces(await extractTextFromPdf(file));
}

/**
 * How far from the page's left edge a piece of text is printed.
 * @param model - The report to print.
 * @param piece - The exact text of one line, without its indent.
 */
async function leftEdgeOf(
  model: StudentResultsReport,
  piece: string,
): Promise<number> {
  const pdf = await renderResultsReportToBuffer(model);
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const file = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
  const { items } = await (await file.getPage(1)).getTextContent();
  const item = items.find((i) => "str" in i && i.str === piece);
  if (!item || !("transform" in item)) {
    throw new Error(`Not printed as one line: ${piece}`);
  }
  return item.transform[4];
}

/** The text without any white space. */
function withoutSpaces(text: string): string {
  return text.replace(/\s+/g, "");
}

describe("Feature: the printed PDF keeps every character", () => {
  it("prints Vietnamese in the title, headings, answers and feedback", async () => {
    // Given a report whose every text is Vietnamese
    const model = makeModel();
    model.student.storedName = "Nguyễn Thị Phương Thảo";
    const test = model.tests[0];
    test.title = "Khảo sát giữa năm";
    test.overallFeedback = "Tiến bộ rõ rệt, cần cẩn thận hơn";
    test.questions[0].title = "Giải bất phương trình bậc hai";
    test.questions[0].answer = ["Vẽ đồ thị rồi kết luận: ẵ ẫ ỡ ữ ỵ Ặ Ễ Ộ Ừ Đ"];
    test.questions[0].feedback = "Trình bày rõ ràng, lập luận đúng";

    // When the PDF is made and read back
    const printed = await readPrintedText(model);

    // Then each text is there, letter for letter
    for (const text of [
      `Results report — ${model.student.storedName}`,
      test.title,
      test.overallFeedback,
      test.questions[0].title,
      test.questions[0].answer[0],
      test.questions[0].feedback,
    ]) {
      expect(printed).toContain(withoutSpaces(text));
    }
  });

  it("prints accents typed as separate characters as whole letters", async () => {
    // Given an answer from a keyboard that sends each accent after its letter
    const model = makeModel();
    model.tests[0].questions[0].answer = ["Nguyễn Thị Thảo".normalize("NFD")];

    // When the PDF is made and read back
    const printed = await readPrintedText(model);

    // Then the accents sit on their letters
    expect(printed).toContain("NguyễnThịThảo");
  });

  it.each([
    ["spaces", "    "],
    ["a tab", "\t"],
  ])("keeps a program's lines indented with %s", async (_name, indent) => {
    // Given an answer that is a program with an indented line
    const model = makeModel();
    model.tests[0].questions[0].answer = [
      `n = 5\nwhile n > 0:\n${indent}n = n - 1`,
    ];

    // When the PDF is made
    const outer = await leftEdgeOf(model, "while n > 0:");
    const inner = await leftEdgeOf(model, "n = n - 1");

    // Then the inner line starts further right
    expect(inner).toBeGreaterThan(outer + 5);
  });

  it("keeps plain letters in a report made after one with their accented forms", async () => {
    // Given a report already made with an accented capital whose plain letter it lacks
    const earlier = makeModel();
    earlier.tests[0].questions[0].answer = ["Ỷ lại"];
    await renderResultsReportToBuffer(earlier);

    // When the next report has the plain letter
    const later = makeModel();
    later.tests[0].questions[0].answer = ["Yên Bái"];
    const printed = await readPrintedText(later);

    // Then the plain letter is printed
    expect(printed).toContain("Answer:YênBái");
  });

  it("prints math signs, arrows and ticks", async () => {
    // Given an answer with signs outside the everyday alphabet
    const model = makeModel();
    const signs = "x² ≤ 3 ⇒ x ∈ ℝ, △ABC ⊥ ∠A, π ≈ 3,14 → ✓";
    model.tests[0].questions[0].answer = [signs];

    // When the PDF is made and read back
    const printed = await readPrintedText(model);

    // Then every sign is there
    expect(printed).toContain(withoutSpaces(signs));
  });

  it("prints a box for a character no embedded font can draw", async () => {
    // Given an answer with emoji and Chinese
    const model = makeModel();
    model.tests[0].questions[0].answer = ["Em xong rồi 😀 👨‍👩‍👧 中 nhé"];

    // When the PDF is made and read back
    const printed = await readPrintedText(model);

    // Then each one is a box and the words around them stay
    expect(printed).toContain("Answer:Emxongrồi□□□□□nhéScore");
  });
});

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
