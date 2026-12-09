import { Badge } from "src/components/ui/badge";
import {
  ANSWER_REVEAL_MODE_HEADING,
  ANSWER_REVEAL_MODE_INHERIT_LABEL,
  ANSWER_REVEAL_MODE_LABELS,
  MC_GRADING_STRATEGY_LABELS,
} from "src/lib/question-labels";
import {
  isBlank,
  needsAnswerKey,
  needsAnswerOptions,
  needsModelAnswer,
} from "src/lib/question-readiness";
import { isMcQuestion, type Question } from "src/lib/question-service";
import {
  AddMissingPartButton,
  DeleteQuestionButton,
  MissingPartTone,
  QuestionEditButton,
} from "./question-edit.state";

/** The answer key as one line of text, or null when the question has none to show. */
function answerKeyText(question: Question): string | null {
  if (isMcQuestion(question)) {
    const correct = question.options.filter((option) => option.isCorrect);
    return correct.length > 0
      ? correct.map((option) => option.text).join(", ")
      : null;
  }
  if (question.type === "free_text" && question.referenceAnswer !== undefined) {
    return isBlank(question.referenceAnswer) ? null : question.referenceAnswer;
  }
  return null;
}

/**
 * The thin teacher-only strip under a question card: answer key, how many
 * students answered, Edit and Delete, then the explanation or an amber prompt
 * to add one. A question missing its model answer, answer key or answer
 * options gets a red badge with a link that opens its editor. Photo questions
 * have no key and no explanation field.
 * @param question - The question, with picture references already resolved for display.
 * @param storedQuestion - The question as stored, which the Edit form works on.
 * @param courseId - The course the test belongs to.
 * @param answeredCount - Distinct students who have answered this question, handed in or not; the edit and delete warnings use it.
 * @param handedInCount - Distinct students who answered this question and handed in the test; the strip shows it.
 * @param isPractice - Whether the test is a practice test.
 */
export function TeacherStrip({
  question,
  storedQuestion,
  courseId,
  answeredCount,
  handedInCount,
  isPractice,
}: {
  question: Question;
  storedQuestion: Question;
  courseId: string;
  answeredCount: number;
  handedInCount: number;
  isPractice: boolean;
}) {
  const keyText = answerKeyText(question);
  const keyLabel = needsModelAnswer(question)
    ? { badge: "No model answer", link: "Add model answer" }
    : needsAnswerOptions(question)
      ? { badge: "Needs answer options", link: "Add answer options" }
      : needsAnswerKey(question)
        ? { badge: "No answer key", link: "Add answer key" }
        : null;

  return (
    <aside
      aria-label="Only you see this"
      className="space-y-2 border-t pt-3 text-sm"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Only you see this
          </span>
          {keyText !== null && (
            <span className="min-w-0 font-mono text-success wrap-anywhere">
              Answer key: {keyText}
              {question.type === "multi_select" && (
                <> · {MC_GRADING_STRATEGY_LABELS[question.mcGradingStrategy]}</>
              )}
            </span>
          )}
          {keyLabel !== null && (
            <span className="flex items-center gap-2">
              <Badge variant="destructive">{keyLabel.badge}</Badge>
              <AddMissingPartButton
                question={storedQuestion}
                courseId={courseId}
                answeredCount={answeredCount}
                isPractice={isPractice}
                label={keyLabel.link}
                tone={MissingPartTone.Destructive}
              />
            </span>
          )}
          {handedInCount > 0 && (
            <span className="text-muted-foreground">
              {handedInCount === 1
                ? "1 student answered"
                : `${handedInCount} students answered`}
            </span>
          )}
        </div>
        <span className="flex items-center gap-1">
          <QuestionEditButton
            question={storedQuestion}
            courseId={courseId}
            answeredCount={answeredCount}
            isPractice={isPractice}
          />
          <DeleteQuestionButton
            questionId={question.id}
            testId={question.testId}
            courseId={courseId}
            answeredCount={answeredCount}
          />
        </span>
      </div>
      {question.type === "free_text" && (
        <p>
          <span className="font-medium">{ANSWER_REVEAL_MODE_HEADING}:</span>{" "}
          {question.answerRevealMode === undefined
            ? ANSWER_REVEAL_MODE_INHERIT_LABEL
            : ANSWER_REVEAL_MODE_LABELS[question.answerRevealMode]}
        </p>
      )}
      {question.type !== "image_answer" &&
        (!isBlank(question.explanation) ? (
          <p className="wrap-anywhere">
            <span className="font-medium">Explanation:</span>{" "}
            {question.explanation}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge variant="warning">No explanation</Badge>
            <span className="text-muted-foreground">
              Students see why an answer is right only when there is one.
            </span>
            <AddMissingPartButton
              question={storedQuestion}
              courseId={courseId}
              answeredCount={answeredCount}
              isPractice={isPractice}
            />
          </div>
        ))}
    </aside>
  );
}
