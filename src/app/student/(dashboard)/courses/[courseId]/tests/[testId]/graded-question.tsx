import { Check, MessageSquare } from "lucide-react";
import { AnnotationOverlay } from "src/components/annotation-overlay";
import { DiffViewer } from "src/components/diff-viewer";
import { MarkdownContent } from "src/components/markdown-content";
import { McAnswerChips } from "src/components/mc-answer-chips";
import { QuestionMedia } from "src/components/question-media.ui";
import { Badge } from "src/components/ui/badge";
import type { AnnotationEntry } from "src/lib/annotation-service";
import type { AnswerImage } from "src/lib/answer-image-urls";
import type { StudentAnswer } from "src/lib/answer-service";
import type { Grade } from "src/lib/grade-service";
import {
  isMcQuestion,
  type McOption,
  type Question,
} from "src/lib/question-service";
import type { AnswerRevealMode } from "src/lib/test-service";
import { TestStatus } from "src/lib/test-status-service";
import { isTextEquivalent } from "src/lib/text-normalization";
import { ExplanationBox } from "./explanation-box";
import { GradedQuestionShell } from "./graded-question.ui";
import {
  getScoreTone,
  SCORE_BADGE_VARIANT,
  SCORE_BORDER_CLASS,
} from "./score-tone";

interface GradedQuestionProps {
  question: Question;
  studentAnswer: StudentAnswer | undefined;
  grade: Grade;
  isMC: boolean;
  /** Client-safe option list for MC questions (empty for free-text). */
  options: McOption[];
  /** Effective free-text reveal mode: question override, or the test default. */
  mode: AnswerRevealMode;
  correctAnswersVisible: boolean;
  testStatus: TestStatus;
  /** Minted photo URLs for image answers (empty/undefined otherwise). */
  answerImages?: AnswerImage[];
  /** Grader's annotations over the image answer, loaded separately from the grade. */
  annotations?: AnnotationEntry[];
}

/**
 * Renders one graded question as a card: score badge in the head, then the
 * student's answer, the teacher's feedback and the explanation. Full-marks
 * cards fold only the question text. The student-vs-solution diff (diff mode
 * only) is omitted when the answer matches the solution, when the mode is
 * "plain", or while correct answers are not yet released to students.
 * @param props - See {@link GradedQuestionProps}.
 */
export function GradedQuestion({
  question,
  studentAnswer,
  grade,
  isMC,
  options,
  mode,
  correctAnswersVisible,
  testStatus,
  answerImages,
  annotations,
}: GradedQuestionProps) {
  const tone = getScoreTone(grade.score);
  const studentText =
    studentAnswer?.type === "free_text" ? studentAnswer.text : "";

  // The three derivations below each gate on their own question-type
  // discriminant, never on `!isMC` — `!isMC` is also true for image_answer,
  // whose grade.solution (if a teacher wrote one) isn't diffable/showable
  // text at all (D36).

  // The diff already shows the student's answer on its left side, so when it
  // is displayed we skip the separate "Your answer" panel to avoid
  // duplication. `correctAnswersVisible` keeps the solution hidden until
  // correct answers are released.
  const showDiff =
    question.type === "free_text" &&
    mode === "diff" &&
    correctAnswersVisible &&
    !!grade.solution &&
    !!studentAnswer &&
    !isTextEquivalent(studentText, grade.solution);

  // Narrow on the discriminant once (TS needs it to access `.explanation`,
  // which only MC and free_text carry), then gate server-side — like
  // grade.feedback — so the string never enters the RSC payload while the
  // reveal is closed.
  const explanationText =
    isMcQuestion(question) || question.type === "free_text"
      ? question.explanation
      : undefined;
  const showExplanation = correctAnswersVisible && !!explanationText;

  // Plain mode's alternative to the diff: the correct answer written out as
  // text, gated on `correctAnswersVisible` from birth (no pre-existing leak
  // to preserve). Falls back to the question's own referenceAnswer when the
  // AI grader omitted `solution` (a 100% score) — plain mode only; diff mode
  // keeps D10's no-fallback rule.
  const correctAnswerText =
    question.type === "free_text"
      ? (grade.solution ?? question.referenceAnswer ?? undefined)
      : undefined;
  const showCorrectAnswer =
    mode === "plain" && correctAnswersVisible && !!correctAnswerText;

  return (
    <GradedQuestionShell
      questionLabel={`Question ${question.order}: ${question.title}`}
      toneClass={SCORE_BORDER_CLASS[tone]}
      promptDefaultOpen={grade.score !== 100}
      prompt={
        <>
          <MarkdownContent content={question.content} />
          <QuestionMedia media={question.media} />
        </>
      }
      headerBadge={
        <span className="flex items-center gap-2">
          {isMC && testStatus === TestStatus.Graded && (
            <span className="text-xs text-muted-foreground">Auto-graded</span>
          )}
          <Badge
            variant={SCORE_BADGE_VARIANT[tone]}
            className="text-sm font-semibold"
          >
            {`${grade.score} / 100`}
          </Badge>
        </span>
      }
    >
      {!showDiff && studentAnswer && (
        <div className="rounded-md border border-l-2 border-l-muted-foreground/30 bg-muted/40 p-3">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Your answer
          </p>
          {studentAnswer.type === "mc" && isMC ? (
            <div className="space-y-2">
              <McAnswerChips
                selectedIds={studentAnswer.selectedIds}
                options={options}
                colorPicks={correctAnswersVisible}
                showMissedCorrect={correctAnswersVisible}
              />
              {grade.score === 100 && (
                <p className="flex items-center gap-1 text-sm font-medium text-success">
                  <Check className="size-4" aria-hidden="true" />
                  Correct
                </p>
              )}
            </div>
          ) : studentAnswer.type === "free_text" ? (
            <p className="whitespace-pre-wrap text-sm">{studentText}</p>
          ) : studentAnswer.type === "image" ? (
            <div className="grid gap-3">
              {(answerImages ?? []).map((photo) => {
                const marks = annotations?.find(
                  (a) => a.mediaKey === photo.key,
                );
                return (
                  <AnnotationOverlay
                    key={photo.key}
                    src={photo.url}
                    alt="Your submitted work"
                    strokes={marks?.strokes ?? []}
                    texts={marks?.texts ?? []}
                  />
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {grade.feedback && (
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <MessageSquare className="size-3.5" aria-hidden="true" />
            Teacher feedback
          </p>
          <p className="whitespace-pre-wrap text-sm">{grade.feedback}</p>
        </div>
      )}

      {showExplanation && <ExplanationBox text={explanationText} />}

      {showDiff && grade.solution && (
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Diff Comparison
          </p>
          <DiffViewer studentAnswer={studentText} solution={grade.solution} />
        </div>
      )}

      {showCorrectAnswer && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            Correct Answer
          </p>
          <p className="whitespace-pre-wrap text-sm">{correctAnswerText}</p>
        </div>
      )}
    </GradedQuestionShell>
  );
}
