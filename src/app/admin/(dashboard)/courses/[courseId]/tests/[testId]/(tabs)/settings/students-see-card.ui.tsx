import type { Test } from "src/lib/test-service";
import {
  correctAnswersState,
  gradesState,
  releaseControl,
} from "../release-wording";

function Row({ label, text }: { label: string; text: string }) {
  return (
    <li
      aria-label={label}
      className="flex min-h-9 flex-wrap items-center justify-between gap-2"
    >
      <span className="text-sm font-medium">{label}</span>
      <span className="text-sm text-muted-foreground">{text}</span>
    </li>
  );
}

/** The sentence under the rows that says what is still hidden from students; none once everything is out. */
function releaseSentence(
  control: ReturnType<typeof releaseControl>,
  test: Test,
): string | null {
  if (control === "grades") {
    return "Release the whole test or chosen students when grading is done.";
  }
  if (control === "correctAnswers") {
    return test.showGradeAfterSubmit
      ? "Students already see their grade when they hand in. Correct answers stay hidden until you release them."
      : "Grades are out. Correct answers stay hidden until you release them.";
  }
  return null;
}

/** What students can see of this test's grades and correct answers; the release buttons live in the test header. */
export function StudentsSeeCard({
  test,
  counts,
}: {
  test: Test;
  counts: { releasedTo: number; fullyGraded: number };
}) {
  const control = releaseControl(test, counts);
  const sentence = releaseSentence(control, test);
  return (
    <section
      aria-labelledby="students-see-heading"
      className="space-y-3 rounded-xl border bg-card p-5"
    >
      <h2 id="students-see-heading" className="text-lg font-semibold">
        What students can see
      </h2>
      <ul className="space-y-1">
        <Row label="Grades" text={gradesState(test, counts).text} />
        <Row label="Correct answers" text={correctAnswersState(test).text} />
      </ul>
      {sentence && <p className="text-sm text-muted-foreground">{sentence}</p>}
    </section>
  );
}
