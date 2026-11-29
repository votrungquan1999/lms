const INTERNAL_EMAIL_SUFFIX = "@lms.internal";

export type SignInWay =
  | { kind: "password"; username: string }
  | { kind: "google"; email: string };

/**
 * How the account signs in. Username accounts carry a synthetic internal
 * email that must never reach the screen, so it is replaced by the username.
 */
export function signInWayOf(email: string, username: string): SignInWay {
  return email.toLowerCase().endsWith(INTERNAL_EMAIL_SUFFIX)
    ? { kind: "password", username }
    : { kind: "google", email };
}
