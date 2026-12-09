import Link from "next/link";
import { pluralize } from "src/lib/pluralize";
import { questionAnchorId } from "src/lib/question-anchor";
import { questionTypeWord } from "src/lib/question-type-words";
import type {
  ByQuestionSummary,
  QuestionProgress,
} from "src/lib/test-submissions-read";
import { cn } from "src/lib/utils";
import { buildTestGradingHref, buildTestQuestionsHref } from "../../href";

enum BoxTone {
  Green = "green",
  Amber = "amber",
}

const BOX_TONE: Record<BoxTone, string> = {
  [BoxTone.Green]:
    "border-success/50 bg-success/10 text-success hover:bg-success/20",
  [BoxTone.Amber]:
    "border-warning/60 bg-warning/15 text-warning hover:bg-warning/25 dark:bg-warning/20",
};

/** What a box says aloud, by what the question still needs. */
function boxLabel(question: QuestionProgress): string {
  const number = `Q${question.order}`;
  const { waiting, graded } = question;
  if (question.state === "autoGraded") {
    return `${number}, ${questionTypeWord(question.type)}, auto-graded`;
  }
  if (question.state === "graded") {
    if (graded === 0) return `${number}, no answers yet`;
    return `${number}, ${graded} of ${graded} ${pluralize(graded, "answer")} graded`;
  }
  if (question.state === "mixed") {
    return `${number}, ${waiting} ${pluralize(waiting, "answer")} waiting, ${graded} graded`;
  }
  return `${number}, ${waiting} ${pluralize(waiting, "answer")} waiting`;
}

/**
 * The "By question" strip above the table: one box per question, whole-test
 * numbers that no table filter changes.
 * @param summary - Per-question progress over the students who handed in.
 */
export function ByQuestionStrip({
  summary,
  courseId,
  testId,
}: {
  summary: ByQuestionSummary;
  courseId: string;
  testId: string;
}) {
  const { questions, submittedCount, waitingTotal } = summary;
  const gradingHref = `${buildTestGradingHref(courseId, testId)}?mode=question`;
  const autoGraded = questions.filter((q) => q.state === "autoGraded").length;
  const allGraded = questions.filter((q) => q.state === "graded").length;
  const waiting = questions.length - autoGraded - allGraded;

  return (
    <section
      aria-labelledby="by-question-heading"
      className="space-y-3 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="by-question-heading" className="text-base font-semibold">
            By question
          </h2>
          <p className="text-sm text-muted-foreground">
            Across the {submittedCount} submitted{" "}
            {pluralize(submittedCount, "student")} · {waitingTotal}{" "}
            {pluralize(waitingTotal, "answer")} waiting
          </p>
        </div>
        <Link
          href={gradingHref}
          className="text-sm font-medium text-primary hover:underline"
        >
          Grade by question
        </Link>
      </div>
      <nav
        aria-label="Questions by grading progress"
        className="flex flex-wrap gap-1.5"
      >
        {questions.map((question) => {
          const needsGrading =
            question.state === "waiting" || question.state === "mixed";
          return (
            <Link
              key={question.questionId}
              href={
                question.state === "autoGraded"
                  ? `${buildTestQuestionsHref(courseId, testId)}#${questionAnchorId(question.order)}`
                  : `${gradingHref}&questionId=${question.questionId}`
              }
              aria-label={boxLabel(question)}
              className={cn(
                "grid size-7 place-items-center rounded-md border text-xs font-medium tabular-nums",
                BOX_TONE[needsGrading ? BoxTone.Amber : BoxTone.Green],
              )}
            >
              {question.order}
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {autoGraded > 0 && (
          <LegendItem
            tone={BoxTone.Green}
            label="Auto-graded"
            count={autoGraded}
          />
        )}
        {allGraded > 0 && (
          <LegendItem
            tone={BoxTone.Green}
            label="All answers graded"
            count={allGraded}
          />
        )}
        {waiting > 0 && (
          <LegendItem
            tone={BoxTone.Amber}
            label="Questions with answers waiting"
            count={waiting}
          />
        )}
      </div>
    </section>
  );
}

/** One legend item: a swatch, the state's name and how many questions are in it. */
function LegendItem({
  tone,
  label,
  count,
}: {
  tone: BoxTone;
  label: string;
  count: number;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className={cn("size-3 rounded-sm border", BOX_TONE[tone])}
      />
      <span>
        {label} {count}
      </span>
    </span>
  );
}
