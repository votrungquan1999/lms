import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoutButton } from "src/app/logout-button";
import { SignInCard, SignInShell } from "src/components/sign-in-card";
import { LoginEntryState } from "src/lib/auth-service";
import { getAuthService } from "src/lib/auth-singleton";
import { safeReturnPath } from "src/lib/return-path";
import { GoogleSignInButton } from "./google-sign-in-button";

export const metadata = {
  title: "Admin Login — LMS",
  description: "Sign in with your Google account to access the admin dashboard",
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string | string[];
    next?: string | string[];
  }>;
}) {
  const query = await searchParams;
  const next = safeReturnPath(query.next, "admin");
  const requestHeaders = await headers();
  const authService = await getAuthService();
  const entryState = await authService.resolveLoginEntryState(requestHeaders);

  // Already classified — the login form would be a dead end for them (BUG-4).
  // Exhaustive switch (not if/else) so a fifth LoginEntryState added later is
  // a compile error here instead of silently falling through to this form —
  // for an authenticated caller that would be BUG-4's shape again (F8).
  let isUnclassified: boolean;
  switch (entryState) {
    case LoginEntryState.Admin:
      redirect(next ?? "/admin/grading");
      break;
    case LoginEntryState.Student:
      redirect("/student/dashboard");
      break;
    case LoginEntryState.Unclassified:
      isUnclassified = true;
      break;
    case LoginEntryState.SignedOut:
      isUnclassified = false;
      break;
    default: {
      const _exhaustive: never = entryState;
      throw new Error(`Unhandled login entry state: ${_exhaustive}`);
    }
  }

  const googleFailed = Boolean(query.error);
  const signedInEmail = isUnclassified
    ? await authService.resolveSignedInEmail(requestHeaders)
    : null;

  return (
    <SignInShell kicker="LMS Admin">
      {isUnclassified ? (
        <SignInCard
          title="Account not set up"
          subtitle={`${signedInEmail ?? "This account"} isn't set up for this school yet.`}
        >
          <div className="grid justify-center">
            <LogoutButton
              label="Sign out and use another account"
              redirectTo="/admin/login"
            />
          </div>
        </SignInCard>
      ) : (
        <SignInCard
          title="Admin login"
          subtitle="Sign in with your Google account to manage students and courses."
        >
          {googleFailed && (
            <p className="mb-3 text-sm text-destructive" role="alert">
              Google sign-in didn&apos;t finish. Please try again.
            </p>
          )}
          <GoogleSignInButton next={next} />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Student?{" "}
            <Link href="/student/login" className="underline">
              Student sign in
            </Link>
          </p>
        </SignInCard>
      )}
    </SignInShell>
  );
}
