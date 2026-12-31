"use client";

import { useActionState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { catchFailedRequest } from "src/lib/failed-request";
import {
  approveJoinRequestAction,
  type JoinRequestActionState,
  rejectJoinRequestAction,
} from "./actions";
import { useOnApproved } from "./approved-notice.state";

const rejectJoinRequest = catchFailedRequest(
  rejectJoinRequestAction,
  "The request may not be rejected yet.",
);

const approveJoinRequest = catchFailedRequest(
  approveJoinRequestAction,
  "The request may not be approved yet.",
);

/**
 * Approve/reject actions for one request. The caller decides when to show
 * them: the join-requests page only on waiting requests, the course Students
 * tab always. The server guard is the real boundary, so this surfaces its
 * refusal rather than predicting it.
 */
export function ApproveRejectButtons({
  requestId,
  studentName,
  studentUsername,
}: {
  requestId: string;
  studentName: string;
  studentUsername: string;
}) {
  // Each button is named after its student, with the @username so namesakes
  // differ; the aria-label keeps that name while the visible text is pending.
  const who = `${studentName} (@${studentUsername})`;
  const onApproved = useOnApproved();
  const [approveState, approveAction, isApproving] = useActionState(
    async (prevState: JoinRequestActionState | null, formData: FormData) => {
      const result = await approveJoinRequest(prevState, formData);
      // Reported from here, not an effect: the refresh can remove this row before an effect runs.
      if (result.success) onApproved(studentName);
      return result;
    },
    null,
  );
  const [rejectState, rejectAction, isRejecting] = useActionState(
    rejectJoinRequest,
    null,
  );

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <form action={approveAction}>
          <input type="hidden" name="requestId" value={requestId} />
          <Button
            type="submit"
            size="sm"
            className="w-24"
            aria-label={`Approve ${who}`}
            disabled={isApproving}
          >
            {isApproving ? "Approving..." : "Approve"}
          </Button>
        </form>
        <form action={rejectAction}>
          <input type="hidden" name="requestId" value={requestId} />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            className="w-24"
            aria-label={`Reject ${who}`}
            disabled={isRejecting}
          >
            {isRejecting ? "Rejecting..." : "Reject"}
          </Button>
        </form>
      </div>
      {approveState &&
        !approveState.success &&
        (approveState.signedOut ? (
          <SignedOutMessage
            inline
            className="text-xs"
            message={approveState.message}
            signInHref="/admin/login"
          />
        ) : (
          <p role="alert" className="text-xs text-destructive">
            {approveState.message}
          </p>
        ))}
      {rejectState &&
        !rejectState.success &&
        (rejectState.signedOut ? (
          <SignedOutMessage
            inline
            className="text-xs"
            message={rejectState.message}
            signInHref="/admin/login"
          />
        ) : (
          <p role="alert" className="text-xs text-destructive">
            {rejectState.message}
          </p>
        ))}
    </div>
  );
}
