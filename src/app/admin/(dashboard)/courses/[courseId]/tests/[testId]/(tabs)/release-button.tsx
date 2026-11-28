"use client";

import { useActionState } from "react";
import { ReleaseMode } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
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
import {
  releaseCorrectAnswersAction,
  releaseTestAction,
} from "../grading/actions";

/** What both release actions report back; the button only reads these two fields. */
interface ReleaseActionResult {
  success: boolean;
  message: string;
}

type ReleaseAction = (
  prevState: ReleaseActionResult | null,
  formData: FormData,
) => Promise<ReleaseActionResult>;

const COPY: Record<
  "grades" | "correctAnswers",
  {
    title: string;
    description: string;
    action: ReleaseAction;
    /** Hidden fields the action reads besides the test and course ids. */
    fields: Record<string, string>;
  }
> = {
  grades: {
    title: "Release grades?",
    description:
      "This cannot be undone. Release grades to every student in this course, including students graded later?",
    action: releaseTestAction,
    // Whole-test mode with grades only: the correct answers have their own button.
    fields: { mode: ReleaseMode.Whole, alsoCorrectAnswers: "false" },
  },
  correctAnswers: {
    title: "Release the correct answers?",
    description:
      "This cannot be undone. Release the correct answers to every student in this course?",
    // The action never reads its previous state, whose shape differs from the grades one.
    action: (_prevState, formData) =>
      releaseCorrectAnswersAction(null, formData),
    fields: {},
  },
};

/**
 * Releases grades or correct answers to every student of the course after a
 * confirm. One button posts one action; once the release is stored the parent
 * stops rendering the button, so the stamped date can't be overwritten.
 */
export function ReleaseButton({
  kind,
  testId,
  courseId,
}: {
  kind: "grades" | "correctAnswers";
  testId: string;
  courseId: string;
}) {
  const copy = COPY[kind];
  // Owned outside the dialog: the dialog closes on confirm, and the pending
  // label and any error still have to show next to the trigger.
  const [state, formAction, isPending] = useActionState<
    ReleaseActionResult | null,
    FormData
  >(copy.action, null);

  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm" disabled={isPending}>
            {isPending ? "Releasing…" : "Release…"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.title}</AlertDialogTitle>
            <AlertDialogDescription>{copy.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <form action={formAction}>
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="testId" value={testId} />
            {Object.entries(copy.fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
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
      {state && !state.success && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {state.message}
        </p>
      )}
    </>
  );
}
