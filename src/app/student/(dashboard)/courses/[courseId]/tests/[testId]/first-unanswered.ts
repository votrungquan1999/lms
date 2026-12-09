/**
 * The question a returning student should land on: the first one without a
 * saved answer. Nothing to resume on a first visit (no saved answer) or when
 * every question is answered.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 * @returns The question's number, or null when the page should stay at the top.
 */
export function firstUnansweredOrder(
  questions: { id: string; order: number }[],
  answeredIds: string[],
): number | null {
  const answered = new Set(answeredIds);
  if (!questions.some((q) => answered.has(q.id))) return null;
  return questions.find((q) => !answered.has(q.id))?.order ?? null;
}
