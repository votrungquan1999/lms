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
import { Button } from "src/components/ui/button";
import { CardContent, CardHeader } from "src/components/ui/card";
import { catchFailedRequest } from "src/lib/failed-request";
import { removeSchoolAdminAction } from "../actions";

const removeSchoolAdmin = catchFailedRequest(
  removeSchoolAdminAction,
  "The admin may not have been removed.",
);

/**
 * One school-admin row: server-rendered name/email (children) plus a
 * remove button behind a confirm. The role itself is untouched by removal — only
 * user-roles' revoke takes the role away.
 */
export function SchoolAdminRow({
  schoolId,
  schoolName,
  userId,
  email,
  children,
}: {
  schoolId: string;
  schoolName: string;
  userId: string;
  email: string;
  children: React.ReactNode;
}) {
  const [state, formAction, isPending] = useActionState(
    removeSchoolAdmin,
    null,
  );

  return (
    <>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-y-3">
        {children}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending}
            >
              {isPending ? "Removing..." : "Remove from this school"}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">
                Remove {email} from {schoolName}?
              </AlertDialogTitle>
              <AlertDialogDescription className="wrap-anywhere">
                They lose access to {schoolName} only.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <form action={formAction}>
              <input type="hidden" name="schoolId" value={schoolId} />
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
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </form>
          </AlertDialogContent>
        </AlertDialog>
      </CardHeader>
      {state && !state.success && (
        <CardContent>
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
        </CardContent>
      )}
    </>
  );
}
