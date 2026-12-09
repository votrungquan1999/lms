import type { StudentAnswer } from "src/lib/answer-service";
import type { Grade } from "src/lib/grade-service";
import { GradingMode } from "src/lib/grading-mode";
import type { Question } from "src/lib/question-service";
import { gradingHref } from "./href";
import { type LegendEntry, QuestionRowUi } from "./question-row.ui";
import {
  countBoxStates,
  QuestionBoxState,
  questionBoxState,
  type StudentBoxData,
  scoreToneState,
} from "./question-row-state";

interface StudentRowProps {
  boxes: StudentBoxData[];
  currentStudentId: string | null;
  questionId: string;
  testTitle: string;
  /** Students without a box because they have not started. */
  notStarted: number;
  basePath: string;
  needsOnly: boolean;
  isPractice: boolean;
  /** The question is single or multiple choice, so the system grades it and the boxes show correct, partly right or wrong. */
  isChoice: boolean;
}

interface QuestionRowProps {
  /** The test's live questions in order. */
  questions: Question[];
  studentId: string;
  currentQuestionId: string;
  answers: Map<string, StudentAnswer>;
  /** When each question's latest answer was saved. */
  answerSavedAt: Map<string, Date>;
  grades: Map<string, Grade>;
  /** The student's test is handed in. */
  handedIn: boolean;
  /** The student has an open redo request. */
  redoOpen: boolean;
  isPractice: boolean;
  basePath: string;
  needsOnly: boolean;
}

/** The question number row for one student: every live question's state, with a link to open it. */
export function QuestionRow({
  questions,
  studentId,
  currentQuestionId,
  answers,
  answerSavedAt,
  grades,
  handedIn,
  redoOpen,
  isPractice,
  basePath,
  needsOnly: needsOnlyRequested,
}: QuestionRowProps) {
  // A practice test has nothing to filter.
  const needsOnly = needsOnlyRequested && !isPractice;
  const boxes = questions.map((question) => {
    const grade = grades.get(question.id);
    const state = questionBoxState({
      question,
      answer: answers.get(question.id),
      latestAnswerAt: answerSavedAt.get(question.id),
      grade,
      handedIn,
      redoOpen,
      isPractice,
    });
    return {
      id: question.id,
      text: String(question.order),
      label: `Q${question.order}`,
      state,
      // A teacher-graded written box is coloured by its score; the check marks it as graded by the teacher.
      tone:
        state === QuestionBoxState.Graded && grade
          ? scoreToneState(grade.score)
          : undefined,
      href: gradingHref({
        basePath,
        mode: GradingMode.Student,
        studentId,
        questionId: question.id,
        needsOnly,
      }),
      current: question.id === currentQuestionId,
    };
  });
  return (
    <QuestionRowUi
      boxes={
        needsOnly
          ? boxes.filter(
              (box) => box.current || box.state === QuestionBoxState.NeedsGrade,
            )
          : boxes
      }
      // Counts stay over every question so the legend does not shift with the filter.
      legend={legendOf(
        countBoxStates(boxes.map((box) => box.tone ?? box.state)),
        isPractice,
      )}
      isPractice={isPractice}
      needsOnly={needsOnly}
      toggleHref={gradingHref({
        basePath,
        mode: GradingMode.Student,
        studentId,
        questionId: currentQuestionId,
        needsOnly: !needsOnly,
      })}
      nothingNeedsGrading={
        !boxes.some((box) => box.state === QuestionBoxState.NeedsGrade)
      }
    />
  );
}

/** One legend entry per state that has at least one box; a zero count would only add noise. */
function entriesOf(
  counts: Record<QuestionBoxState, number>,
  parts: [string, QuestionBoxState][],
  swatch: boolean,
): LegendEntry[] {
  return parts
    .filter(([, state]) => counts[state] > 0)
    .map(([label, state]) => ({
      text: `${label} ${counts[state]}`,
      swatch: swatch ? state : undefined,
    }));
}

/** The legend under the By student number row: how many questions are in each state. */
function legendOf(
  counts: Record<QuestionBoxState, number>,
  isPractice: boolean,
): LegendEntry[] {
  if (isPractice) {
    return entriesOf(
      counts,
      [
        ["Answered", QuestionBoxState.Answered],
        ["Blank", QuestionBoxState.Blank],
      ],
      false,
    );
  }
  return entriesOf(
    counts,
    [
      ["Correct", QuestionBoxState.Correct],
      ["Wrong", QuestionBoxState.Wrong],
      ["Partly right", QuestionBoxState.PartlyRight],
      ["Graded by you", QuestionBoxState.Graded],
      ["Needs grade", QuestionBoxState.NeedsGrade],
      ["Blank", QuestionBoxState.Blank],
    ],
    true,
  );
}

/** The legend under the By question row: how many students' boxes are in each state, each with its box colour. */
function studentLegendOf(
  counts: Record<QuestionBoxState, number>,
  isPractice: boolean,
  isChoice: boolean,
): LegendEntry[] {
  if (isPractice) {
    return entriesOf(
      counts,
      [
        ["Answered", QuestionBoxState.Answered],
        ["Still writing", QuestionBoxState.StillWriting],
        ["Blank", QuestionBoxState.Blank],
      ],
      true,
    );
  }
  if (isChoice) {
    return entriesOf(
      counts,
      [
        ["Correct", QuestionBoxState.Correct],
        ["Partly right (light blue)", QuestionBoxState.PartlyRight],
        ["Wrong", QuestionBoxState.Wrong],
        ["Still writing (mid blue)", QuestionBoxState.StillWriting],
        ["Redo requested", QuestionBoxState.RedoRequested],
        ["Blank", QuestionBoxState.Blank],
      ],
      true,
    );
  }
  return entriesOf(
    counts,
    [
      ["Correct", QuestionBoxState.Correct],
      ["Partly right (light blue)", QuestionBoxState.PartlyRight],
      ["Wrong", QuestionBoxState.Wrong],
      ["Graded by you", QuestionBoxState.Graded],
      ["Needs grade", QuestionBoxState.NeedsGrade],
      ["Still writing (mid blue)", QuestionBoxState.StillWriting],
      ["Redo requested", QuestionBoxState.RedoRequested],
      ["Blank", QuestionBoxState.Blank],
    ],
    true,
  );
}

/** The student row of By question: one box per student for the question on screen. */
export function StudentRow({
  boxes,
  currentStudentId,
  questionId,
  testTitle,
  notStarted,
  basePath,
  needsOnly: needsOnlyRequested,
  isPractice,
  isChoice,
}: StudentRowProps) {
  // A practice test has nothing to filter.
  const needsOnly = needsOnlyRequested && !isPractice;
  const models = boxes.map(({ row, state, tone }) => ({
    id: row.id,
    text: initialsOf(row.name),
    label: row.name,
    state,
    tone,
    href:
      state === QuestionBoxState.RedoRequested ||
      (state === QuestionBoxState.StillWriting && !row.openable)
        ? null
        : gradingHref({
            basePath,
            mode: GradingMode.Question,
            studentId: row.id,
            questionId,
            needsOnly,
          }),
    current: row.id === currentStudentId,
    // A practice test never asks before opening a student still writing.
    askStudent:
      state === QuestionBoxState.StillWriting && !isPractice ? row : undefined,
  }));
  // A teacher-graded box counts under its score colour.
  const counts = countBoxStates(boxes.map((box) => box.tone ?? box.state));
  return (
    <QuestionRowUi
      boxes={
        needsOnly
          ? models.filter(
              (box) => box.current || box.state === QuestionBoxState.NeedsGrade,
            )
          : models
      }
      isPractice={isPractice}
      legend={studentLegendOf(counts, isPractice, isChoice)}
      needsOnly={needsOnly}
      toggleHref={gradingHref({
        basePath,
        mode: GradingMode.Question,
        studentId: currentStudentId ?? undefined,
        questionId,
        needsOnly: !needsOnly,
      })}
      nothingNeedsGrading={
        !models.some((box) => box.state === QuestionBoxState.NeedsGrade)
      }
      notStarted={notStarted}
      testTitle={testTitle}
    />
  );
}

/** A student's initials: the first letters of her first and last name. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}
