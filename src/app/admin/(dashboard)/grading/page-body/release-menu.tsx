"use client";

import { startTransition, useActionState, useState } from "react";
import {
  type ReleaseCorrectAnswersState,
  releaseCorrectAnswersAction,
} from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions";
import {
  catchFailedRequest,
  type FailedRequestReply,
} from "src/lib/failed-request";
import {
  GradeReleaseKind,
  type GradeReleaseState,
  gradeReleaseText,
} from "src/lib/release-state";
import { ReleaseDialog } from "./release-dialog";
import type { ReleaseStudentCounts } from "./release-dialog.ui";
import {
  ReleaseChipTone,
  type ReleaseMenuEntry,
  ReleaseMenuView,
} from "./release-menu.ui";
import type { ReleaseStudent } from "./release-students";

const releaseCorrectAnswers = catchFailedRequest(
  releaseCorrectAnswersAction,
  "The correct answers may not be released yet.",
);

interface ReleaseMenuProps {
  testId: string;
  courseId: string;
  testTitle: string;
  counts: ReleaseStudentCounts;
  students: ReleaseStudent[];
  choiceQuestionCount: number;
  state: GradeReleaseState;
  offerGrades: boolean;
  offerCorrectAnswers: boolean;
}

const CHIP_TONES: Record<GradeReleaseKind, ReleaseChipTone> = {
  [GradeReleaseKind.NotReleased]: ReleaseChipTone.Secondary,
  [GradeReleaseKind.ReleasedToSome]: ReleaseChipTone.Warning,
  [GradeReleaseKind.Released]: ReleaseChipTone.Success,
  [GradeReleaseKind.ShownOnSubmit]: ReleaseChipTone.Info,
};

/** The grading top bar's Release ▾: the test's release state and what is left to release. */
export function ReleaseMenu({
  testId,
  courseId,
  testTitle,
  counts,
  students,
  choiceQuestionCount,
  state,
  offerGrades,
  offerCorrectAnswers,
}: ReleaseMenuProps) {
  // The dialog and the action live here, outside the menu content, so they outlive the menu closing.
  const [dialogOpen, setDialogOpen] = useState(false);
  const [answersState, releaseAnswers] = useActionState<
    ReleaseCorrectAnswersState | FailedRequestReply | null,
    FormData
  >((_previous, formData) => releaseCorrectAnswers(null, formData), null);

  function post(action: (form: FormData) => void) {
    const form = new FormData();
    form.set("testId", testId);
    form.set("courseId", courseId);
    startTransition(() => action(form));
  }

  const entries: ReleaseMenuEntry[] = [];
  if (offerGrades) {
    entries.push({
      label: "Release grades…",
      description: "Students see their grades",
      onSelect: () => setDialogOpen(true),
    });
  }
  if (offerCorrectAnswers) {
    entries.push({
      label: "Release correct answers",
      description: "Students see the right answer to each question",
      onSelect: () => post(releaseAnswers),
    });
  }

  const note =
    state.kind === GradeReleaseKind.Released
      ? {
          title: "Grades released for the whole test",
          description: "Students graded later see theirs right away.",
        }
      : null;

  const failed = answersState && !answersState.success ? answersState : null;
  return (
    <>
      <ReleaseMenuView
        stateText={gradeReleaseText(state)}
        tone={CHIP_TONES[state.kind]}
        entries={entries}
        note={note}
        error={failed?.message ?? null}
        errorSignedOut={failed?.signedOut}
      />
      <ReleaseDialog
        testId={testId}
        courseId={courseId}
        testTitle={testTitle}
        counts={counts}
        students={students}
        offerCorrectAnswers={offerCorrectAnswers}
        choiceQuestionCount={choiceQuestionCount}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />
    </>
  );
}
