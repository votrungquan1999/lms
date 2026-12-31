import {
  unstable_isUnrecognizedActionError,
  unstable_rethrow,
} from "next/navigation";

/** What a form gets when its request failed without an answer from the server. */
export interface FailedRequestReply {
  success: false;
  requestFailed: true;
  /** Never set; lets a form read `signedOut` on any reply. */
  signedOut?: false;
  message: string;
}

/**
 * The sentence shown when a request failed without an answer from the server.
 * @param error - What the request threw.
 * @param outcome - What that means here, e.g. "Not saved.". The request may have reached the server, so an action that is not safe to repeat says "may".
 * @param retry - What to do next; for something that must not be sent twice, name what to check first.
 */
export function failedRequestMessage(
  error: unknown,
  outcome: string,
  retry = "try again",
): string {
  if (unstable_isUnrecognizedActionError(error)) {
    return `${outcome} This page is out of date. Copy anything you typed, then reload it.`;
  }
  // The browser's fetch throws a TypeError only when no answer came back.
  if (error instanceof TypeError) {
    return `${outcome} Check your internet and ${retry}.`;
  }
  return `${outcome} Please ${retry}.`;
}

/**
 * Wraps a server action so a failed request becomes the form's own error.
 * Left uncaught, the rejection is thrown while React renders and replaces the
 * whole page, losing what was typed.
 * @param action - The server action.
 * @param outcome - See `failedRequestMessage`.
 * @param retry - See `failedRequestMessage`.
 */
export function catchFailedRequest<Args extends unknown[], Reply>(
  action: (...args: Args) => Promise<Reply>,
  outcome: string,
  retry?: string,
): (...args: Args) => Promise<Reply | FailedRequestReply> {
  return async (...args) => {
    try {
      return await action(...args);
    } catch (error) {
      // redirect(), notFound() and forbidden() arrive as rejections too.
      unstable_rethrow(error);
      return {
        success: false,
        requestFailed: true,
        message: failedRequestMessage(error, outcome, retry),
      };
    }
  };
}
