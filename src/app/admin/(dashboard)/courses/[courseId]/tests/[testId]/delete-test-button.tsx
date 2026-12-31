"use client";

import { Trash2 } from "lucide-react";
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
import { deleteTestAction } from "./actions";

const deleteTest = catchFailedRequest(
  deleteTestAction,
  "The test may not have been deleted.",
);

interface DeleteTestButtonProps {
  courseId: string;
  testId: string;
}

export function DeleteTestButton({ courseId, testId }: DeleteTestButtonProps) {
  const [state, formAction, isPending] = useActionState(deleteTest, null);

  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" className="gap-2">
            <Trash2 className="w-4 h-4" />
            Delete test…
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this test?</AlertDialogTitle>
            <AlertDialogDescription>
              Students won&apos;t see it or be able to hand it in. Their answers
              and grades are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form action={formAction}>
            <input type="hidden" name="courseId" value={courseId} />
            <input type="hidden" name="testId" value={testId} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                type="submit"
                variant="destructive"
                disabled={isPending}
              >
                {isPending ? "Deleting..." : "Delete test"}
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
            className="mt-2 text-sm"
            message={state.message}
            signInHref="/admin/login"
          />
        ) : (
          <div className="mt-2 text-sm text-destructive font-medium">
            {state.message}
          </div>
        ))}
    </>
  );
}
