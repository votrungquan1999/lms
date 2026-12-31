"use client";

import { useActionState } from "react";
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
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { catchFailedRequest } from "src/lib/failed-request";
import { Role } from "src/lib/session";
import { grantAdminAction, revokeAdminAction } from "./actions";

const revokeAdmin = catchFailedRequest(
  revokeAdminAction,
  "They may still be an admin.",
);

const grantAdmin = catchFailedRequest(
  grantAdminAction,
  "They may not be an admin yet.",
);

/**
 * One user-roles row: server-rendered name/email (children), role badge and
 * grant/revoke button, plus a refused action's error as a full-width line
 * below. The owner's own row has its button disabled and explained by a note;
 * the self-demotion guard still refuses server-side, and the action's error
 * state lives client-side for every other refusal.
 */
export function RoleRow({
  userId,
  email,
  role,
  hasStudentProfile,
  isSelf,
  schoolNames,
  children,
}: {
  userId: string;
  email: string;
  role: Role;
  hasStudentProfile: boolean;
  isSelf: boolean;
  schoolNames: string[];
  children: React.ReactNode;
}) {
  const isAdmin = role === Role.Admin;
  const [state, formAction, isPending] = useActionState(
    isAdmin ? revokeAdmin : grantAdmin,
    null,
  );

  // A role decides first: an admin can always be revoked, profile or not.
  const showStudentSentence = !isAdmin && hasStudentProfile;

  const noteId = `self-note-${userId}`;

  const label = isAdmin
    ? isPending
      ? "Revoking..."
      : "Revoke admin (all schools)"
    : isPending
      ? "Granting..."
      : "Make admin";

  return (
    <>
      {/* Phone: the role and its button sit under the account, lined up with the name. */}
      <div className="flex min-h-[72px] flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3 md:min-w-60 md:flex-1">
          {children}
        </div>
        <div className="flex flex-col items-start gap-2 pl-[52px] md:min-w-0 md:flex-row md:items-center md:gap-3 md:pl-0">
          <Badge
            variant={isAdmin ? "default" : "secondary"}
            // Several school names wrap inside the badge instead of pushing the account and the button out.
            className="h-auto max-w-full shrink rounded-xl whitespace-normal"
          >
            {isAdmin
              ? ["Admin", schoolNames.join(", ")].filter(Boolean).join(" · ")
              : "Student"}
          </Badge>
          {/* Fixed width: the button's own label never shifts the badge. */}
          {showStudentSentence ? (
            <p className="w-52 shrink-0 text-xs text-muted-foreground">
              Student account · can't be an admin
            </p>
          ) : (
            <div className="w-52 shrink-0">
              {isAdmin ? (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending || isSelf}
                      aria-describedby={isSelf ? noteId : undefined}
                      className="w-full"
                    >
                      {label}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="wrap-anywhere">
                        Revoke admin for {email}?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        {schoolNames.length > 0
                          ? `They lose admin access to all their schools: ${schoolNames.join(", ")}.`
                          : "They lose admin access to all their schools."}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <form action={formAction}>
                      <input type="hidden" name="userId" value={userId} />
                      <AlertDialogFooter>
                        <AlertDialogCancel disabled={isPending}>
                          Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                          type="submit"
                          variant="destructive"
                          disabled={isPending}
                        >
                          Revoke admin
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </form>
                  </AlertDialogContent>
                </AlertDialog>
              ) : (
                <form action={formAction}>
                  <input type="hidden" name="userId" value={userId} />
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={isPending || isSelf}
                    aria-describedby={isSelf ? noteId : undefined}
                    className="w-full"
                  >
                    {label}
                  </Button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
      {/* Both lines start under the name: px-4 + avatar (size-10) + gap-3. */}
      {isSelf && (
        <div className="pr-4 pb-3 pl-[68px]">
          <p id={noteId} className="text-xs text-muted-foreground">
            You cannot remove your own administrator access.
          </p>
        </div>
      )}
      {state && !state.success && (
        <div className="pr-4 pb-3 pl-[68px]">
          {state.signedOut ? (
            <SignedOutMessage
              inline
              message={state.message}
              signInHref="/admin/login"
            />
          ) : (
            <p role="alert" className="text-sm text-destructive">
              {state.message}
            </p>
          )}
        </div>
      )}
    </>
  );
}
