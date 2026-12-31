"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useActionState, useState } from "react";
import { LogoutButton } from "src/app/logout-button";
import { studentDashboardHref } from "src/app/student/(dashboard)/href";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { authClient } from "src/lib/auth-client";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type JoinSignupState, joinSignupAction } from "./actions";
import { InviteRecoveryLinks, ValidInviteCard } from "./join-page.ui";

const joinSignup = catchFailedRequest(
  joinSignupAction,
  "Your account may not have been created.",
);

/**
 * Signs the browser in the same way the sign-in page does, so the same limits
 * on repeated tries apply.
 * @returns False when it didn't work; the account exists all the same.
 */
async function signInNewStudent(
  username: string,
  password: string,
): Promise<boolean> {
  try {
    const { error } = await authClient.signIn.email({
      email: `${username}@lms.internal`,
      password,
    });
    return !error;
  } catch {
    // A dropped connection throws instead of returning an error.
    return false;
  }
}

/**
 * Client component: lets a prospective student create their own account from
 * an invite link (Step 19). Receives only the token — never the course or
 * any other field the action doesn't need — so no extra course data crosses
 * into the RSC payload for this client boundary.
 * @param token - The invite token from the URL; the server action re-resolves
 * the course from it and never trusts a client-supplied courseId (D41).
 * @param onSignedUp - Called once the account is created but this browser
 * could not be signed in to it.
 */
export function SelfSignupForm({
  token,
  onSignedUp,
}: {
  token: string;
  onSignedUp: (result: JoinSignupState) => void;
}) {
  const router = useRouter();
  // Stays on until My courses opens, so the form never comes back to life.
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [state, formAction, isSaving] = useActionState<
    JoinSignupState | null,
    FormData
  >(async (previous, formData) => {
    const result = await joinSignup(previous, formData);
    if (!result.success) return result;

    if (result.username && !result.otherAccountSignedIn) {
      setIsSigningIn(true);
      const password = formData.get("password")?.toString() ?? "";
      if (await signInNewStudent(result.username, password)) {
        router.push(studentDashboardHref());
        return result;
      }
    }
    onSignedUp(result);
    return result;
  }, null);
  const isPending = isSaving || isSigningIn;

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
          You sign in with this, not an email. No spaces or accents.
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
        {isSigningIn
          ? "Signing you in…"
          : isPending
            ? "Creating account…"
            : "Create account"}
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
 * The whole sign-up card. A new student normally goes straight to My courses;
 * when they could not be signed in, a success card replaces the form, Google
 * button and footer (`children`), so nothing on screen still says "sign up".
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
  const [signedUp, setSignedUp] = useState<JoinSignupState | null>(null);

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
          {signedUp.otherAccountSignedIn ? (
            <>
              <p className="mt-3 text-sm text-muted-foreground">
                Another account is still signed in on this browser. Sign out,
                then sign in as @{signedUp.username}.
              </p>
              <LogoutButton
                label="Sign out"
                redirectTo="/student/login"
                className="mt-4 h-11"
              />
            </>
          ) : (
            <Button asChild className="mt-4 h-11">
              <Link href="/student/login">Sign in</Link>
            </Button>
          )}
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
        <SelfSignupForm token={token} onSignedUp={setSignedUp} />
        {children}
      </div>
    </ValidInviteCard>
  );
}
