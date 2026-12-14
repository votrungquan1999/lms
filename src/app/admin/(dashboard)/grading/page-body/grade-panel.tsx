import type { SaveAndNextNavigation } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/grading-forms";
import { CompactGradeForm } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/grading-forms";
import { AiGradingRequestProvider } from "src/app/admin/(dashboard)/grading/page-body/ai-grading-request.state";
import { GradePanelShell } from "src/app/admin/(dashboard)/grading/page-body/grade-panel.ui";
import { StillWritingGate } from "src/app/admin/(dashboard)/grading/page-body/still-writing-confirm";
import { UnmarkedChoiceAnswer } from "src/app/admin/(dashboard)/grading/page-body/unmarked-choice-answer.ui";
import { UnsavedGradeProvider } from "src/app/admin/(dashboard)/grading/page-body/unsaved-grade.state";
import { BlankAnswerNote } from "src/components/blank-answer-note.ui";
import { McReadOnlyScore } from "src/components/mc-read-only-score.ui";
import type { StudentAnswer } from "src/lib/answer-service";
import type { Grade } from "src/lib/grade-service";
import {
  answerNeedsGrade,
  isGradableAnswer,
  isUnmarkedChoiceAnswer,
} from "src/lib/next-answer-to-grade";
import { isMcQuestion, type Question } from "src/lib/question-service";
import { hasSubmitted, TestStatus } from "src/lib/test-status-service";
import { weightedMeanScore } from "src/lib/weighted-mean-score";

/**
 * The student's test score out of 100, or undefined until every answer is graded.
 * @param status - The student's status on the test.
 * @param questions - The test's questions.
 * @param grades - The student's grades by question id.
 */
export function totalWhenGraded(
  status: TestStatus,
  questions: Question[],
  grades: Map<string, Grade> | undefined,
): number | undefined {
  if (status !== TestStatus.Graded) return undefined;
  const scores = new Map(
    [...(grades ?? [])].map(([questionId, g]) => [questionId, g.score]),
  );
  return weightedMeanScore(questions, scores);
}

interface GradePanelProps {
  testId: string;
  testTitle: string;
  courseId: string;
  student: { id: string; name: string; username: string };
  question: Question;
  /** The student's latest answer, or undefined when there is none. */
  answer: StudentAnswer | undefined;
  /** When the answer was saved; omitted when not known. */
  answerSavedAt?: Date;
  /** The saved grade, or undefined when there is none. */
  grade: Grade | undefined;
  status: TestStatus;
  /** The student's test score out of 100, shown in the header once every answer is graded. */
  total?: number;
  saveAndNext: SaveAndNextNavigation;
  /** What the AI grading job is doing, shown under the panel's title. */
  aiJobNotes?: React.ReactNode;
  /** When the student's pending AI grading job started; null when none is pending. The panel is covered while it runs. */
  aiGradingStartedAt: Date | null;
  /** The More menu, shown beside the panel's title. */
  moreMenu?: React.ReactNode;
  /** The AI suggestion card; sits between Score and Feedback for a written or photo answer. */
  children?: React.ReactNode;
  /** The student's overall-feedback row; last in the panel. */
  overallFeedback?: React.ReactNode;
}

/**
 * The grade panel for one answer: a score form for a written or photo answer,
 * and the read-only line for a choice or blank answer.
 */
export function GradePanel({
  testId,
  testTitle,
  courseId,
  student,
  question,
  answer,
  answerSavedAt,
  grade,
  status,
  total,
  saveAndNext,
  aiJobNotes,
  aiGradingStartedAt,
  moreMenu,
  children,
  overallFeedback,
}: GradePanelProps) {
  const isSubmitted = hasSubmitted(status);
  const score = grade?.score ?? null;
  const gradable = isGradableAnswer(question, answer);

  // The panel is not shown while a redo is open, so the redo clause never applies here.
  const answerChanged =
    grade !== undefined &&
    answerNeedsGrade({
      question,
      answer,
      answeredAt: answerSavedAt ?? null,
      grade,
      redoOpen: false,
    });

  function renderBody() {
    if (isMcQuestion(question)) {
      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {isSubmitted && isUnmarkedChoiceAnswer(question, answer, grade) ? (
            <UnmarkedChoiceAnswer testId={testId} courseId={courseId} />
          ) : (
            <McReadOnlyScore
              selectedIds={answer?.type === "mc" ? answer.selectedIds : []}
              score={score}
              isSubmitted={isSubmitted}
            />
          )}
          {overallFeedback}
        </div>
      );
    }
    if (!gradable) {
      return (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          <BlankAnswerNote isSubmitted={isSubmitted} score={score} />
          {overallFeedback}
        </div>
      );
    }
    const savedAt = grade?.updatedAt ?? grade?.gradedAt;
    return (
      <>
        {/* Keyed by answer so a draft never follows the teacher to another student or question. */}
        <CompactGradeForm
          key={`${student.id}:${question.id}`}
          formKey={savedAt?.toISOString()}
          testId={testId}
          courseId={courseId}
          questionId={question.id}
          studentId={student.id}
          gradedAnswerAt={answerSavedAt}
          // A changed answer starts with an empty Score box; the old score shows in the panel's note.
          existingScore={answerChanged ? null : score}
          existingFeedback={grade?.feedback ?? null}
          existingSolution={grade?.solution ?? null}
          saveAndNext={saveAndNext}
          showQuickScores
          afterFields={overallFeedback}
        >
          {children}
        </CompactGradeForm>
      </>
    );
  }

  return (
    <UnsavedGradeProvider>
      <AiGradingRequestProvider>
        <GradePanelShell
          questionOrder={question.order}
          studentName={student.name}
          studentUsername={student.username}
          total={total}
          aiJobNotes={aiJobNotes}
          aiGradingStartedAt={aiGradingStartedAt}
          changedAnswerOldScore={answerChanged ? grade?.score : undefined}
          headerAction={moreMenu}
        >
          <StillWritingGate
            studentId={student.id}
            studentName={student.name}
            testTitle={testTitle}
            stillWriting={status === TestStatus.InProgress}
          >
            {renderBody()}
          </StillWritingGate>
        </GradePanelShell>
      </AiGradingRequestProvider>
    </UnsavedGradeProvider>
  );
}
