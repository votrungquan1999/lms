"use client";

import { useActionState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Label } from "src/components/ui/label";
import { addSchoolAdminAction } from "../actions";

/** One account the owner can pick from — not yet an admin of this school. */
export interface SchoolAdminCandidate {
  id: string;
  email: string;
}

/**
 * The owner's form to add an existing account as this school's admin —
 * picks from the same account list `user-roles` shows, filtered to
 * accounts that aren't already a member of this school.
 */
export function AddSchoolAdminForm({
  schoolId,
  candidates,
}: {
  schoolId: string;
  candidates: SchoolAdminCandidate[];
}) {
  const [state, formAction, isPending] = useActionState(
    addSchoolAdminAction,
    null,
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="schoolId" value={schoolId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="userId">Account</Label>
        <select
          id="userId"
          name="userId"
          required
          defaultValue=""
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
        >
          <option value="" disabled>
            Pick an account
          </option>
          {candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.email}
            </option>
          ))}
        </select>
        {candidates.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No accounts left to add.
          </p>
        )}
      </div>
      {state &&
        !state.success &&
        (state.signedOut ? (
          <SignedOutMessage
            inline
            message={state.message}
            signInHref="/admin/login"
          />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        ))}
      <Button
        type="submit"
        disabled={isPending || candidates.length === 0}
        className="self-start"
      >
        {isPending ? "Adding..." : "Add admin"}
      </Button>
    </form>
  );
}
