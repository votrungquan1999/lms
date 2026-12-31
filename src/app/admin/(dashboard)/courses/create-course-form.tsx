"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useActionState, useRef, useState } from "react";
import { ExpectedSchoolField } from "src/components/expected-school-field";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "src/components/ui/dialog";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { Textarea } from "src/components/ui/textarea";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { buildCourseDetailHref } from "./[courseId]/href";
import { type CreateCourseState, createCourseAction } from "./actions";

const createCourse = catchFailedRequest(
  createCourseAction,
  "The course may not have been created.",
  "look in Courses before trying again",
);

/** Opens the New course dialog it sits inside; a page may hold several. */
export function NewCourseButton() {
  return (
    <DialogTrigger asChild>
      <Button>New course</Button>
    </DialogTrigger>
  );
}

/**
 * Client component: dialog for admins to create a new course, then open it.
 * @param schoolId - The school this dialog was opened in; posted with the
 *   form so the action can refuse a create from a stale tab.
 * @param children - Content holding the `NewCourseButton`s; the dialog
 *   wraps it so it stays open when a create replaces the button's section.
 */
export function CreateCourseDialog({
  schoolId,
  children,
}: {
  schoolId: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // A closed-and-reopened dialog abandons the last attempt — its banner
  // must not resurface until the admin submits again.
  const [dismissed, setDismissed] = useState(false);
  // Set synchronously: a second submit queued behind the first would
  // otherwise create a second course before the page navigates.
  const created = useRef(false);
  const [state, formAction, isPending] = useActionState<
    CreateCourseState | null,
    FormData
  >(async (prevState, formData) => {
    if (created.current) return prevState;
    setDismissed(false);
    const result = await createCourse(prevState, formData);
    if (result.success && result.courseId) {
      created.current = true;
      router.push(buildCourseDetailHref(result.courseId));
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
      {children}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New course</DialogTitle>
          <DialogDescription>
            Add a course to organize lessons and tests.
          </DialogDescription>
        </DialogHeader>

        <form
          action={formAction}
          onSubmit={submitWithoutReset(formAction)}
          className="space-y-4"
        >
          <ExpectedSchoolField schoolId={schoolId} />

          <div className="space-y-2">
            <Label htmlFor="title">Course title</Label>
            <Input
              id="title"
              name="title"
              type="text"
              required
              disabled={locked}
              placeholder="e.g. Introduction to Algorithms"
              autoComplete="off"
              aria-invalid={
                !dismissed && state?.fieldErrors?.title ? "true" : undefined
              }
              aria-describedby={
                !dismissed && state?.fieldErrors?.title
                  ? "course-title-error"
                  : undefined
              }
            />
            {!dismissed && state?.fieldErrors?.title && (
              <p
                id="course-title-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {state.fieldErrors.title}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea
              id="description"
              name="description"
              disabled={locked}
              placeholder="Optional course description"
              rows={3}
            />
            <p className="text-sm text-muted-foreground">
              Once created, the course opens so you can add tests, share its
              invite link and add students.
            </p>
          </div>

          {/* Kept in place when empty so an error fills it without moving the buttons. */}
          <div data-testid="course-message-slot" className="min-h-16">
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
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={locked}>
              {locked ? "Creating…" : "Create course"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
