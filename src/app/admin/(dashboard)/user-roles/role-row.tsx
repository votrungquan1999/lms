"use client";

import { useActionState } from "react";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { Role } from "src/lib/session";
import { grantAdminAction, revokeAdminAction } from "./actions";

/**
 * One user-roles row: server-rendered name/email (children), role badge and
 * grant/revoke button, plus a refused action's error as a full-width line
 * below. The owner's own row has its button disabled and explained by a note;
 * the self-demotion guard still refuses server-side, and the action's error
 * state lives client-side for every other refusal.
 */
export function RoleRow({
  userId,
  role,
  hasStudentProfile,
  isSelf,
  schoolNames,
  children,
}: {
  userId: string;
  role: Role;
  hasStudentProfile: boolean;
  isSelf: boolean;
  schoolNames: string[];
  children: React.ReactNode;
}) {
  const isAdmin = role === Role.Admin;
  const [state, formAction, isPending] = useActionState(
    isAdmin ? revokeAdminAction : grantAdminAction,
    null,
  );

  // A role decides first: an admin can always be revoked, profile or not.
  const showStudentSentence = !isAdmin && hasStudentProfile;

  const noteId = `self-note-${userId}`;

  const label = isAdmin
    ? isPending
      ? "Revoking..."
      : "Revoke admin"
    : isPending
      ? "Granting..."
      : "Make admin";

  return (
    <>
      <div className="flex min-h-[72px] items-center gap-3 px-4 py-3">
        {children}
        <div className="flex shrink-0 items-center gap-3">
          <Badge variant={isAdmin ? "default" : "secondary"}>
            {isAdmin
              ? ["Admin", schoolNames.join(", ")].filter(Boolean).join(" · ")
              : "Student"}
          </Badge>
          {/* Fixed width: the button's own label never shifts the badge. */}
          {showStudentSentence ? (
            <p className="w-32 shrink-0 text-xs text-muted-foreground">
              Student account · can't be an admin
            </p>
          ) : (
            <form action={formAction} className="w-32 shrink-0">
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
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        </div>
      )}
    </>
  );
}
