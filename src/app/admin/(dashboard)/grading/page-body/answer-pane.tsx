import { AnnotationTool } from "src/app/admin/(dashboard)/grading/page-body/annotation-tool";
import {
  FreeTextAnswerBlock,
  ModelAnswerFold,
  PhotoAnswerBlock,
} from "src/app/admin/(dashboard)/grading/page-body/answer-pane.ui";
import { CompareWithAiFix } from "src/app/admin/(dashboard)/grading/page-body/compare-with-ai-fix";
import { AnnotationOverlay } from "src/components/annotation-overlay";
import { McAnswerChips } from "src/components/mc-answer-chips";
import { StudentQuestionCard } from "src/components/student-question-card.ui";
import type { AnnotationEntry } from "src/lib/annotation-service";
import type { AnswerImage } from "src/lib/answer-image-urls";
import type { StudentAnswer } from "src/lib/answer-service";
import { isMcQuestion, type Question } from "src/lib/question-service";

interface AnswerPaneProps {
  studentName: string;
  /** The question with its media URLs already minted. */
  question: Question;
  /** The student's latest answer, or undefined when there is none. */
  answer: StudentAnswer | undefined;
  /** The answer photos with minted URLs; empty unless the answer is a photo answer. */
  photos: AnswerImage[];
  annotations: AnnotationEntry[];
  /** Students can already see the correct answers. */
  correctAnswersVisible: boolean;
  /** The latest AI suggestion's fixed answer; absent when there is none. */
  aiFix?: string;
  /** The saved grade, shown under the answer once grading is done. */
  gradeLine?: string;
  /** A practice test is not graded, so photos carry no marks or mark tools and there is no AI fix to compare. */
  isPractice: boolean;
  /** The student has handed the test in; before that a missing answer may just not be reached yet. */
  handedIn: boolean;
  /** The marking tool is on screen; false shows the saved marks read-only. */
  marksEditable: boolean;
}

/**
 * The left pane: one question as the student saw it, her answer, and for a
 * written question a folded model answer. A blank answer shows nothing here on a graded
 * test, where the grade panel says so, and "Left blank" on a handed-in practice test.
 */
export function AnswerPane({
  studentName,
  question,
  answer,
  photos,
  annotations,
  correctAnswersVisible,
  aiFix,
  gradeLine,
  isPractice,
  handedIn,
  marksEditable,
}: AnswerPaneProps) {
  const modelAnswer =
    question.type === "free_text" ? question.referenceAnswer?.trim() : "";

  function renderAnswer() {
    if (isMcQuestion(question)) {
      return (
        <McAnswerChips
          selectedIds={answer?.type === "mc" ? answer.selectedIds : []}
          options={question.options}
          colorPicks={true}
          showMissedCorrect={false}
        />
      );
    }

    if (answer?.type === "image" && photos.length > 0 && isPractice) {
      return (
        <PhotoAnswerBlock>
          {photos.map((photo) => (
            <AnnotationOverlay
              key={photo.key}
              src={photo.url}
              alt="Student submitted work"
              strokes={[]}
            />
          ))}
        </PhotoAnswerBlock>
      );
    }

    if (answer?.type === "image" && photos.length > 0 && marksEditable) {
      return (
        <PhotoAnswerBlock>
          <AnnotationTool photos={photos} />
        </PhotoAnswerBlock>
      );
    }

    if (answer?.type === "image" && photos.length > 0) {
      return (
        <PhotoAnswerBlock>
          {photos.map((photo) => {
            const entry = annotations.find((e) => e.mediaKey === photo.key);
            return (
              <AnnotationOverlay
                key={photo.key}
                src={photo.url}
                alt="Student submitted work"
                strokes={entry?.strokes ?? []}
                texts={entry?.texts ?? []}
              />
            );
          })}
        </PhotoAnswerBlock>
      );
    }

    if (answer?.type === "free_text" && answer.text) {
      return (
        <FreeTextAnswerBlock text={answer.text}>
          {aiFix && !isPractice && (
            <CompareWithAiFix
              studentName={studentName}
              studentAnswer={answer.text}
              aiFix={aiFix}
            />
          )}
        </FreeTextAnswerBlock>
      );
    }

    // A practice test has no grade panel, so the pane says the answer is missing once handed in.
    return isPractice && handedIn ? (
      <p className="text-sm text-muted-foreground">Left blank</p>
    ) : null;
  }

  return (
    <StudentQuestionCard question={question}>
      {renderAnswer()}
      {gradeLine && (
        <p className="text-sm font-medium" data-testid="your-grade">
          {gradeLine}
        </p>
      )}
      {modelAnswer && (
        <ModelAnswerFold
          text={modelAnswer}
          correctAnswersVisible={correctAnswersVisible}
        />
      )}
    </StudentQuestionCard>
  );
}
