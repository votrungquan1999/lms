"use client";

import { useRouter } from "next/navigation";
import { useActionState, useRef, useState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Checkbox } from "src/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "src/components/ui/dialog";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { Textarea } from "src/components/ui/textarea";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type CreateTestState, createTestAction } from "./actions";
import { buildTestQuestionsHref } from "./tests/[testId]/href";

/**
 * Client component: dialog for admins to create a test within a course, then
 * open the new test's Questions tab.
 */
export function CreateTestDialog({
  courseId,
  courseTitle,
}: {
  courseId: string;
  courseTitle: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // A closed-and-reopened dialog abandons the last attempt — its error
  // must not resurface until the admin submits again.
  const [dismissed, setDismissed] = useState(false);
  // Set synchronously: a second submit queued behind the first would
  // otherwise create a second test before the page navigates.
  const created = useRef(false);
  const [state, formAction, isPending] = useActionState<
    CreateTestState | null,
    FormData
  >(async (prevState, formData) => {
    if (created.current) return prevState;
    setDismissed(false);
    const result = await createTestAction(prevState, formData);
    if (result.success && result.testId) {
      created.current = true;
      router.push(buildTestQuestionsHref(courseId, result.testId));
    }
    return result;
  }, null);
  // Between the save and the navigation the form is idle but must not submit again.
  const locked = isPending || Boolean(state?.success);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setDismissed(true);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">New test</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New test</DialogTitle>
          <DialogDescription>
            Add a new test to {courseTitle}.
          </DialogDescription>
        </DialogHeader>

        <form
          action={formAction}
          onSubmit={submitWithoutReset(formAction)}
          className="space-y-4"
        >
          <input type="hidden" name="courseId" value={courseId} />

          <div className="space-y-2">
            <Label htmlFor="test-title">Test title</Label>
            <Input
              id="test-title"
              name="title"
              type="text"
              required
              disabled={locked}
              placeholder="e.g. Midterm Exam"
              autoComplete="off"
              aria-invalid={
                !dismissed && state?.fieldErrors?.title ? "true" : undefined
              }
              aria-describedby={
                !dismissed && state?.fieldErrors?.title
                  ? "test-title-error"
                  : undefined
              }
            />
            {!dismissed && state?.fieldErrors?.title && (
              <p id="test-title-error" className="text-sm text-destructive">
                {state.fieldErrors.title}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="test-description">Description (optional)</Label>
            <Textarea
              id="test-description"
              name="description"
              disabled={locked}
              placeholder="Optional test description"
              rows={3}
            />
          </div>

          <div className="flex items-start gap-2">
            <Checkbox
              id="show-grades-on-submit"
              name="showGradeAfterSubmit"
              value="true"
              defaultChecked
              disabled={locked}
              aria-describedby="show-grades-on-submit-help"
              className="mt-0.5"
            />
            <div className="space-y-0.5">
              <Label htmlFor="show-grades-on-submit">
                Show grades on submit
              </Label>
              <p
                id="show-grades-on-submit-help"
                className="text-sm text-muted-foreground"
              >
                Students see their grade right after they submit.
              </p>
            </div>
          </div>

          <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
            Time limit, practice test and answer settings are in the test&apos;s
            Settings tab once it is created.
          </p>

          {!dismissed && state?.signedOut && (
            <SignedOutMessage
              message={state.message}
              signInHref="/admin/login"
            />
          )}

          {!dismissed &&
            state &&
            !state.success &&
            !state.signedOut &&
            !state.fieldErrors?.title && (
              <div
                className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
                role="alert"
              >
                {state.message}
              </div>
            )}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={locked}>
              {locked ? "Creating…" : "Create test"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
