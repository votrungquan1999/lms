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
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import {
  type AddExistingStudentState,
  addExistingStudentAction,
} from "./actions";

const addExistingStudent = catchFailedRequest(
  addExistingStudentAction,
  "The student may not have been added.",
);

/**
 * Client component: dialog for admins to add a student who already has an
 * account, in this or another school, by username.
 * @param schoolId - The school this dialog was opened in; posted with the
 *   form so the action can refuse an add from a stale tab.
 */
export function AddExistingStudentDialog({ schoolId }: { schoolId: string }) {
  const [formKey, setFormKey] = useState(0);
  const [state, formAction, isPending] = useActionState<
    AddExistingStudentState | null,
    FormData
  >(async (prevState, formData) => {
    const result = await addExistingStudent(prevState, formData);
    // A new key empties the field after an add; a refusal keeps what was typed.
    if (result.success) setFormKey((k) => k + 1);
    return result;
  }, null);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">Add existing student</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Existing Student</DialogTitle>
          <DialogDescription>
            Add a student who already has an account, in this or another school,
            by their username.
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
            <Label htmlFor="existing-username">Username</Label>
            <Input
              id="existing-username"
              name="username"
              type="text"
              required
              placeholder="e.g. alice"
              autoComplete="off"
            />
          </div>
          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? "Adding…" : "Add student"}
          </Button>
        </form>

        {state?.success && (
          <output className="block rounded-md bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
            {state.message}
          </output>
        )}
        {state?.signedOut && (
          <SignedOutMessage message={state.message} signInHref="/admin/login" />
        )}

        {state && !state.success && !state.signedOut && (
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
