"use client";

import {
  startTransition,
  useActionState,
  useId,
  useState,
  useTransition,
} from "react";
import { releaseTestAction } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions";
import {
  type AutoGradeSubmissionState,
  autoGradeSubmissionAction,
} from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/ai-grade-actions";
import { RegenerateWithAiDialog } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/regenerate-with-ai-dialog";
import { useMarkAiGradingRequest } from "src/app/admin/(dashboard)/grading/page-body/ai-grading-request.state";
import { ReleaseMode } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
import { RequestRedoDialog } from "src/app/admin/(dashboard)/grading/page-body/request-redo-dialog";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "src/components/ui/dropdown-menu";
import { catchFailedRequest } from "src/lib/failed-request";

const startAutoGrade = catchFailedRequest(
  autoGradeSubmissionAction,
  "AI grading may not have started.",
);

interface MoreMenuProps {
  testId: string;
  courseId: string;
  studentId: string;
  /** The student has no AI suggestions yet, so the first round is offered. */
  offerAutoGrade: boolean;
  /** The student is past Submitted with no AI suggestions: the first-round button stays, disabled. */
  autoGradeDone?: boolean;
  /** The student already has AI suggestions, so a new round over the whole submission is offered. */
  offerRegenerateAll: boolean;
  /** When the student's pending AI grading job started; null when none is pending. Locks the AI entries. */
  aiGradingStartedAt: Date | null;
  /** The student's name and whether her grade is already released to her alone; absent when it cannot be offered. */
  releaseTo?: { studentName: string; released: boolean };
  /** The test and student the redo dialog names; absent when a redo cannot be requested. */
  requestRedo?: {
    testTitle: string;
    student: { name: string; username: string };
    submittedAt: Date | null;
  };
}

/** The grade panel's student-level actions: the Grade with AI button, which is disabled with a reason once the student is graded, and the More menu of regenerate, release and redo, which is absent when none applies. */
export function MoreMenu({
  testId,
  courseId,
  studentId,
  offerAutoGrade,
  autoGradeDone = false,
  offerRegenerateAll,
  aiGradingStartedAt,
  releaseTo,
  requestRedo,
}: MoreMenuProps) {
  const [redoOpen, setRedoOpen] = useState(false);
  const [regenerateOpen, setRegenerateOpen] = useState(false);
  const [releasedNow, setReleasedNow] = useState(false);
  const [releaseError, setReleaseError] = useState<{
    message: string;
    signedOut: boolean;
  } | null>(null);
  const [releasing, startRelease] = useTransition();
  const alreadyGradedId = useId();
  const [state, formAction, autoGradePending] = useActionState<
    AutoGradeSubmissionState | null,
    FormData
  >(startAutoGrade, null);
  const markAiRequest = useMarkAiGradingRequest();

  function autoGrade() {
    const form = new FormData();
    form.set("testId", testId);
    form.set("courseId", courseId);
    form.set("studentId", studentId);
    startTransition(() => {
      markAiRequest();
      formAction(form);
    });
  }

  function releaseGrade() {
    const form = new FormData();
    form.set("testId", testId);
    form.set("courseId", courseId);
    form.set("mode", ReleaseMode.Chosen);
    form.append("studentId", studentId);
    setReleaseError(null);
    startRelease(async () => {
      const result = await catchFailedRequest(
        releaseTestAction,
        "The grade may not be released yet.",
      )(null, form);
      if (result.success) setReleasedNow(true);
      else
        setReleaseError({
          message: result.message,
          signedOut: result.signedOut === true,
        });
    });
  }

  const released = releaseTo?.released === true || releasedNow;

  const hasMenuItems = offerRegenerateAll || releaseTo || requestRedo;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-end gap-2">
        {autoGradeDone && (
          <>
            <span
              id={alreadyGradedId}
              className="text-xs text-muted-foreground"
            >
              Already graded
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled
              aria-describedby={alreadyGradedId}
            >
              Grade with AI
            </Button>
          </>
        )}
        {offerAutoGrade && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={aiGradingStartedAt !== null || autoGradePending}
            onClick={autoGrade}
          >
            Grade with AI
          </Button>
        )}
        {hasMenuItems && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline">
                More ▾
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              {offerRegenerateAll && (
                <DropdownMenuItem
                  disabled={aiGradingStartedAt !== null}
                  onSelect={() => setRegenerateOpen(true)}
                >
                  Regenerate all with AI…
                </DropdownMenuItem>
              )}
              {releaseTo &&
                (released ? (
                  <DropdownMenuItem disabled>
                    Released to {releaseTo.studentName}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    disabled={releasing}
                    onSelect={releaseGrade}
                  >
                    Release to {releaseTo.studentName}
                  </DropdownMenuItem>
                ))}
              {requestRedo && (
                <DropdownMenuItem onSelect={() => setRedoOpen(true)}>
                  Request redo…
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {/* Beside the menu, not inside an item, so it outlives the menu closing. */}
      <RegenerateWithAiDialog
        testId={testId}
        courseId={courseId}
        studentId={studentId}
        open={regenerateOpen}
        onOpenChange={setRegenerateOpen}
        disabled={aiGradingStartedAt !== null}
      />
      {requestRedo && (
        <RequestRedoDialog
          testId={testId}
          courseId={courseId}
          testTitle={requestRedo.testTitle}
          student={{ id: studentId, ...requestRedo.student }}
          submittedAt={requestRedo.submittedAt}
          open={redoOpen}
          onOpenChange={setRedoOpen}
        />
      )}
      {releaseError &&
        (releaseError.signedOut ? (
          <SignedOutMessage
            inline
            className="text-xs"
            message={releaseError.message}
            signInHref="/admin/login"
          />
        ) : (
          <p className="text-xs text-destructive">{releaseError.message}</p>
        ))}
      {state?.signedOut ? (
        <SignedOutMessage
          inline
          className="text-xs"
          message={state.message}
          signInHref="/admin/login"
        />
      ) : (
        state?.message && (
          <p
            className={`text-xs ${
              state.success ? "text-green-600" : "text-destructive"
            }`}
          >
            {state.message}
          </p>
        )
      )}
    </div>
  );
}
