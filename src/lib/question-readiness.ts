import type { PoolQuestion } from "src/lib/pool-question-service";
import type { Question } from "src/lib/question-service";

export enum QuestionReadiness {
  NeedsOptions = "needsOptions",
  NoAnswerKey = "noAnswerKey",
  NoExplanation = "noExplanation",
  Ready = "ready",
}

/** True when a teacher-written text is missing: absent, empty or only spaces. */
export function isBlank(text: string | undefined): boolean {
  return text === undefined || text.trim() === "";
}

/**
 * True when a choice question has fewer than two options. Zero options can
 * never carry an answer key, and one option is the same defect; a vacuous
 * "none marked correct" check would otherwise call it a missing key.
 * @param question - The question to judge.
 */
export function needsAnswerOptions(question: Question | PoolQuestion): boolean {
  return (
    (question.type === "single_select" || question.type === "multi_select") &&
    question.options.length < 2
  );
}

/**
 * True when a choice question has two or more options but none marked
 * correct, which the AI import allows rather than blocking the batch.
 * @param question - The question to judge.
 */
export function needsAnswerKey(question: Question | PoolQuestion): boolean {
  return (
    (question.type === "single_select" || question.type === "multi_select") &&
    question.options.length >= 2 &&
    question.options.every((option) => !option.isCorrect)
  );
}

/**
 * True when a written question has no model answer to mark against.
 * @param question - The question to judge.
 */
export function needsModelAnswer(question: Question | PoolQuestion): boolean {
  return question.type === "free_text" && isBlank(question.referenceAnswer);
}

/**
 * What a question still lacks before a teacher can call it ready. One state
 * per question, the most serious first: too few options, then no answer key,
 * then no explanation.
 * @param question - The question to judge.
 */
export function questionReadiness(
  question: Question | PoolQuestion,
): QuestionReadiness {
  if (needsAnswerOptions(question)) return QuestionReadiness.NeedsOptions;
  if (needsAnswerKey(question) || needsModelAnswer(question)) {
    return QuestionReadiness.NoAnswerKey;
  }
  // A photo question has no explanation field, so it is never flagged.
  if (question.type !== "image_answer" && isBlank(question.explanation)) {
    return QuestionReadiness.NoExplanation;
  }
  return QuestionReadiness.Ready;
}

export interface ReadinessSummary {
  /** Questions with no answer key, including choice questions with too few options. */
  noAnswerKey: number;
  noExplanation: number;
  ready: number;
}

/**
 * Counts questions for the outline legend. A choice question with too few
 * options cannot carry a key either, so it counts under "no answer key".
 * @param questions - The test's or pool's questions.
 */
export function summarizeReadiness(
  questions: (Question | PoolQuestion)[],
): ReadinessSummary {
  const summary: ReadinessSummary = {
    noAnswerKey: 0,
    noExplanation: 0,
    ready: 0,
  };
  for (const question of questions) {
    switch (questionReadiness(question)) {
      case QuestionReadiness.NeedsOptions:
      case QuestionReadiness.NoAnswerKey:
        summary.noAnswerKey += 1;
        break;
      case QuestionReadiness.NoExplanation:
        summary.noExplanation += 1;
        break;
      case QuestionReadiness.Ready:
        summary.ready += 1;
        break;
    }
  }
  return summary;
}
