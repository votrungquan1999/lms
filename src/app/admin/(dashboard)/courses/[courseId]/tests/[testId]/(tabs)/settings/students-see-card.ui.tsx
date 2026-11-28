import type { Test } from "src/lib/test-service";
import { ReleaseButton } from "../release-button";
import {
  correctAnswersState,
  gradesState,
  type ReleaseState,
} from "../release-wording";

function Row({
  label,
  state,
  kind,
  courseId,
  testId,
}: {
  label: string;
  state: ReleaseState;
  kind: "grades" | "correctAnswers";
  courseId: string;
  testId: string;
}) {
  return (
    <li
      aria-label={label}
      className="flex min-h-9 flex-wrap items-center justify-between gap-2"
    >
      <span className="text-sm font-medium">{label}</span>
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        {state.text}
        {state.canRelease && (
          <ReleaseButton kind={kind} courseId={courseId} testId={testId} />
        )}
      </span>
    </li>
  );
}

/** What students can see of this test's grades and correct answers, with a Release… button while one is still hidden. */
export function StudentsSeeCard({
  test,
  courseId,
  testId,
}: {
  test: Test;
  courseId: string;
  testId: string;
}) {
  return (
    <section
      aria-labelledby="students-see-heading"
      className="space-y-3 rounded-xl border bg-card p-5"
    >
      <h2 id="students-see-heading" className="text-lg font-semibold">
        What students can see
      </h2>
      <ul className="space-y-1">
        <Row
          label="Grades"
          state={gradesState(test)}
          kind="grades"
          courseId={courseId}
          testId={testId}
        />
        <Row
          label="Correct answers"
          state={correctAnswersState(test)}
          kind="correctAnswers"
          courseId={courseId}
          testId={testId}
        />
      </ul>
    </section>
  );
}
