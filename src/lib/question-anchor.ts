/**
 * Page anchor of a question's card, shared by the card and every link that
 * jumps to it (the student navigator and the teacher's readiness row).
 * @param order - The question's number on the test.
 * @returns The element id, e.g. "question-3".
 */
export function questionAnchorId(order: number): string {
  return `question-${order}`;
}
