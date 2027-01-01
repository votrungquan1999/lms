"use client";

import { useActionState, useState } from "react";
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
import { createPoolAction, type PoolActionState } from "./actions";

const createPool = catchFailedRequest(
  createPoolAction,
  "The pool may not have been created.",
  "look in the question bank before trying again",
);

/**
 * Client component: dialog for admins to create a new global question pool.
 * @param schoolId - The school this dialog was opened in; posted with the
 *   form so the action can refuse a create from a stale tab.
 */
export function CreatePoolDialog({ schoolId }: { schoolId: string }) {
  const [open, setOpen] = useState(false);
  const [successCount, setSuccessCount] = useState(0);
  // A closed-and-reopened dialog abandons the last attempt — its banner
  // must not resurface until the admin submits again.
  const [dismissed, setDismissed] = useState(false);
  const [state, formAction, isPending] = useActionState<
    PoolActionState | null,
    FormData
  >(async (_prevState, formData) => {
    setDismissed(false);
    const result = await createPool(_prevState, formData);
    if (result.success) {
      setSuccessCount((c) => c + 1);
    }
    return result;
  }, null);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setDismissed(true);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>New pool</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New pool</DialogTitle>
          <DialogDescription>
            A pool holds questions you write once and reuse in any test.
          </DialogDescription>
        </DialogHeader>

        <form
          key={successCount}
          action={formAction}
          onSubmit={submitWithoutReset(formAction)}
          className="space-y-4"
        >
          <ExpectedSchoolField schoolId={schoolId} />

          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              name="name"
              type="text"
              required
              placeholder="e.g. Algebra basics"
              autoComplete="off"
              aria-invalid={
                !dismissed && state?.fieldErrors?.name ? "true" : undefined
              }
              aria-describedby={
                !dismissed && state?.fieldErrors?.name
                  ? "pool-name-error"
                  : undefined
              }
            />
            {!dismissed && state?.fieldErrors?.name && (
              <p id="pool-name-error" className="text-sm text-destructive">
                {state.fieldErrors.name}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea id="description" name="description" rows={3} />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Creating…" : "Create pool"}
            </Button>
          </div>
        </form>

        {!dismissed && state?.success && (
          <output className="block rounded-md bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
            {state.message}
          </output>
        )}

        {!dismissed && state?.signedOut && (
          <SignedOutMessage message={state.message} signInHref="/admin/login" />
        )}

        {!dismissed &&
          state &&
          !state.success &&
          !state.signedOut &&
          !state.fieldErrors?.name && (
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
