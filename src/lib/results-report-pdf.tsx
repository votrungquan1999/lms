import path from "node:path";
import {
  Document,
  type DocumentProps,
  Font,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type {
  QuestionBreakdownEntry,
  StudentResultsReport,
  StudentTestReportEntry,
} from "./results-report-assembler";
import { QuestionGradeStatus } from "./results-report-assembler";
import { TestStatus } from "./test-status-service";

/** The fonts' folder; next.config.ts copies it into the deployed download route. */
const FONT_DIR = path.join(process.cwd(), "src/lib/fonts/pdf");

/** Every font file the report uses, by the family and style it is asked for. */
const FONTS = [
  // The PDF format's built-in fonts have no Vietnamese letters, so the report embeds its own.
  { fontFamily: "Liberation Sans", file: "LiberationSans-Regular.ttf" },
  {
    fontFamily: "Liberation Sans",
    file: "LiberationSans-Bold.ttf",
    fontWeight: 700,
  },
  {
    fontFamily: "Liberation Sans",
    file: "LiberationSans-Italic.ttf",
    fontStyle: "italic" as const,
  },
  // Math signs, arrows and ticks the first family lacks; the regular file also stands in for its italic.
  { fontFamily: "DejaVu Sans", file: "DejaVuSans.ttf" },
  {
    fontFamily: "DejaVu Sans",
    file: "DejaVuSans.ttf",
    fontStyle: "italic" as const,
  },
];
type ReportFont = (typeof FONTS)[number];

for (const { fontFamily, file, fontWeight, fontStyle } of FONTS) {
  Font.register({
    family: fontFamily,
    src: path.join(FONT_DIR, file),
    fontWeight,
    fontStyle,
  });
}

/**
 * Loads one font and looks up each of its characters once.
 * The library remembers a glyph as it was first met: a plain letter first met
 * as part of an accented one would be missing from every later report.
 * @param font - The font to load; a repeat call costs only the lookups.
 */
async function loadFont({
  fontFamily,
  fontWeight,
  fontStyle,
}: ReportFont): Promise<void> {
  const descriptor = { fontFamily, fontWeight, fontStyle };
  await Font.load(descriptor);
  const font = Font.getFont(descriptor)?.data;
  for (const codePoint of font?.characterSet ?? []) {
    font?.glyphForCodePoint(codePoint);
  }
}

/** The report's own fonts, tried in this order for each character. */
const FONT_FAMILIES = ["Liberation Sans", "DejaVu Sans"];

const styles = StyleSheet.create({
  page: {
    padding: 32,
    fontSize: 11,
    fontFamily: FONT_FAMILIES,
  },
  title: { fontSize: 18, marginBottom: 16, fontWeight: "bold" },
  test: { marginBottom: 16 },
  testHeader: { fontSize: 14, fontWeight: "bold", marginBottom: 4 },
  meta: { marginBottom: 2, color: "#333" },
  feedback: { marginBottom: 6, fontStyle: "italic", color: "#555" },
  question: {
    marginBottom: 6,
    paddingLeft: 8,
    borderLeftWidth: 1,
    borderLeftColor: "#ccc",
  },
  questionTitle: { fontWeight: "bold" },
});

/** Words printed after "Status:"; the Record makes a new TestStatus a compile error here. */
const STATUS_WORDS: Record<TestStatus, string> = {
  [TestStatus.NotStarted]: "Not started",
  [TestStatus.InProgress]: "In progress",
  [TestStatus.Submitted]: "Submitted — waiting for grades",
  [TestStatus.Graded]: "Graded",
};

/**
 * Whether one of the report's fonts has this character. True while the fonts are not loaded yet.
 * @param character - One whole character.
 */
function canDraw(character: string): boolean {
  // The PDF library looks fonts up by 16-bit unit, so it never finds one for a longer character such as an emoji.
  if (character.length > 1) return false;
  return FONT_FAMILIES.some((fontFamily) => {
    const font = Font.getFont({ fontFamily })?.data;
    return !font || font.hasGlyphForCodePoint(character.charCodeAt(0));
  });
}

/**
 * Stored text as the PDF can draw it.
 * @param text - A name, title, answer or feedback as it was typed.
 */
function printable(text: string): string {
  return (
    text
      // Some Vietnamese keyboards send accents as separate characters, which the PDF draws beside the letter.
      .normalize("NFC")
      // The PDF drops tabs and the spaces that start a line, so a program would lose its indents.
      .replaceAll("\t", "    ")
      .replace(/^ +/gm, (indent) => "\u00a0".repeat(indent.length))
      // Invisible marks, such as the joiners inside an emoji.
      .replace(/(?!\n)[\p{Cc}\p{Cf}\p{Variation_Selector}]/gu, "")
      // An unknown character would otherwise be printed as wrong letters.
      .replace(/[^\n]/gu, (character) => (canDraw(character) ? character : "□"))
  );
}

/**
 * Presentation-only label for a score that may be pending manual grading.
 * @param score - The numeric score, or null when not yet graded.
 * @param gradeStatus - Whether the score is finalised or pending.
 * @param hasAnswer - Whether the student answered (per-question only);
 * a counted blank names itself so the reader doesn't mistake it for a real 0.
 */
function scoreLabel(
  score: number | null,
  gradeStatus: QuestionGradeStatus,
  hasAnswer = true,
): string {
  if (gradeStatus === QuestionGradeStatus.Pending || score === null) {
    return "Pending";
  }
  if (!hasAnswer) {
    return `${score} (no answer)`;
  }
  return String(score);
}

/**
 * Renders a single question's breakdown row.
 * @param question - The per-question breakdown entry.
 */
function QuestionRow(question: QuestionBreakdownEntry): ReactElement {
  return (
    <View style={styles.question} key={question.questionId}>
      <Text style={styles.questionTitle}>{printable(question.title)}</Text>
      <Text style={styles.meta}>
        Answer: {printable(question.answer.join(", "))}
      </Text>
      <Text style={styles.meta}>
        Score:{" "}
        {scoreLabel(question.score, question.gradeStatus, question.hasAnswer)}
      </Text>
      {question.feedback ? (
        <Text style={styles.meta}>
          Feedback: {printable(question.feedback)}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Renders a single test's section: header, score/status, overall feedback,
 * and the per-question breakdown.
 * @param test - The per-test report entry.
 */
function TestSection(test: StudentTestReportEntry): ReactElement {
  return (
    <View style={styles.test} key={test.testId}>
      <Text style={styles.testHeader}>{printable(test.title)}</Text>
      <Text style={styles.meta}>
        Overall score: {scoreLabel(test.score, test.gradeStatus)}
      </Text>
      <Text style={styles.meta}>Status: {STATUS_WORDS[test.status]}</Text>
      {test.overallFeedback ? (
        <Text style={styles.feedback}>
          Feedback: {printable(test.overallFeedback)}
        </Text>
      ) : null}
      {test.questions.map((question) => QuestionRow(question))}
    </View>
  );
}

/**
 * Builds the `@react-pdf/renderer` element tree for a student's results
 * report. Pure presentation: it renders only what the model already contains
 * and performs no data fetching or score/status derivation.
 * @param model - The fully-assembled report model.
 * @returns The renderable PDF document element.
 */
export function ResultsReportDocument(
  model: StudentResultsReport,
): ReactElement<DocumentProps> {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>
          Results report — {printable(model.student.storedName)}
        </Text>
        {model.tests.map((test) => TestSection(test))}
      </Page>
    </Document>
  );
}

/**
 * Renders a student's results report to a PDF buffer.
 * @param model - The fully-assembled report model.
 * @returns A promise resolving to the PDF bytes.
 */
export async function renderResultsReportToBuffer(
  model: StudentResultsReport,
): Promise<Buffer> {
  await Promise.all(FONTS.map(loadFont));
  return renderToBuffer(ResultsReportDocument(model));
}
