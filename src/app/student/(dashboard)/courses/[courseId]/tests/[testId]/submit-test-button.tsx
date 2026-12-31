"use client";

import { type ReactNode, useActionState, useEffect, useRef } from "react";
import { ExpectedSchoolField } from "src/components/expected-school-field";
import { SignedOutMessage } from "src/components/signed-out-message";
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
import { ScreenSize, useScreenSize } from "src/hooks/use-screen-size";
import { catchFailedRequest } from "src/lib/failed-request";
import { cn } from "src/lib/utils";
import { type SubmitTestState, submitTestAction } from "./actions";
import { formatRemaining } from "./countdown.state";
import { questionAnchorId } from "./question-anchor";
import { NavigatorBox, NavigatorBoxes } from "./question-navigator.ui";
import { useFlags, useSubmitCheck, useUnsavedIds } from "./test-taking.state";

const submitTest = catchFailedRequest(
  submitTestAction,
  "Your test may not be submitted yet.",
);

/**
 * A "Submit test" button on the page, which opens the submit check.
 * @param className - Extra classes for the button's size.
 */
export function SubmitTestTrigger({ className }: { className?: string }) {
  const { setOpen } = useSubmitCheck();
  return (
    <Button type="button" className={className} onClick={() => setOpen(true)}>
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
 * It never blocks the hand-in. Mounted once per page; every "Submit test"
 * button on the page opens it.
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
  // The words differ, so one tree is picked by width instead of hiding one.
  const isPhone = useScreenSize() === ScreenSize.Phone;
  const unsavedIds = useUnsavedIds();
  // Set by a box; the jump runs once the dialog has handed focus back.
  const jumpTo = useRef<number | null>(null);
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
        size={isPhone ? "sheet" : "bar"}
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
        className={cn(
          "data-[size=default]:max-w-none",
          isPhone
            ? "data-[size=default]:sm:max-w-none top-auto bottom-0 left-0 translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none pb-[max(1rem,env(safe-area-inset-bottom))]"
            : "data-[size=default]:sm:max-w-[560px]",
        )}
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
            {isPhone ? (
              <>
                You've answered{" "}
                <strong className="font-semibold text-foreground">
                  {answered.size}
                </strong>{" "}
                out of{" "}
                <strong className="font-semibold text-foreground">
                  {questions.length}
                </strong>{" "}
                {questions.length === 1 ? "question" : "questions"}.
              </>
            ) : (
              <>
                {unanswered.length === 0 && (
                  <>
                    You answered{" "}
                    <strong className="font-semibold text-foreground">
                      {answered.size} of {questions.length}
                    </strong>{" "}
                    {questions.length === 1 ? "question" : "questions"}.{" "}
                  </>
                )}
                You can't change your answers after you submit.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {isPhone && unanswered.length > 0 && (
          <p className="text-sm font-medium text-amber-700">
            {unanswered.length}{" "}
            {unanswered.length === 1 ? "question" : "questions"} unanswered.
          </p>
        )}

        {unanswered.length > 0 && (
          <CheckSection title={`Not answered · ${unanswered.length}`}>
            <NavigatorBoxes>{unanswered.map(box)}</NavigatorBoxes>
          </CheckSection>
        )}

        {unsaved.length > 0 && (
          <CheckSection title={`Not saved · ${unsaved.length}`}>
            <p className="text-xs text-muted-foreground">
              Save these first, or your changes won't be handed in.
            </p>
            <NavigatorBoxes>{unsaved.map(box)}</NavigatorBoxes>
          </CheckSection>
        )}

        {flagged.length > 0 && (
          <CheckSection title={`Flagged for review · ${flagged.length}`}>
            <p className="text-xs text-muted-foreground">
              {allFlaggedAnswered && flaggedNote(flagged.length)}{" "}
              {isPhone && "Flags don't stop you submitting. "}Flags stay on this
              device and clear when you submit the test.
            </p>
            <NavigatorBoxes>{flagged.map(box)}</NavigatorBoxes>
          </CheckSection>
        )}

        {isPhone ? (
          <p className="text-xs text-muted-foreground">
            You won't be able to edit your answers after submission.
          </p>
        ) : (
          deadlineMs !== null && (
            <p className="text-xs text-muted-foreground">
              <TimeLeft deadlineMs={deadlineMs} />
            </p>
          )
        )}

        <SubmitCheckHandIn
          testId={testId}
          courseId={courseId}
          schoolId={schoolId}
          isPhone={isPhone}
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * The hand-in form and its refusal message. It lives inside the dialog
 * content, so a refusal is gone once the check is closed and reopened.
 * @param testId - The test being handed in.
 * @param courseId - The course the test belongs to.
 * @param schoolId - The school the page was opened in.
 * @param isPhone - Whether to draw the phone's stacked buttons.
 */
function SubmitCheckHandIn({
  testId,
  courseId,
  schoolId,
  isPhone,
}: {
  testId: string;
  courseId: string;
  schoolId: string;
  isPhone: boolean;
}) {
  const { setOpen } = useSubmitCheck();
  const [state, formAction, isPending] = useActionState<
    SubmitTestState | null,
    FormData
  >(submitTest, null);

  // The dialog closes only on success, so a refusal stays visible inside it.
  useEffect(() => {
    if (state?.success) setOpen(false);
  }, [state, setOpen]);

  return (
    <>
      {state &&
        !state.success &&
        (state.signedOut ? (
          <SignedOutMessage
            inline
            message={state.message}
            signInHref="/student/login"
          />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        ))}

      {isPhone ? (
        <div className="grid gap-2">
          <form action={formAction}>
            <SubmitFields
              testId={testId}
              courseId={courseId}
              schoolId={schoolId}
            />
            <Button
              type="submit"
              disabled={isPending}
              className="h-[52px] w-full"
            >
              {isPending ? "Submitting..." : "Submit test"}
            </Button>
          </form>
          <AlertDialogCancel className="h-12 w-full">
            Keep working
          </AlertDialogCancel>
        </div>
      ) : (
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <form action={formAction}>
            <SubmitFields
              testId={testId}
              courseId={courseId}
              schoolId={schoolId}
            />
            <Button type="submit" disabled={isPending}>
              {isPending ? "Submitting..." : "Submit test"}
            </Button>
          </form>
        </AlertDialogFooter>
      )}
    </>
  );
}

/**
 * The hidden fields every hand-in sends: the test, the course and the school
 * the page was opened in.
 * @param testId - The test being handed in.
 * @param courseId - The course the test belongs to.
 * @param schoolId - The school the page was opened in.
 */
function SubmitFields({
  testId,
  courseId,
  schoolId,
}: {
  testId: string;
  courseId: string;
  schoolId: string;
}) {
  return (
    <>
      <input type="hidden" name="testId" value={testId} />
      <input type="hidden" name="courseId" value={courseId} />
      <ExpectedSchoolField schoolId={schoolId} />
    </>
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
