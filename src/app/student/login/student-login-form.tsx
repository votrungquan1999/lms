"use client";

import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { OrDivider, SignInCard } from "src/components/sign-in-card";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { authClient } from "src/lib/auth-client";
import { Role } from "src/lib/session";
import { GoogleSignInButton } from "./google-sign-in-button";

/**
 * Student login form.
 * Calls Better Auth's signIn.email directly from the client,
 * converting the username to our internal email format.
 */
export function StudentLoginForm({
  googleFailed: googleFailedOnLoad = false,
  next = null,
}: {
  googleFailed?: boolean;
  /** A safe student path to open after sign-in, when a link was waiting. */
  next?: string | null;
}) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const [googleFailed, setGoogleFailed] = useState(googleFailedOnLoad);
  const [fieldError, setFieldError] = useState<{
    field: "username" | "password";
    /** Both fields are empty: one message, both fields red. */
    both?: boolean;
    message: string;
  } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setFieldError(null);
    // Only one error at a time: a new attempt replaces the Google one.
    setGoogleFailed(false);

    const formData = new FormData(event.currentTarget);
    const username = formData.get("username")?.toString().trim() ?? "";
    const password = formData.get("password")?.toString() ?? "";

    // required blocks a truly empty field in every browser, but not a
    // whitespace-only one — trim() is what actually catches that.
    const usernameBlank = username === "";
    const passwordBlank = password.trim() === "";
    if (usernameBlank || passwordBlank) setError(null);
    if (usernameBlank && passwordBlank) {
      // Both blank: one message, attached to the username field.
      setFieldError({
        field: "username",
        both: true,
        message: "Enter your username and password",
      });
      setIsLoading(false);
      return;
    }
    if (usernameBlank) {
      setFieldError({ field: "username", message: "Enter your username" });
      setIsLoading(false);
      return;
    }
    if (passwordBlank) {
      setFieldError({ field: "password", message: "Enter your password" });
      setIsLoading(false);
      return;
    }

    // Teachers sometimes type their email here; the username lookup would only say "Invalid".
    if (username.includes("@")) {
      setError(
        <>
          Students sign in with a username, not an email. Teachers use{" "}
          <Link href="/admin/login" className="underline">
            Teacher sign in
          </Link>
          .
        </>,
      );
      setIsLoading(false);
      return;
    }

    let signedInRole: unknown;
    try {
      const { data, error: signInError } = await authClient.signIn.email({
        email: `${username}@lms.internal`,
        password,
      });

      if (signInError) {
        setError(
          signInError.status === 429
            ? "Too many tries. Wait 10 seconds and try again."
            : "Invalid username or password",
        );
        setIsLoading(false);
        return;
      }
      signedInRole = (data?.user as { role?: unknown } | undefined)?.role;
    } catch {
      // A dropped connection throws instead of returning an error.
      setError("Can't connect right now. Check your internet and try again.");
      setIsLoading(false);
      return;
    }

    setError(null);
    // Goes straight to the role's home page; a redirect through the sign-in page would flash a blank frame.
    router.push(
      signedInRole === Role.Admin
        ? "/admin/grading"
        : (next ?? "/student/dashboard"),
    );
  }

  return (
    <SignInCard
      title="Student sign in"
      subtitle={
        next
          ? "Sign in to open this link."
          : "Sign in to see your courses and tests."
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            name="username"
            type="text"
            required
            autoComplete="username"
            disabled={isLoading}
            className="h-11"
            aria-invalid={fieldError?.field === "username" ? "true" : undefined}
            aria-describedby={
              fieldError?.field === "username" ? "username-error" : undefined
            }
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            disabled={isLoading}
            className="h-11"
            aria-invalid={
              fieldError?.field === "password" || fieldError?.both
                ? "true"
                : undefined
            }
            aria-describedby={
              fieldError?.field === "password"
                ? "password-error"
                : fieldError?.both
                  ? "username-error"
                  : undefined
            }
          />
        </div>

        <Button type="submit" className="h-11 w-full" disabled={isLoading}>
          {isLoading ? "Signing in…" : "Sign in"}
        </Button>

        {/* Below the button so a message never pushes it down; the red field border and the message's words tie it to its field. */}
        {(error || fieldError) && (
          <p
            id={fieldError ? `${fieldError.field}-error` : undefined}
            className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            role={fieldError ? undefined : "alert"}
          >
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            <span>{fieldError ? fieldError.message : error}</span>
          </p>
        )}
      </form>

      <div className="mt-4 space-y-4">
        <OrDivider />
        {googleFailed && (
          <p className="text-sm text-destructive" role="alert">
            Google sign-in didn&apos;t finish. Please try again.
          </p>
        )}
        <GoogleSignInButton next={next} />
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Joined with Google? Use Continue with Google.
        <br />
        No account yet? Open your teacher&apos;s invite link.
        <br />
        Teacher?{" "}
        <Link href="/admin/login" className="underline">
          Teacher sign in
        </Link>
      </p>
    </SignInCard>
  );
}
