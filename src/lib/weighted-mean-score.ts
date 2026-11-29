/** A question's id and its weight in the test's score. */
export interface WeightedQuestion {
  id: string;
  weight?: number | null;
}

/**
 * The test score: each live question's grade weighted by its weight, as a
 * whole number out of 100. A question with no grade counts as 0.
 * @param questions - The test's live questions.
 * @param scoreByQuestion - The score of each graded question, by question id.
 */
export function weightedMeanScore(
  questions: WeightedQuestion[],
  scoreByQuestion: Map<string, number>,
): number {
  let totalWeight = 0;
  let totalWeightedScore = 0;
  for (const q of questions) {
    const weight = q.weight ?? 1;
    totalWeight += weight;
    totalWeightedScore += (scoreByQuestion.get(q.id) ?? 0) * weight;
  }
  if (totalWeight === 0) return 0;
  return Math.round(totalWeightedScore / totalWeight);
}
