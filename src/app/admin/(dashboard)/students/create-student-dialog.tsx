"use client";

import { Plus } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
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
import { useNow } from "src/hooks/use-now";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type CreateStudentState, createStudentAction } from "./actions";

const createStudent = catchFailedRequest(
  createStudentAction,
  "The student may not have been created.",
);

const AUTO_CLOSE_MS = 3000;

/**
 * Client component: dialog for admins to create a student account.
 * Uses useActionState to manage form submission + feedback.
 * On success, displays a 3-2-1 countdown and auto-closes the dialog.
 * @param schoolId - The school this dialog was opened in; posted with the
 *   form so the action can refuse a create from a stale tab.
 */
export function CreateStudentDialog({ schoolId }: { schoolId: string }) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [closeAt, setCloseAt] = useState<number | null>(null);
  // A closed-and-reopened dialog abandons the last attempt — its error
  // banner must not resurface until the admin submits again.
  const [dismissed, setDismissed] = useState(false);
  const now = useNow();

  const [state, formAction, isPending] = useActionState<
    CreateStudentState | null,
    FormData
  >(async (prevState, formData) => {
    setDismissed(false);
    const result = await createStudent(prevState, formData);
    if (result.success) {
      setCloseAt(Date.now() + AUTO_CLOSE_MS);
      setFormKey((k) => k + 1);
    }
    return result;
  }, null);

  // Derived countdown — no intervals needed
  const remaining = closeAt !== null ? Math.ceil((closeAt - now) / 1000) : null;

  // Auto-close when countdown expires — the form itself already cleared at
  // success time, so this only closes the dialog.
  useEffect(() => {
    if (remaining !== null && remaining <= 0) {
      setOpen(false);
      setCloseAt(null);
    }
  }, [remaining]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      // Closing early (before the countdown finishes) abandons the
      // attempt just like letting it auto-close does.
      setCloseAt(null);
      setDismissed(true);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus />
          Add student
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Student Account</DialogTitle>
          <DialogDescription>
            Add a new student with username and password credentials.
          </DialogDescription>
        </DialogHeader>

        <form
          key={formKey}
          action={formAction}
          onSubmit={submitWithoutReset(formAction)}
          className="space-y-4"
        >
          <ExpectedSchoolField schoolId={schoolId} />

          <div className="space-y-2">
            <Label htmlFor="name">Full Name</Label>
            <Input
              id="name"
              name="name"
              type="text"
              required
              placeholder="e.g. Alice Nguyen"
              autoComplete="off"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              name="username"
              type="text"
              required
              placeholder="e.g. alice"
              autoComplete="off"
              aria-invalid={
                !dismissed && state?.fieldErrors?.username ? "true" : undefined
              }
              aria-describedby={
                !dismissed && state?.fieldErrors?.username
                  ? "student-username-error"
                  : undefined
              }
            />
            {!dismissed && state?.fieldErrors?.username && (
              <p
                id="student-username-error"
                className="text-sm text-destructive"
              >
                {state.fieldErrors.username}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              placeholder="Minimum 8 characters"
              autoComplete="new-password"
              aria-invalid={
                !dismissed && state?.fieldErrors?.password ? "true" : undefined
              }
              aria-describedby={
                !dismissed && state?.fieldErrors?.password
                  ? "student-password-error"
                  : undefined
              }
            />
            {!dismissed && state?.fieldErrors?.password && (
              <p
                id="student-password-error"
                className="text-sm text-destructive"
              >
                {state.fieldErrors.password}
              </p>
            )}
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? "Creating…" : "Create Student"}
          </Button>
        </form>

        {state?.success && remaining !== null && (
          <output className="block rounded-md bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
            {state.message} — closing in {remaining}…
          </output>
        )}

        {!dismissed && state?.signedOut && (
          <SignedOutMessage message={state.message} signInHref="/admin/login" />
        )}

        {!dismissed &&
          state &&
          !state.success &&
          !state.signedOut &&
          !state.fieldErrors?.username &&
          !state.fieldErrors?.password && (
            <div
              className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
              role="alert"
            >
              {state.message}
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}
