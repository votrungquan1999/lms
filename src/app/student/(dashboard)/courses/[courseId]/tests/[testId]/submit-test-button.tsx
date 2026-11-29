"use client";

import { type ReactNode, useActionState, useEffect, useRef } from "react";
import { ExpectedSchoolField } from "src/components/expected-school-field";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "src/components/ui/alert-dialog";
import { Button } from "src/components/ui/button";
import { useNow } from "src/hooks/use-now";
import { type SubmitTestState, submitTestAction } from "./actions";
import { formatRemaining } from "./countdown.state";
import { questionAnchorId } from "./question-anchor";
import { NavigatorBox, NavigatorBoxes } from "./question-navigator.ui";
import { useFlags, useSubmitCheck, useUnsavedIds } from "./test-taking.state";

/** The bar's "Submit test" button, which opens the submit check. */
export function SubmitTestTrigger() {
  const { setOpen } = useSubmitCheck();
  return (
    <Button type="button" onClick={() => setOpen(true)}>
      Submit test
    </Button>
  );
}

interface SubmitCheckQuestion {
  id: string;
  order: number;
}

interface SubmitCheckProps {
  testId: string;
  courseId: string;
  schoolId: string;
  questions: SubmitCheckQuestion[];
  /** Ids of the questions with a saved answer. */
  answeredIds: string[];
  /** When the countdown ends, on a timed test. */
  deadlineMs: number | null;
  isPractice: boolean;
}

/**
 * The check the student sees before handing the test in: how many questions
 * are answered, and boxes that jump back to the unanswered and flagged ones.
 * It never blocks the hand-in. Mounted once per page; the bar's button opens it.
 * @param testId - The test to hand in.
 * @param courseId - The course the test belongs to.
 * @param schoolId - The active school when the page rendered.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions with a saved answer.
 * @param deadlineMs - The countdown's end as epoch milliseconds, on a timed test.
 * @param isPractice - Whether the test is a practice test (nothing is graded).
 */
export function SubmitCheck({
  testId,
  courseId,
  schoolId,
  questions,
  answeredIds,
  deadlineMs,
  isPractice,
}: SubmitCheckProps) {
  const { isOpen, setOpen } = useSubmitCheck();
  const { isFlagged } = useFlags();
  const unsavedIds = useUnsavedIds();
  // Set by a box; the jump runs once the dialog has handed focus back.
  const jumpTo = useRef<number | null>(null);
  const [state, formAction, isPending] = useActionState<
    SubmitTestState | null,
    FormData
  >(submitTestAction, null);

  // The dialog closes only on success, so a refusal stays visible inside it.
  useEffect(() => {
    if (state?.success) setOpen(false);
  }, [state, setOpen]);

  const answered = new Set(answeredIds);
  const unanswered = questions.filter((q) => !answered.has(q.id));
  const flagged = questions.filter((q) => isFlagged(q.id));
  const unsaved = questions.filter((q) => unsavedIds.includes(q.id));
  const allFlaggedAnswered = flagged.every((q) => answered.has(q.id));

  const box = (q: SubmitCheckQuestion) => {
    const isAnswered = answered.has(q.id);
    const isFlaggedQuestion = isFlagged(q.id);
    return (
      <NavigatorBox
        key={q.id}
        href={`#${questionAnchorId(q.order)}`}
        label={`Go to question ${q.order}, ${isAnswered ? "answered" : "not answered"}${isFlaggedQuestion ? ", flagged" : ""}${unsavedIds.includes(q.id) ? ", not saved" : ""}`}
        answered={isAnswered}
        current={false}
        flagged={isFlaggedQuestion}
        onClick={(event) => {
          event.preventDefault();
          jumpTo.current = q.order;
          setOpen(false);
        }}
      >
        {q.order}
      </NavigatorBox>
    );
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={setOpen}>
      <AlertDialogContent
        className="data-[size=default]:max-w-none data-[size=default]:sm:max-w-[560px]"
        onCloseAutoFocus={(event) => {
          const order = jumpTo.current;
          jumpTo.current = null;
          if (order === null) return;
          // Keep the dialog's own focus return from fighting the jump.
          event.preventDefault();
          const card = document.getElementById(questionAnchorId(order));
          card?.scrollIntoView({ block: "start" });
          card?.focus({ preventScroll: true });
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isPractice ? "Submit test?" : "Submit test for grading?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            You answered{" "}
            <strong className="font-semibold text-foreground">
              {answered.size} of {questions.length}
            </strong>{" "}
            {questions.length === 1 ? "question" : "questions"}. You can't
            change your answers after you submit.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {unanswered.length > 0 && (
          <CheckSection title={`Not answered · ${unanswered.length}`}>
            {!isPractice && (
              <p className="text-xs text-muted-foreground">
                An empty answer counts as 0.
              </p>
            )}
            <NavigatorBoxes>{unanswered.map(box)}</NavigatorBoxes>
          </CheckSection>
        )}

        {unsaved.length > 0 && (
          <CheckSection title={`Not saved · ${unsaved.length}`}>
            <p className="text-xs text-muted-foreground">
              Press Submit answer on these, or the change is not handed in.
            </p>
            <NavigatorBoxes>{unsaved.map(box)}</NavigatorBoxes>
          </CheckSection>
        )}

        {flagged.length > 0 && (
          <CheckSection title={`Flagged for review · ${flagged.length}`}>
            <p className="text-xs text-muted-foreground">
              {allFlaggedAnswered && flaggedNote(flagged.length)} Flags are only
              on this device and clear when you submit.
            </p>
            <NavigatorBoxes>{flagged.map(box)}</NavigatorBoxes>
          </CheckSection>
        )}

        <p className="text-xs text-muted-foreground">
          Click a number to go back to that question.
          {deadlineMs !== null && <TimeLeft deadlineMs={deadlineMs} />}
        </p>

        {state && !state.success && (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <form action={formAction}>
            <input type="hidden" name="testId" value={testId} />
            <input type="hidden" name="courseId" value={courseId} />
            <ExpectedSchoolField schoolId={schoolId} />
            <Button type="submit" disabled={isPending}>
              {isPending ? "Submitting..." : "Submit test"}
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * "It is answered." / "Both are answered." / "All are answered.", for a list
 * of flagged questions that are all answered.
 * @param count - How many questions are flagged.
 * @returns The sentence.
 */
function flaggedNote(count: number): string {
  if (count === 1) return "It is answered.";
  return count === 2 ? "Both are answered." : "All are answered.";
}

function CheckSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-1.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

/**
 * The time left on the countdown, read once per frame only while the check is
 * open. It reads the deadline; it does not run a second countdown or submit.
 * @param deadlineMs - The countdown's end as epoch milliseconds.
 */
function TimeLeft({ deadlineMs }: { deadlineMs: number }) {
  const now = useNow();
  const seconds = Math.max(0, Math.ceil((deadlineMs - now) / 1000));
  return <> {formatRemaining(seconds)} left on the timer.</>;
}
