"use client";

import { useActionState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "src/components/ui/alert-dialog";
import { Button } from "src/components/ui/button";
import { catchFailedRequest } from "src/lib/failed-request";
import { releaseCorrectAnswersAction } from "../grading/actions";

const releaseCorrectAnswers = catchFailedRequest(
  releaseCorrectAnswersAction,
  "The correct answers may not be released yet.",
);

const TITLE = "Release the correct answers?";
const DESCRIPTION =
  "This cannot be undone. Release the correct answers to every student in this course?";

/** What the release action reports back; the button only reads these fields. */
interface ReleaseActionResult {
  success: boolean;
  signedOut?: boolean;
  message: string;
}

/**
 * Releases the correct answers to every student of the course after a
 * confirm. One button posts one action; once the release is stored the parent
 * stops rendering the button, so the stamped date can't be overwritten.
 */
export function ReleaseButton({
  testId,
  courseId,
}: {
  testId: string;
  courseId: string;
}) {
  // Owned outside the dialog: the dialog closes on confirm, and the pending
  // label and any error still have to show next to the trigger.
  const [state, formAction, isPending] = useActionState<
    ReleaseActionResult | null,
    FormData
  >((_prevState, formData) => releaseCorrectAnswers(null, formData), null);

  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm" disabled={isPending}>
            {isPending ? "Releasing…" : "Release correct answers…"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{TITLE}</AlertDialogTitle>
            <AlertDialogDescription>{DESCRIPTION}</AlertDialogDescription>
          </AlertDialogHeader>
          <form action={formAction}>
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="testId" value={testId} />
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction asChild>
                <Button type="submit" disabled={isPending}>
                  Release
                </Button>
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
      {state &&
        !state.success &&
        (state.signedOut ? (
          <SignedOutMessage
            inline
            className="text-sm font-medium"
            message={state.message}
            signInHref="/admin/login"
          />
        ) : (
          <p role="alert" className="text-sm font-medium text-destructive">
            {state.message}
          </p>
        ))}
    </>
  );
}
