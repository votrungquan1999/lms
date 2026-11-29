import type { ReactNode } from "react";
import { AnswerCodeText } from "src/components/answer-code-text";
import { DiffViewer } from "src/components/diff-viewer";
import { answerMono } from "src/lib/fonts/answer-mono";
import type {
  FreeTextQuestion,
  McOption,
  MultiSelectQuestion,
  SingleSelectQuestion,
} from "src/lib/question-service";
import type { AnswerRevealMode } from "src/lib/test-service";
import { isTextEquivalent } from "src/lib/text-normalization";
import { ExplanationBox } from "./explanation-box";

interface ChoiceRevealInput {
  question: SingleSelectQuestion | MultiSelectQuestion;
  selectedIds: string[];
  attempt: number;
  /** Whether the card has an Edit answer button to try again with. */
  canRetry: boolean;
}

type OptionState =
  | "selected-correct"
  | "selected-wrong"
  | "missed-correct"
  | "unselected";

const OPTION_STYLE: Record<OptionState, string> = {
  "selected-correct":
    "border-green-600 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-100",
  "selected-wrong":
    "border-destructive bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-100",
  "missed-correct": "border-dashed border-green-600 text-green-800",
  unselected: "bg-muted/50",
};

const OPTION_TAG: Record<OptionState, string | null> = {
  "selected-correct": "Your answer · Correct",
  "selected-wrong": "Your answer",
  "missed-correct": "Correct answer",
  unselected: null,
};

function optionState(option: McOption, picked: boolean): OptionState {
  if (picked) return option.isCorrect ? "selected-correct" : "selected-wrong";
  return option.isCorrect ? "missed-correct" : "unselected";
}

/**
 * Marked view of a submitted choice answer for a practice question. Returns
 * finished host elements so no option's correctness reaches a client prop.
 * @param input - The question, the saved picks, the attempt number and whether
 * the student can still edit the answer.
 * @returns The answer region: verdict, marked options and the explanation.
 */
export function choiceReveal({
  question,
  selectedIds,
  attempt,
  canRetry,
}: ChoiceRevealInput): ReactNode {
  const picked = new Set(selectedIds);
  // Correct only when the picks equal the key; a pick of a deleted option never matches.
  const keyIds = question.options.filter((o) => o.isCorrect).map((o) => o.id);
  const isCorrect =
    picked.size === keyIds.length && keyIds.every((id) => picked.has(id));

  return (
    <section
      aria-label={`Answer for question ${question.order}`}
      className="space-y-3 rounded-md border bg-muted/40 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p
          className={`text-sm font-semibold ${isCorrect ? "text-green-700" : "text-red-700"}`}
        >
          {isCorrect ? "Correct" : "Not quite"}
        </p>
        <p className="text-xs text-muted-foreground">Attempt {attempt}</p>
      </div>
      {!isCorrect && canRetry && (
        <p className="text-sm text-muted-foreground">
          Press Edit answer to try again.
        </p>
      )}
      <ul className="grid gap-2 md:grid-cols-2">
        {question.options.map((option) => {
          const state = optionState(option, picked.has(option.id));
          const tag = OPTION_TAG[state];
          return (
            <li
              key={option.id}
              data-testid={`mc-option-${option.id}`}
              data-state={state}
              className={`flex min-h-[46px] flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-sm ${OPTION_STYLE[state]}`}
            >
              <span style={answerMono.style} className="min-w-0 wrap-anywhere">
                {option.text}
              </span>
              {tag && <span className="text-xs font-semibold">{tag}</span>}
            </li>
          );
        })}
      </ul>
      <ExplanationBox text={question.explanation} />
    </section>
  );
}

interface WrittenRevealInput {
  question: FreeTextQuestion;
  studentText: string;
  mode: AnswerRevealMode;
  attempt: number;
}

/**
 * Model answer and explanation for a submitted written practice answer.
 * @param input - The question, the saved text, the reveal style and the attempt number.
 * @returns The answer region, or null when the question authored neither a
 * model answer nor an explanation.
 */
export function writtenReveal({
  question,
  studentText,
  mode,
  attempt,
}: WrittenRevealInput): ReactNode {
  const { referenceAnswer, explanation } = question;
  if (!referenceAnswer && !explanation) return null;

  return (
    <section
      aria-label={`Answer for question ${question.order}`}
      className="space-y-3 rounded-md border bg-muted/40 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          {referenceAnswer && "Compare with the model answer"}
        </p>
        <p className="text-xs text-muted-foreground">Attempt {attempt}</p>
      </div>
      {referenceAnswer &&
        (mode === "diff" && !isTextEquivalent(studentText, referenceAnswer) ? (
          <DiffViewer
            studentAnswer={studentText}
            solution={referenceAnswer}
            rightTitle="Model answer"
          />
        ) : (
          <div className="rounded-md border border-green-600 bg-green-50 p-3 text-green-950 dark:bg-green-950/40 dark:text-green-100">
            <p className="mb-1 text-xs font-semibold">Model answer</p>
            <AnswerCodeText>{referenceAnswer}</AnswerCodeText>
          </div>
        ))}
      <ExplanationBox text={explanation} />
    </section>
  );
}
