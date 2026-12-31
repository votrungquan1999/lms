"use client";

import { useActionState, useState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "src/components/ui/alert-dialog";
import { Button } from "src/components/ui/button";
import { catchFailedRequest } from "src/lib/failed-request";
import {
  disableInviteLinkAction,
  getInviteLinkAction,
  type InviteLinkState,
  regenerateInviteLinkAction,
} from "./actions";
import { buildJoinInviteHref } from "./href";

const disableInviteLink = catchFailedRequest(
  disableInviteLinkAction,
  "The link may still work.",
);

const regenerateInviteLink = catchFailedRequest(
  regenerateInviteLinkAction,
  "The link may or may not have changed.",
  "reload this page to see the one that works",
);

const getInviteLink = catchFailedRequest(
  getInviteLinkAction,
  "The join link could not be loaded.",
);

/**
 * Admin invite-link panel. The displayed token always comes from the
 * server-rendered `inviteToken` prop — every action here calls
 * `revalidatePath`, so Next refreshes this route's data once it resolves,
 * the same mechanism the enrollment/test actions on this page already rely
 * on (see `setEnrollmentsAction`).
 */
export function ShareInviteLink({
  courseId,
  inviteToken,
}: {
  courseId: string;
  inviteToken: string | null;
}) {
  const [getState, getAction, getPending] = useActionState<
    InviteLinkState | null,
    FormData
  >(getInviteLink, null);
  const [regenState, regenAction, regenPending] = useActionState<
    InviteLinkState | null,
    FormData
  >(regenerateInviteLink, null);
  const [disableState, disableAction, disablePending] = useActionState<
    InviteLinkState | null,
    FormData
  >(disableInviteLink, null);

  // Relative path only — deterministic on server and client, so hydration
  // never mismatches. The absolute URL is built on demand when copying.
  const joinPath = inviteToken ? buildJoinInviteHref(inviteToken) : null;
  const [copied, setCopied] = useState(false);

  return (
    <section
      aria-labelledby="join-link-heading"
      className="space-y-2.5 rounded-xl border bg-card p-4"
    >
      <h2 id="join-link-heading" className="text-[17px] font-semibold">
        Join link
      </h2>

      {joinPath ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border bg-muted px-2.5 py-2 text-[13px]">
              {joinPath}
            </code>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `${window.location.origin}${joinPath}`,
                  );
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {
                  // Clipboard write denied/unsupported — button stays "Copy"
                }
              }}
            >
              {copied ? "Copied!" : "Copy"}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={regenPending}
                >
                  {regenPending ? "Making a new link…" : "Make a new link"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Make a new link?</AlertDialogTitle>
                  <AlertDialogDescription>
                    The old link stops working.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <form action={regenAction}>
                  <input type="hidden" name="courseId" value={courseId} />
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction asChild>
                      <Button type="submit">Make a new link</Button>
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </form>
              </AlertDialogContent>
            </AlertDialog>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disablePending}
                >
                  {disablePending ? "Turning off…" : "Turn off link"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Turn off this link?</AlertDialogTitle>
                  <AlertDialogDescription>
                    It stops working for good. To let students join again, get a
                    new link.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <form action={disableAction}>
                  <input type="hidden" name="courseId" value={courseId} />
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction asChild>
                      <Button type="submit">Turn off</Button>
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </form>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Anyone with this link can ask to join.
          </p>
          {regenState &&
            !regenState.success &&
            (regenState.signedOut ? (
              <SignedOutMessage
                inline
                className="text-xs"
                message={regenState.message}
                signInHref="/admin/login"
              />
            ) : (
              <p role="alert" className="text-xs text-destructive">
                {regenState.message}
              </p>
            ))}
          {disableState &&
            !disableState.success &&
            (disableState.signedOut ? (
              <SignedOutMessage
                inline
                className="text-xs"
                message={disableState.message}
                signInHref="/admin/login"
              />
            ) : (
              <p role="alert" className="text-xs text-destructive">
                {disableState.message}
              </p>
            ))}
        </div>
      ) : (
        <form action={getAction}>
          <input type="hidden" name="courseId" value={courseId} />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={getPending}
          >
            {getPending ? "Getting link…" : "Get join link"}
          </Button>
        </form>
      )}

      {getState &&
        !getState.success &&
        (getState.signedOut ? (
          <SignedOutMessage
            inline
            className="text-xs"
            message={getState.message}
            signInHref="/admin/login"
          />
        ) : (
          <p role="alert" className="text-xs text-destructive">
            {getState.message}
          </p>
        ))}
    </section>
  );
}
