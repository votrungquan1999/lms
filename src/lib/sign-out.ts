import { authClient } from "src/lib/auth-client";
import { failedRequestMessage } from "src/lib/failed-request";

/**
 * Signs the person out.
 * @returns Null once signed out, or the sentence to show when the request failed.
 */
export async function signOutOrExplain(): Promise<string | null> {
  try {
    await authClient.signOut();
    return null;
  } catch (error) {
    return failedRequestMessage(error, "You may still be signed in.");
  }
}
