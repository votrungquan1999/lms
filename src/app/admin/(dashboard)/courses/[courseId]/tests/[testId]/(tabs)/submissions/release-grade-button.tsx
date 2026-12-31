"use client";

import { useState, useTransition } from "react";
import { releaseTestAction } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions";
import { ReleaseMode } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { catchFailedRequest } from "src/lib/failed-request";
import type { SubmissionRow } from "src/lib/test-submissions-read";

/** Releases one graded student's grade alone, never the correct answers, so it asks nothing first. */
export function ReleaseGradeButton({
  row,
  courseId,
  testId,
  onReleased,
}: {
  row: SubmissionRow;
  courseId: string;
  testId: string;
  onReleased: (studentId: string) => void;
}) {
  const [pending, startRelease] = useTransition();
  const [error, setError] = useState<{
    message: string;
    signedOut: boolean;
  } | null>(null);

  function release() {
    const form = new FormData();
    form.set("testId", testId);
    form.set("courseId", courseId);
    form.set("mode", ReleaseMode.Chosen);
    form.append("studentId", row.studentId);
    setError(null);
    startRelease(async () => {
      const result = await catchFailedRequest(
        releaseTestAction,
        "The grade may not be released yet.",
      )(null, form);
      if (result.success) onReleased(row.studentId);
      else
        setError({
          message: result.message,
          signedOut: result.signedOut === true,
        });
    });
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        aria-label={`Release grade to ${row.name}`}
        onClick={release}
      >
        Release
      </Button>
      {error &&
        (error.signedOut ? (
          <SignedOutMessage
            inline
            className="basis-full text-right text-xs"
            message={error.message}
            signInHref="/admin/login"
          />
        ) : (
          <p className="basis-full text-right text-xs text-destructive">
            {error.message}
          </p>
        ))}
    </>
  );
}
