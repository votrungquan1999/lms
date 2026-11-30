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
