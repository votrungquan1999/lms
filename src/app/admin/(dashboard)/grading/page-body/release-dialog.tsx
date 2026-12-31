"use client";

import { useState, useTransition } from "react";
import { releaseTestAction } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions";
import { catchFailedRequest } from "src/lib/failed-request";
import { ReleaseMode } from "./grading-page-body.type";
import {
  ReleaseDialogView,
  type ReleaseStudentCounts,
} from "./release-dialog.ui";
import { type ReleaseStudent, ReleaseStudentStatus } from "./release-students";

interface ReleaseDialogProps {
  testId: string;
  courseId: string;
  testTitle: string;
  counts: ReleaseStudentCounts;
  students: ReleaseStudent[];
  offerCorrectAnswers: boolean;
  choiceQuestionCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The mode the dialog opens in and returns to after closing. */
  initialMode?: ReleaseMode;
  /** Students ticked on opening; ones the roster does not list as Graded are dropped. */
  initialChosenIds?: ReadonlySet<string>;
  /** Called once a release went through, with the mode used and how many students it reached. */
  onReleased?: (result: { mode: ReleaseMode; count: number }) => void;
}

/** The pre-ticked students who can still be released: the roster lists them as Graded. */
function releasableIds(
  ids: ReadonlySet<string>,
  students: ReleaseStudent[],
): Set<string> {
  const graded = new Set(
    students
      .filter((student) => student.status === ReleaseStudentStatus.Graded)
      .map((student) => student.id),
  );
  return new Set([...ids].filter((id) => graded.has(id)));
}

/** The release dialog: opened from wherever a test's grades can be released, owning nothing but its own form. */
export function ReleaseDialog({
  testId,
  courseId,
  testTitle,
  counts,
  students,
  offerCorrectAnswers,
  choiceQuestionCount,
  open,
  onOpenChange,
  initialMode = ReleaseMode.Whole,
  initialChosenIds = new Set<string>(),
  onReleased,
}: ReleaseDialogProps) {
  const [mode, setMode] = useState<ReleaseMode>(initialMode);
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(() =>
    releasableIds(initialChosenIds, students),
  );
  const [alsoCorrectAnswers, setAlsoCorrectAnswers] = useState(false);
  const [error, setError] = useState<{
    message: string;
    signedOut: boolean;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  // The dialog stays mounted, so closing puts the mode and ticks back to their opening values and drops the last failure.
  function changeOpen(next: boolean) {
    if (!next) {
      setMode(initialMode);
      setChosenIds(releasableIds(initialChosenIds, students));
      setAlsoCorrectAnswers(false);
      setError(null);
    }
    onOpenChange(next);
  }

  function toggleChosen(studentId: string, checked: boolean) {
    setChosenIds((current) => {
      const next = new Set(current);
      if (checked) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  }

  function release() {
    const form = new FormData();
    form.set("testId", testId);
    form.set("courseId", courseId);
    form.set("mode", mode);
    if (mode === ReleaseMode.Chosen) {
      for (const id of chosenIds) form.append("studentId", id);
    }
    if (offerCorrectAnswers && alsoCorrectAnswers) {
      form.set("alsoCorrectAnswers", "true");
    }
    setError(null);
    startTransition(async () => {
      const result = await catchFailedRequest(
        releaseTestAction,
        "The grades may not be released yet.",
      )(null, form);
      if (result.success) {
        // Whole-test mode reaches every student graded now, not the ticks.
        onReleased?.({
          mode,
          count: mode === ReleaseMode.Chosen ? chosenIds.size : counts.graded,
        });
        changeOpen(false);
      } else
        setError({
          message: result.message,
          signedOut: result.signedOut === true,
        });
    });
  }

  return (
    <ReleaseDialogView
      open={open}
      onOpenChange={changeOpen}
      testTitle={testTitle}
      counts={counts}
      students={students}
      offerCorrectAnswers={offerCorrectAnswers}
      choiceQuestionCount={choiceQuestionCount}
      chosenIds={chosenIds}
      onChosenChange={toggleChosen}
      onSelectAllGraded={(ids) => setChosenIds(new Set(ids))}
      mode={mode}
      onModeChange={setMode}
      alsoCorrectAnswers={alsoCorrectAnswers}
      onAlsoCorrectAnswersChange={setAlsoCorrectAnswers}
      pending={pending}
      error={error?.message ?? null}
      errorSignedOut={error?.signedOut}
      onSubmit={release}
    />
  );
}
