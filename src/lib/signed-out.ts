/**
 * The one reply every server action gives when the login has ended, so a
 * form can keep what was typed and tell the person to sign in again.
 */
export interface SignedOutReply {
  success: false;
  signedOut: true;
  message: string;
}

/**
 * Thrown by the session checks when no one is signed in at all. A wrong role
 * or a missing school stays a plain "Unauthorized" error, so only this one
 * turns into the signed-out reply. Its message is the plain refusal text.
 */
export class SignedOutError extends Error {
  constructor(role: "admin" | "student") {
    super(`Unauthorized: ${role} access required`);
    this.name = "SignedOutError";
  }
}

/**
 * Turns a failed session check into the signed-out reply, or null when the
 * failure is something else (wrong role, no school), which the action handles
 * itself.
 * @param error - What the session check threw.
 * @param ending - What signing in again is for, e.g. "save your answer".
 */
export function signedOutReply(
  error: unknown,
  ending: string,
): SignedOutReply | null {
  if (!(error instanceof SignedOutError)) return null;
  return {
    success: false,
    signedOut: true,
    message: `You were signed out. Sign in again to ${ending}.`,
  };
}
