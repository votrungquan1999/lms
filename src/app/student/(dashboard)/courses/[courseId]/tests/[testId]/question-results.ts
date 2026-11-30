import { QUESTION_TYPES_IN_ORDER } from "src/lib/question-type-words";
import { getScoreTone, ScoreTone } from "./score-tone";

/** How one question went on a graded result. */
export type QuestionResultKind =
  | "full"
  | "partial"
  | "wrong"
  | "not-graded-yet";

/** One question's result, worked out on the server. */
export interface QuestionResult {
  id: string;
  order: number;
  type: string;
  /** Null when the question has an answer but no grade yet. */
  score: number | null;
  result: QuestionResultKind;
}

const RESULT_BY_TONE: Record<ScoreTone, QuestionResultKind> = {
  [ScoreTone.Success]: "full",
  [ScoreTone.Warning]: "partial",
  [ScoreTone.Destructive]: "wrong",
};

/**
 * Works out how each live question went: its grade wins, a blank question
 * counts as 0, and an answer with no grade is not graded yet.
 * @param questions - The test's live questions.
 * @param answeredIds - Ids of the questions with a saved answer.
 * @param scoreById - The released score of each graded question, by question id.
 * @returns One result per question, in the order given.
 */
export function buildQuestionResults(
  questions: { id: string; order: number; type: string }[],
  answeredIds: Set<string>,
  scoreById: Map<string, number>,
): QuestionResult[] {
  return questions.map(({ id, order, type }) => {
    const score = scoreById.get(id);
    if (score !== undefined) {
      return {
        id,
        order,
        type,
        score,
        result: RESULT_BY_TONE[getScoreTone(score)],
      };
    }
    if (!answeredIds.has(id)) {
      return { id, order, type, score: 0, result: "wrong" };
    }
    return { id, order, type, score: null, result: "not-graded-yet" };
  });
}

/** How many questions of one type reached each graded result. */
export interface TypeSummary {
  type: string;
  /** Questions of this type that have a grade or were left blank. */
  graded: number;
  full: number;
  partial: number;
}

/** The result row counts and the per-type counts of a graded result. */
export interface ResultSummary {
  full: number;
  partial: number;
  wrong: number;
  /** Only the types the test has, in the start page's order. */
  byType: TypeSummary[];
}

/**
 * Counts results for the score card from the same list the bar's boxes use.
 * A question not graded yet counts in no result and in no type's total.
 * @param results - Each question's type and result.
 */
export function summarizeResults(
  results: Pick<QuestionResult, "type" | "result">[],
): ResultSummary {
  const summary: ResultSummary = { full: 0, partial: 0, wrong: 0, byType: [] };
  const byType = new Map<string, TypeSummary>();
  for (const { type, result } of results) {
    if (result === "not-graded-yet") continue;
    const typeSummary = byType.get(type) ?? {
      type,
      graded: 0,
      full: 0,
      partial: 0,
    };
    typeSummary.graded += 1;
    if (result === "full") {
      summary.full += 1;
      typeSummary.full += 1;
    } else if (result === "partial") {
      summary.partial += 1;
      typeSummary.partial += 1;
    } else {
      summary.wrong += 1;
    }
    byType.set(type, typeSummary);
  }
  const known: string[] = QUESTION_TYPES_IN_ORDER;
  const unknown = [...byType.keys()].filter((type) => !known.includes(type));
  summary.byType = [...known, ...unknown]
    .map((type) => byType.get(type))
    .filter((entry): entry is TypeSummary => entry !== undefined);
  return summary;
}
