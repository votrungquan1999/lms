"use client";

import { useState, useTransition } from "react";
import { requestRedoAction } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "src/components/ui/dialog";
import { catchFailedRequest } from "src/lib/failed-request";

const sendRedoRequest = catchFailedRequest(
  requestRedoAction,
  "The redo may not have been requested.",
);

interface RequestRedoDialogProps {
  testId: string;
  courseId: string;
  testTitle: string;
  student: { id: string; name: string; username: string };
  /** When she handed in; null when not known. */
  submittedAt: Date | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Confirms a redo request: nothing is written until the teacher presses Request redo. */
export function RequestRedoDialog({
  testId,
  courseId,
  testTitle,
  student,
  submittedAt,
  open,
  onOpenChange,
}: RequestRedoDialogProps) {
  const [error, setError] = useState<{
    message: string;
    signedOut: boolean;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  function changeOpen(next: boolean) {
    if (!next) setError(null);
    onOpenChange(next);
  }

  function requestRedo() {
    const form = new FormData();
    form.set("testId", testId);
    form.set("courseId", courseId);
    form.set("studentId", student.id);
    setError(null);
    startTransition(async () => {
      const result = await sendRedoRequest(null, form);
      if (result.success) changeOpen(false);
      else
        setError({
          message: result.message,
          signedOut: result.signedOut === true,
        });
    });
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Ask {student.name} to redo {testTitle}?
          </DialogTitle>
          <DialogDescription>
            <bdi>{student.name}</bdi> @{student.username}
            {submittedAt &&
              ` · submitted ${submittedAt.toLocaleString("en-US", {
                dateStyle: "medium",
                timeStyle: "short",
              })}`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>
            They can change their answers and hand the test in again. Your
            grades stay until you grade again.
          </p>
          {error &&
            (error.signedOut ? (
              <SignedOutMessage
                inline
                className=""
                message={error.message}
                signInHref="/admin/login"
              />
            ) : (
              <p className="text-destructive">{error.message}</p>
            ))}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => changeOpen(false)}
          >
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={requestRedo}>
            {pending ? "Requesting…" : "Request redo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
