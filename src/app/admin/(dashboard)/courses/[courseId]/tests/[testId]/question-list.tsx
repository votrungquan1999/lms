import { StudentQuestionCard } from "src/components/student-question-card.ui";
import { Badge } from "src/components/ui/badge";
import { resolveQuestionLinks } from "src/lib/picture-links";
import { questionAnchorId } from "src/lib/question-anchor";
import { QUESTION_TYPE_LABELS } from "src/lib/question-labels";
import { isMcQuestion, type Question } from "src/lib/question-service";
import { ReadOnlyOptions } from "./read-only-options.ui";
import { TeacherStrip } from "./teacher-strip.ui";

/**
 * Server component: renders a list of questions for a test, each as the
 * student sees it with a teacher-only strip underneath.
 */
export function QuestionList({
  questions,
  courseId,
  answeredCounts = new Map(),
  handedInCounts = new Map(),
  isPractice = false,
}: {
  questions: Question[];
  courseId: string;
  /** Distinct answered-student count per question id (Step 23 / D49). Absent id means nobody has answered yet. */
  answeredCounts?: Map<string, number>;
  /** Same count, but only students who handed in; it never passes the test's hand-in total. */
  handedInCounts?: Map<string, number>;
  /** Practice tests are never graded at hand-in, so their edits offer no re-mark. */
  isPractice?: boolean;
}) {
  return (
    <div className="space-y-3">
      {questions.map((storedQuestion) => {
        // The preview shows resolved picture names; the Edit modal gets the stored text.
        const question = resolveQuestionLinks(storedQuestion);

        return (
          <StudentQuestionCard
            key={question.id}
            question={question}
            anchorId={questionAnchorId(question.order)}
            headerActions={
              <Badge variant="secondary">
                {QUESTION_TYPE_LABELS[question.type]}
              </Badge>
            }
          >
            {isMcQuestion(question) && (
              <ReadOnlyOptions
                options={question.options}
                multiple={question.type === "multi_select"}
              />
            )}
            <TeacherStrip
              question={question}
              storedQuestion={storedQuestion}
              courseId={courseId}
              answeredCount={answeredCounts.get(question.id) ?? 0}
              handedInCount={handedInCounts.get(question.id) ?? 0}
              isPractice={isPractice}
            />
          </StudentQuestionCard>
        );
      })}
    </div>
  );
}
