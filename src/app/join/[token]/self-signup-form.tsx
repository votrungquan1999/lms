"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useState } from "react";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type JoinSignupState, joinSignupAction } from "./actions";
import { InviteRecoveryLinks, ValidInviteCard } from "./join-page.ui";

const joinSignup = catchFailedRequest(
  joinSignupAction,
  "Your account may not have been created.",
);

/**
 * Client component: lets a prospective student create their own account from
 * an invite link (Step 19). Receives only the token — never the course or
 * any other field the action doesn't need — so no extra course data crosses
 * into the RSC payload for this client boundary.
 * @param token - The invite token from the URL; the server action re-resolves
 * the course from it and never trusts a client-supplied courseId (D41).
 * @param onSignedUp - Called once the account is created.
 */
export function SelfSignupForm({
  token,
  onSignedUp,
}: {
  token: string;
  onSignedUp: () => void;
}) {
  const [state, formAction, isPending] = useActionState<
    JoinSignupState | null,
    FormData
  >(async (previous, formData) => {
    const result = await joinSignup(previous, formData);
    if (result.success) onSignedUp();
    return result;
  }, null);

  return (
    <form
      action={formAction}
      onSubmit={submitWithoutReset(formAction)}
      className="space-y-4"
    >
      <input type="hidden" name="token" value={token} />

      <div className="space-y-2">
        <Label htmlFor="name">Full name</Label>
        <Input
          id="name"
          name="name"
          type="text"
          required
          autoComplete="name"
          disabled={isPending}
          className="h-11"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          name="username"
          type="text"
          required
          autoComplete="username"
          disabled={isPending}
          className="h-11"
        />
        <p className="text-xs text-muted-foreground">
          You sign in with this, not an email.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          disabled={isPending}
          className="h-11"
        />
        <p className="text-xs text-muted-foreground">At least 8 characters.</p>
      </div>

      <Button type="submit" className="h-11 w-full" disabled={isPending}>
        {isPending ? "Creating account…" : "Create account"}
      </Button>

      {state && !state.success && (
        <div
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {state.message}
        </div>
      )}

      {state?.invalidInvite && (
        <div className="flex gap-3">
          <InviteRecoveryLinks />
        </div>
      )}
    </form>
  );
}

/**
 * The whole sign-up card: once the account is made it swaps the form, Google
 * button and footer (`children`) for a success card, so nothing on screen
 * still says "sign up".
 * @param token - The invite token from the URL, passed on to the form.
 * @param courseTitle - The invited course, named in the success line.
 * @param notice - Optional line shown above the form so it is in view on a short screen.
 * @param children - The server-rendered rest of the card (divider, Google, footer).
 */
export function SelfSignupCard({
  token,
  courseTitle,
  notice,
  children,
}: {
  token: string;
  courseTitle: string;
  notice?: ReactNode;
  children: ReactNode;
}) {
  const [signedUp, setSignedUp] = useState(false);

  if (signedUp) {
    return (
      <section className="w-full max-w-[440px] overflow-hidden rounded-xl border border-success/30 bg-card text-card-foreground shadow-sm">
        {/* Tint over the card, not the grey page, so it reads as light green. */}
        <div className="bg-success/10 p-8">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-full bg-success/15 text-success"
            >
              <Check className="size-4" />
            </span>
            <h1 className="text-lg font-bold">You&apos;re signed up</h1>
          </div>
          <output className="mt-3 block text-sm text-muted-foreground">
            Your request to join {courseTitle} is waiting for your teacher to
            approve.
          </output>
          <Button asChild className="mt-4 h-11">
            <Link href="/student/login">Sign in</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <ValidInviteCard
      title={courseTitle}
      subtitle="Create an account to ask to join."
    >
      <div className="space-y-4">
        {notice}
        <SelfSignupForm token={token} onSignedUp={() => setSignedUp(true)} />
        {children}
      </div>
    </ValidInviteCard>
  );
}
