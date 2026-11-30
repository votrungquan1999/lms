import { pluralize } from "src/lib/pluralize";
import type { QuestionType } from "src/lib/question-service";

/** Teacher-facing words for a question type, in the order they are listed. */
const QUESTION_TYPE_WORDS: [QuestionType, string][] = [
  ["single_select", "single choice"],
  ["multi_select", "multiple choice"],
  ["free_text", "written"],
  ["image_answer", "photo"],
];

/** Every question type, in the order the type words are listed. */
export const QUESTION_TYPES_IN_ORDER: QuestionType[] = QUESTION_TYPE_WORDS.map(
  ([type]) => type,
);

/**
 * The teacher-facing word for one question type, e.g. "single choice".
 * @param type - The question's type.
 */
export function questionTypeWord(type: QuestionType): string {
  const entry = QUESTION_TYPE_WORDS.find(([candidate]) => candidate === type);
  return entry ? entry[1] : type;
}

/**
 * Counts questions per type; every type is present, 0 when none.
 * @param types - The type of each live question.
 */
export function countQuestionTypes(
  types: QuestionType[],
): Record<QuestionType, number> {
  const counts: Record<QuestionType, number> = {
    single_select: 0,
    multi_select: 0,
    free_text: 0,
    image_answer: 0,
  };
  for (const type of types) counts[type] += 1;
  return counts;
}

/**
 * Lists only the types a test has, e.g. "16 single choice · 8 written";
 * empty when no question has a type.
 * @param typeCounts - Live questions per type.
 */
export function questionTypeBreakdown(
  typeCounts: Record<QuestionType, number>,
): string {
  const parts: string[] = [];
  for (const [type, words] of QUESTION_TYPE_WORDS) {
    if (typeCounts[type] > 0) parts.push(`${typeCounts[type]} ${words}`);
  }
  return parts.join(" · ");
}

/**
 * Summarises a test's questions, e.g. "30 questions · 16 single choice · 8 written".
 * Only the types the test has are listed.
 * @param questionCount - How many live questions the test has.
 * @param typeCounts - Live questions per type.
 */
export function questionTypeSummary(
  questionCount: number,
  typeCounts: Record<QuestionType, number>,
): string {
  return [
    `${questionCount} ${pluralize(questionCount, "question")}`,
    questionTypeBreakdown(typeCounts),
  ]
    .filter(Boolean)
    .join(" · ");
}
