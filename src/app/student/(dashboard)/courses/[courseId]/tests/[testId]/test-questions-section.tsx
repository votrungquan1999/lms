import Link from "next/link";
import { DiffViewer } from "src/components/diff-viewer";
import { McAnswerChips } from "src/components/mc-answer-chips";
import { StudentQuestionCard } from "src/components/student-question-card.ui";
import { Separator } from "src/components/ui/separator";
import type { AnnotationEntry } from "src/lib/annotation-service";
import type { AnswerImage } from "src/lib/answer-image-urls";
import type { StudentAnswer } from "src/lib/answer-service";
import type { Grade } from "src/lib/grade-service";
import { isMcQuestion, type Question } from "src/lib/question-service";
import type { AnswerRevealMode } from "src/lib/test-service";
import type { TestStatus } from "src/lib/test-status-service";
import { isTextEquivalent } from "src/lib/text-normalization";
import { AnswerForm } from "./answer-form";
import { GradedQuestion } from "./graded-question";
import { questionAnchorId } from "./question-anchor";
import { SubmitTestButton } from "./submit-test-button";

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
  isSubmitted: boolean;
  hasActiveRedo: boolean;
  canAnswer: boolean;
  correctAnswersVisible: boolean;
  /** Whether this student may see their grades yet (the grade-reveal rule). */
  gradesVisible: boolean;
  /** Effective free-text reveal mode per question: override, or the test default. */
  answerRevealModeMap: Map<string, AnswerRevealMode>;
  /** Whole-test practice flag — drives the MC reveal-gate branch below. */
  isPractice: boolean;
  /** Per-question practice reveal gate: isPractice && this question answered. */
  revealMap: Map<string, boolean>;
  /** Per-question submission counts, for the practice "Attempt N" indicator. */
  attemptCountMap: Map<string, number>;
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
  isSubmitted,
  hasActiveRedo,
  canAnswer,
  correctAnswersVisible,
  gradesVisible,
  answerRevealModeMap,
  isPractice,
  revealMap,
  attemptCountMap,
}: TestQuestionsSectionProps) {
  return (
    <section className="w-full space-y-8">
      {questions.length > 0 ? (
        questions.map((question) => {
          const grade = gradeMap.get(question.id);
          const studentAnswer = answerMap.get(question.id);
          const isMC = isMcQuestion(question);
          // Falls back to "diff" only if the map is ever missing an entry —
          // page.tsx always populates one per question, so this is a safety
          // net, not a real default.
          const mode = answerRevealModeMap.get(question.id) ?? "diff";

          // MC reveal gate: in practice, per-question (overrides the per-test
          // flag per D5); outside practice, the existing per-test flag.
          // `revealMap` is always false when !isPractice, so the two arms
          // can't be collapsed into one shared boolean.
          const mcRevealOpen = isPractice
            ? (revealMap.get(question.id) ?? false)
            : correctAnswersVisible;

          // The answer-editing form never draws correctness, so it only gets
          // each option's id and text — the gate only governs answered views.
          const editOptions = isMcQuestion(question)
            ? question.options.map((o) => ({ id: o.id, text: o.text }))
            : [];

          // Option list safe to ship to the client: with the gate closed every
          // option is marked wrong, so the key never reaches the browser. Chip
          // colouring is gated separately by `colorPicks`.
          const safeOptions = isMcQuestion(question)
            ? mcRevealOpen
              ? question.options
              : question.options.map((o) => ({ ...o, isCorrect: false }))
            : [];

          // Practice-only MC reveal: `revealMap` already encodes
          // isPractice && answered, so no separate isPractice check needed
          // here (unlike mcRevealOpen above, which also serves non-practice).
          const hasMcReveal =
            isMC &&
            revealMap.get(question.id) === true &&
            studentAnswer?.type === "mc";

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
              scrollMarginClass="scroll-mt-56"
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
                    questionType="image_answer"
                    existingImageCount={
                      studentAnswer?.type === "image"
                        ? studentAnswer.mediaKeys.length
                        : 0
                    }
                  />
                ) : (
                  <AnswerForm
                    testId={testId}
                    courseId={courseId}
                    schoolId={schoolId}
                    questionId={question.id}
                    questionType="free_text"
                    existingAnswer={
                      studentAnswer?.type === "free_text"
                        ? studentAnswer.text
                        : ""
                    }
                  />
                ))}

              {/* ── Submitted answer display ── */}
              {isSubmitted && !hasActiveRedo && studentAnswer && (
                <div className="rounded-md border bg-muted/50 p-3">
                  <p className="text-xs font-medium text-muted-foreground mb-1">
                    Your Answer:
                  </p>
                  {studentAnswer.type === "mc" && isMC ? (
                    <McAnswerChips
                      selectedIds={studentAnswer.selectedIds}
                      options={safeOptions}
                      colorPicks={mcRevealOpen}
                      // Practice's own missed-correct chip is the
                      // dedicated "Practice Reveal" block below
                      // (hasMcReveal) — don't also show it here once the
                      // test is finalized, or the chip doubles up.
                      showMissedCorrect={!isPractice && mcRevealOpen}
                    />
                  ) : studentAnswer.type === "free_text" ? (
                    <p className="whitespace-pre-wrap text-sm">
                      {studentAnswer.text}
                    </p>
                  ) : null}
                </div>
              )}

              {/* ── Blank question, once grades are visible ──
                  Mirrors the teacher's "No answer — counts as 0": the
                  average already counts this as 0, so the student sees
                  why instead of a silently missing answer. Withheld
                  grades hide this 0 like every other score. */}
              {!canAnswer && !studentAnswer && gradesVisible && (
                <p className="text-sm text-muted-foreground">No answer — 0</p>
              )}

              {/* ── Practice-mode reveal (free_text and MC) ──
                    free_text: `question.referenceAnswer`/`.explanation` only
                    survive the page-level scrub when the reveal gate is
                    open, so presence here already implies isPractice +
                    answered. Graceful partial (R4): render whichever
                    field(s) are authored; render nothing if neither is (no
                    card at all — frozen decision, doesn't extend to MC since
                    MC's chip content always exists once answered).
                    MC: `hasMcReveal` gates a NEW surface (D5) — the existing
                    "Submitted answer display" chips above are gated on the
                    whole-test `isSubmitted` flag, which stays false
                    throughout the practice pre-finalize loop, so they can't
                    serve as this reveal. */}
              {(hasFreeTextReveal || hasMcReveal) && (
                <div className="rounded-md border bg-muted/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Practice Reveal
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Attempt {attemptCountMap.get(question.id) ?? 0}
                    </p>
                  </div>
                  {hasFreeTextReveal && (
                    <>
                      {question.type === "free_text" &&
                        question.referenceAnswer && (
                          <div>
                            <p className="mb-1 text-xs font-medium text-muted-foreground">
                              Model Answer
                            </p>
                            {mode === "diff" &&
                            studentAnswer?.type === "free_text" &&
                            !isTextEquivalent(
                              studentAnswer.text,
                              question.referenceAnswer,
                            ) ? (
                              <DiffViewer
                                studentAnswer={studentAnswer.text}
                                solution={question.referenceAnswer}
                                rightTitle="Model Answer"
                              />
                            ) : (
                              <p className="whitespace-pre-wrap text-sm">
                                {question.referenceAnswer}
                              </p>
                            )}
                          </div>
                        )}
                      {question.type === "free_text" &&
                        question.explanation && (
                          <div>
                            <p className="mb-1 text-xs font-medium text-muted-foreground">
                              Explanation
                            </p>
                            <p className="whitespace-pre-wrap text-sm">
                              {question.explanation}
                            </p>
                          </div>
                        )}
                    </>
                  )}
                  {hasMcReveal && studentAnswer?.type === "mc" && (
                    <div>
                      <p className="mb-1 text-xs font-medium text-muted-foreground">
                        Result
                      </p>
                      <McAnswerChips
                        selectedIds={studentAnswer.selectedIds}
                        options={safeOptions}
                        colorPicks={true}
                        showMissedCorrect={true}
                      />
                    </div>
                  )}
                </div>
              )}
            </StudentQuestionCard>
          );
        })
      ) : (
        <p className="text-center text-muted-foreground">
          No questions have been added to this test yet.
        </p>
      )}

      {canAnswer && questions.length > 0 && (
        <>
          <Separator />
          <SubmitTestButton
            testId={testId}
            courseId={courseId}
            schoolId={schoolId}
            totalQuestions={questions.length}
            answeredQuestions={answerMap.size}
          />
        </>
      )}

      {isSubmitted && !hasActiveRedo && !gradesVisible && (
        <div className="space-y-3">
          <div className="rounded-md border border-info/30 bg-info/10 p-3 text-sm text-foreground">
            Your test has been submitted and is waiting to be graded.
          </div>
          <Link
            href={`/student/courses/${courseId}`}
            className="inline-flex items-center text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Back to Course
          </Link>
        </div>
      )}
    </section>
  );
}
