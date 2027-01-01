import { AnswerCodeText } from "src/components/answer-code-text";
import { FormulaText } from "src/components/formula-text";
import { McAnswerChips } from "src/components/mc-answer-chips";
import { StudentQuestionCard } from "src/components/student-question-card.ui";
import type { AnnotationEntry } from "src/lib/annotation-service";
import type { AnswerImage } from "src/lib/answer-image-urls";
import type { StudentAnswer } from "src/lib/answer-service";
import { answerMono } from "src/lib/fonts/answer-mono";
import type { Grade } from "src/lib/grade-service";
import { isMcQuestion, type Question } from "src/lib/question-service";
import type { AnswerRevealMode } from "src/lib/test-service";
import type { TestStatus } from "src/lib/test-status-service";
import { cn } from "src/lib/utils";
import { AnswerForm } from "./answer-form";
import { BlankQuestionNote } from "./blank-question-note";
import { ExplanationBox } from "./explanation-box";
import { FlagButton } from "./flag-button";
import { GradedQuestion } from "./graded-question";
import { choiceReveal, writtenReveal } from "./practice-reveal";
import { questionAnchorId } from "./question-anchor";
import { SavedAnswerPhotos } from "./saved-answer-photos.state";
import {
  awaitsGradesIn,
  canAnswerIn,
  gradesReleasedIn,
  TestPageView,
} from "./test-page-view";

interface TestQuestionsSectionProps {
  testId: string;
  courseId: string;
  schoolId: string;
  questions: Question[];
  answerMap: Map<string, StudentAnswer>;
  gradeMap: Map<string, Grade>;
  answerImagesMap: Map<string, AnswerImage[]>;
  annotationsMap: Map<string, AnnotationEntry[]>;
  testStatus: TestStatus;
  /** The page state worked out once by the page; every gate below reads it. */
  view: TestPageView;
  correctAnswersVisible: boolean;
  /** Per-question choice-key gate; the page already scrubbed closed questions' isCorrect marks. */
  choiceKeyOpenMap: Map<string, boolean>;
  /** Effective free-text reveal mode per question: override, or the test default. */
  answerRevealModeMap: Map<string, AnswerRevealMode>;
  /** Whole-test practice flag; a practice choice answer shows the marked view, so its chips skip the missed option. */
  isPractice: boolean;
  /** Per-question practice reveal gate: isPractice && this question answered. */
  revealMap: Map<string, boolean>;
  /** Per-question submission counts, for the practice "Attempt N" indicator. */
  attemptCountMap: Map<string, number>;
  /** Extra classes for the section's root, e.g. a phone order. */
  className?: string;
}

/**
 * Renders the test's questions with answer inputs, submitted-answer displays,
 * grade displays, and the submit control. Pure composition off pre-fetched
 * data — all visibility gating is computed by the parent page.
 */
export function TestQuestionsSection({
  testId,
  courseId,
  schoolId,
  questions,
  answerMap,
  gradeMap,
  answerImagesMap,
  annotationsMap,
  testStatus,
  view,
  correctAnswersVisible,
  choiceKeyOpenMap,
  answerRevealModeMap,
  isPractice,
  revealMap,
  attemptCountMap,
  className,
}: TestQuestionsSectionProps) {
  const canAnswer = canAnswerIn(view);
  return (
    <section className={cn("w-full space-y-8", className)}>
      {awaitsGradesIn(view) && (
        <h2 className="text-xl font-semibold">Your answers</h2>
      )}
      {questions.length > 0 ? (
        questions.map((question) => {
          const grade = gradeMap.get(question.id);
          const studentAnswer = answerMap.get(question.id);
          const isMC = isMcQuestion(question);
          // Falls back to "diff" only if the map is ever missing an entry —
          // page.tsx always populates one per question, so this is a safety
          // net, not a real default.
          const mode = answerRevealModeMap.get(question.id) ?? "diff";

          // Whether this question's choice options carry the real key; a coloured
          // pick or the key never shows before the page opens it.
          const choiceKeyOpen = choiceKeyOpenMap.get(question.id) ?? false;

          // The answer-editing form never draws correctness, so it only gets
          // each option's id and text — the gate only governs answered views.
          const editOptions = isMcQuestion(question)
            ? question.options.map((o) => ({ id: o.id, text: o.text }))
            : [];

          // Already scrubbed by the page: with the gate closed every option is
          // marked wrong, so the key never reaches the browser.
          const safeOptions = isMcQuestion(question) ? question.options : [];

          // Practice-only MC reveal: `revealMap` already encodes
          // isPractice && answered, so no separate isPractice check needed
          // here (unlike choiceKeyOpen above, which also serves non-practice).
          const hasMcReveal =
            isMC &&
            revealMap.get(question.id) === true &&
            studentAnswer?.type === "mc";

          // Marked view of a practice choice answer; null when the gate is closed.
          const mcReveal =
            hasMcReveal &&
            studentAnswer?.type === "mc" &&
            isMcQuestion(question)
              ? choiceReveal({
                  question,
                  selectedIds: studentAnswer.selectedIds,
                  attempt: attemptCountMap.get(question.id) ?? 0,
                })
              : null;

          // Free_text reveal gate. Asserts `revealMap` directly (like
          // `hasMcReveal`) rather than trusting the page-level scrub — so a
          // future caller that skips the scrub can't leak the model answer.
          // The field-presence check stays for the R4 graceful partial: no
          // card at all when neither referenceAnswer nor explanation is authored.
          const hasFreeTextReveal =
            question.type === "free_text" &&
            revealMap.get(question.id) === true &&
            !!studentAnswer &&
            !!(question.referenceAnswer || question.explanation);

          const textReveal =
            hasFreeTextReveal &&
            question.type === "free_text" &&
            studentAnswer?.type === "free_text"
              ? writtenReveal({
                  question,
                  studentText: studentAnswer.text,
                  mode,
                  attempt: attemptCountMap.get(question.id) ?? 0,
                })
              : null;

          // Read-only graded view: collapsible card tinted by score band.
          // (During a redo, canAnswer is true so the answer form is shown
          // instead.)
          if (grade && !canAnswer) {
            return (
              <GradedQuestion
                key={question.id}
                question={question}
                studentAnswer={studentAnswer}
                grade={grade}
                isMC={isMC}
                options={safeOptions}
                // A practice test hides every score, even one graded before the switch.
                showScore={view !== TestPageView.PracticeReleased}
                mode={mode}
                correctAnswersVisible={correctAnswersVisible}
                testStatus={testStatus}
                answerImages={answerImagesMap.get(question.id)}
                annotations={annotationsMap.get(question.id)}
              />
            );
          }

          return (
            <StudentQuestionCard
              key={question.id}
              anchorId={questionAnchorId(question.order)}
              // Clears the student top bar and the pinned navigator.
              scrollMarginClass="scroll-mt-[var(--question-jump-offset,14rem)]"
              // Focusable so the submit check can move focus to the card it jumps to.
              tabIndex={-1}
              // Only the card's fields, so the answer key never reaches it.
              question={{
                order: question.order,
                title: question.title,
                content: question.content,
                media: question.media,
              }}
            >
              {/* ── Answer input (when not submitted, or redo active) ── */}
              {canAnswer &&
                (isMC ? (
                  <AnswerForm
                    testId={testId}
                    courseId={courseId}
                    schoolId={schoolId}
                    questionId={question.id}
                    flagSlot={<FlagButton questionId={question.id} />}
                    reveal={mcReveal ?? undefined}
                    questionType={question.type}
                    options={editOptions}
                    existingSelectedIds={
                      studentAnswer?.type === "mc"
                        ? studentAnswer.selectedIds
                        : []
                    }
                  />
                ) : question.type === "image_answer" ? (
                  <AnswerForm
                    testId={testId}
                    courseId={courseId}
                    schoolId={schoolId}
                    questionId={question.id}
                    flagSlot={<FlagButton questionId={question.id} />}
                    questionType="image_answer"
                    existingImageCount={
                      studentAnswer?.type === "image"
                        ? studentAnswer.mediaKeys.length
                        : 0
                    }
                    savedPhotos={
                      <SavedAnswerPhotos
                        photos={answerImagesMap.get(question.id) ?? []}
                      />
                    }
                  />
                ) : (
                  <AnswerForm
                    testId={testId}
                    courseId={courseId}
                    schoolId={schoolId}
                    questionId={question.id}
                    flagSlot={<FlagButton questionId={question.id} />}
                    reveal={textReveal ?? undefined}
                    questionType="free_text"
                    existingAnswer={
                      studentAnswer?.type === "free_text"
                        ? studentAnswer.text
                        : ""
                    }
                  />
                ))}

              {/* ── Submitted answer display ── */}
              {!canAnswer && mcReveal}
              {!canAnswer && studentAnswer && !mcReveal && (
                <div className="rounded-md border bg-muted/50 p-3">
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    Your Answer:
                  </p>
                  {studentAnswer.type === "mc" && isMC ? (
                    <McAnswerChips
                      selectedIds={studentAnswer.selectedIds}
                      options={safeOptions}
                      colorPicks={choiceKeyOpen}
                      // A practice answer is shown as the marked view
                      // above, so this box never shows its missed option.
                      showMissedCorrect={!isPractice && choiceKeyOpen}
                    />
                  ) : studentAnswer.type === "free_text" ? (
                    <AnswerCodeText>{studentAnswer.text}</AnswerCodeText>
                  ) : studentAnswer.type === "image" ? (
                    <SavedAnswerPhotos
                      photos={answerImagesMap.get(question.id) ?? []}
                    />
                  ) : null}
                </div>
              )}

              {/* ── Blank question on a handed-in test ──
                  Once grades are out it mirrors the teacher's "No answer —
                  counts as 0", since the average already counts it as 0.
                  Withheld grades hide this 0 like every other score. */}
              {!canAnswer && !studentAnswer && !isPractice && (
                <BlankQuestionNote
                  gradesReleased={gradesReleasedIn(view)}
                  explanation={
                    gradesReleasedIn(view) &&
                    correctAnswersVisible &&
                    (isMC || question.type === "free_text")
                      ? question.explanation
                      : undefined
                  }
                />
              )}

              {/* A skipped practice question has no score to explain. It shows its
                  options unmarked (no right/wrong key) and, once correct answers
                  are visible, the explanation; the model answer stays hidden. */}
              {!canAnswer && !studentAnswer && isPractice && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Not answered</p>
                  {editOptions.length > 0 && (
                    <ul className="grid gap-2 md:grid-cols-2">
                      {editOptions.map((option) => (
                        <li
                          key={option.id}
                          className="flex min-h-[46px] items-center rounded-[10px] border bg-muted/50 px-3 py-2 text-sm"
                        >
                          <span
                            style={answerMono.style}
                            className="min-w-0 wrap-anywhere"
                          >
                            <FormulaText>{option.text}</FormulaText>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <ExplanationBox
                    text={
                      correctAnswersVisible &&
                      (isMC || question.type === "free_text")
                        ? question.explanation
                        : undefined
                    }
                  />
                </div>
              )}

              {/* The practice reveal sits inside the answer form while the student
                  can answer; once the test is handed in there is no form. */}
              {!canAnswer && textReveal}
            </StudentQuestionCard>
          );
        })
      ) : (
        <p className="text-center text-muted-foreground">No questions yet</p>
      )}
    </section>
  );
}
