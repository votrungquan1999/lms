"use client";

import { useState } from "react";
import { GoogleGlyph } from "src/components/sign-in-card";
import { Button } from "src/components/ui/button";
import { authClient } from "src/lib/auth-client";

/**
 * Google sign-in button for admin login.
 * Triggers Better Auth social sign-in flow with Google.
 */
export function GoogleSignInButton() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn() {
    setIsLoading(true);
    setError(null);

    try {
      const { data } = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/admin/grading",
        errorCallbackURL: "/admin/login?error=google",
        disableRedirect: true,
      });
      if (!data?.url) {
        throw new Error("Missing Google sign-in address");
      }
      // Asks for the account picker so a teacher on a shared computer isn't signed in as the last Google user.
      const googleUrl = new URL(data.url);
      googleUrl.searchParams.set("prompt", "select_account");
      window.location.assign(googleUrl.toString());
    } catch {
      setError("Google sign-in didn't start. Try again.");
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        onClick={handleSignIn}
        disabled={isLoading}
        className="h-11 w-full"
      >
        <GoogleGlyph />
        {isLoading ? "Redirecting to Google…" : "Sign in with Google"}
      </Button>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
