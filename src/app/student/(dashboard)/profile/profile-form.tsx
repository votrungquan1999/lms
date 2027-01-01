"use client";

import { Check, Lock } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { initialsOf } from "src/components/initials";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { catchFailedRequest } from "src/lib/failed-request";
import { studentDashboardHref } from "../href";
import { saveDisplayNameAction } from "./actions";
import type { SignInWay } from "./sign-in-way";

const saveDisplayName = catchFailedRequest(saveDisplayNameAction, "Not saved.");

/**
 * The "Your name" form.
 * @param initialName - The name teachers see now.
 * @param username - The read-only username.
 * @param signInWay - How the account signs in.
 */
export function ProfileForm({
  initialName,
  username,
  signInWay,
}: {
  initialName: string;
  username: string;
  signInWay: SignInWay;
}) {
  const [name, setName] = useState(initialName);
  const [result, formAction, pending] = useActionState(saveDisplayName, null);
  // The saved value is collapsed, so the field shows it once the save lands
  const [shownResult, setShownResult] = useState(result);
  if (result !== shownResult) {
    setShownResult(result);
    if (result?.success && result.savedName !== undefined) {
      setName(result.savedName);
    }
  }
  const signedOut = result?.signedOut ? result : null;
  const error = result && !result.success && !signedOut ? result.message : null;
  const preview = name.replace(/\s+/g, " ").trim();

  return (
    <form
      action={formAction}
      className="flex flex-col gap-5 rounded-xl border bg-card p-6"
    >
      <h2 className="sr-only">Name settings</h2>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="displayName">Your name (what teachers see)</Label>
        <Input
          id="displayName"
          name="displayName"
          autoComplete="nickname"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby="displayName-hint"
          className="h-11"
        />
        <p
          id="displayName-hint"
          className={
            error ? "text-sm text-destructive" : "text-sm text-muted-foreground"
          }
        >
          {error ??
            "Teachers see it next to your username, on tests and grades."}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Username</span>
        <div className="flex h-11 items-center gap-2 rounded-lg border bg-muted px-3 font-mono text-sm">
          <Lock aria-hidden="true" className="size-4 text-muted-foreground" />@
          {username}
        </div>
        <p className="text-sm text-muted-foreground">
          Your username can't be changed.
        </p>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-sm font-medium">How you sign in</legend>
        <p className="text-sm">
          {signInWay.kind === "password" ? (
            <>
              With your username <strong>{signInWay.username}</strong> and
              password
            </>
          ) : (
            <>With Google · {signInWay.email}</>
          )}
        </p>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Your teacher sees
        </span>
        <div className="flex items-center gap-3 rounded-lg border p-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
          >
            {initialsOf(preview)}
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-semibold">{preview}</span>
            <span className="truncate text-sm text-muted-foreground">
              @{username}
            </span>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} className="h-11 px-6">
          Save
        </Button>
        <Button asChild variant="ghost" className="h-11 px-4">
          <Link href={studentDashboardHref()}>Cancel</Link>
        </Button>
        {result?.success && (
          <output className="flex items-center gap-1.5 text-sm font-medium text-green-700">
            <Check aria-hidden="true" className="size-4" />
            {result.message}
          </output>
        )}
      </div>
      {signedOut && (
        <SignedOutMessage
          message={signedOut.message}
          signInHref="/student/login"
        />
      )}
    </form>
  );
}
