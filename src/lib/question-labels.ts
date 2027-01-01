import type { McGradingStrategy, QuestionType } from "src/lib/question-service";
import type { AnswerRevealMode } from "src/lib/test-service";

/**
 * One name per question type, used everywhere a type is shown or chosen
 * (add forms, edit panels, the question list, pool previews) so a type
 * never reads differently on two screens.
 */
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  free_text: "Written answer",
  single_select: "Single choice",
  multi_select: "Multiple choice",
  image_answer: "Photo answer",
};

/** Shown under every box a question's text is typed in: how to format it. */
export const QUESTION_TEXT_HINT =
  "For bold text, type **bold**. For a list, start each line with a dash and a space.";

/**
 * One heading and one wording per answer-display option, used by the test
 * settings panel and every per-question override (add forms, edit panels).
 */
export const ANSWER_REVEAL_MODE_HEADING = "How students see their answer";

/** The explicit "leave this to the test" choice — one wording everywhere it's offered. */
export const ANSWER_REVEAL_MODE_INHERIT_LABEL = "Use test setting";

export const ANSWER_REVEAL_MODE_LABELS: Record<AnswerRevealMode, string> = {
  diff: "Side-by-side comparison",
  plain: "Correct answer written out plainly",
};

/**
 * One wording per multi-select grading strategy, shown after the answer key
 * in the question list's teacher strip and by the Add forms/edit panels' own radio.
 */
export const MC_GRADING_STRATEGY_LABELS: Record<McGradingStrategy, string> = {
  all_or_nothing: "All or nothing",
  partial: "Partial credit",
};

/** The sentence under each grading rule where a teacher chooses between them. */
export const MC_GRADING_STRATEGY_HINTS: Record<McGradingStrategy, string> = {
  all_or_nothing:
    "full marks only when the picks match the correct options exactly",
  partial: "part of the marks for a partly right answer",
};
