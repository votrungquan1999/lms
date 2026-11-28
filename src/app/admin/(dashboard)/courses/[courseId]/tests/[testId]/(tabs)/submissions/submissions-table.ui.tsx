import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import type { SubmissionRow } from "src/lib/test-submissions-read";
import { buildStudentGradingHref } from "../../href";

/** Student | Status | Choice | Written & photo | Total | Students see | action; on a phone the columns stack under the name. */
const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 px-4 md:grid-cols-[minmax(0,1.4fr)_130px_90px_120px_70px_130px_104px] md:items-center";

/** Groups with more than this many enrolled students get a bar above their rows. */
export const GROUP_BAR_THRESHOLD = 10;

const BADGE: Record<
  SubmissionRow["status"],
  { label: string; variant: "warning" | "success" | "info" | "secondary" }
> = {
  waiting: { label: "Waiting", variant: "warning" },
  graded: { label: "Graded", variant: "success" },
  writing: { label: "Still writing", variant: "info" },
  notStarted: { label: "Not started", variant: "secondary" },
  submitted: { label: "Submitted", variant: "success" },
};

const GROUP_BAR_HINT: Partial<Record<SubmissionRow["status"], string>> = {
  waiting: "oldest submission first",
  graded: "oldest submission first",
};

/** A phone-only label above a cell, since the column titles are hidden there. */
function Cell({
  label,
  testId,
  children,
}: {
  label: string;
  testId: string;
  children: string;
}) {
  return (
    <div className="flex items-baseline gap-2 text-sm md:block">
      <span className="text-xs text-muted-foreground md:hidden">{label}</span>
      <span data-testid={testId}>{children}</span>
    </div>
  );
}

/** One student: name over username, status, score cells and the action. */
function SubmissionRowView({
  row,
  courseId,
  testId,
}: {
  row: SubmissionRow;
  courseId: string;
  testId: string;
}) {
  const badge = BADGE[row.status];
  return (
    <div
      data-testid={`submission-row-${row.studentId}`}
      className={`${ROW_GRID} min-h-[64px] border-b py-3 last:border-b-0 hover:bg-muted/30`}
    >
      <div className="min-w-0">
        <p className="font-semibold wrap-anywhere">{row.name}</p>
        <p className="text-[13px] text-muted-foreground wrap-anywhere">
          @{row.username}
        </p>
      </div>
      <div className="col-span-2 md:contents">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 md:block">
          <Badge variant={badge.variant}>{badge.label}</Badge>
          {row.note && (
            <p className="text-[13px] text-muted-foreground md:mt-1">
              {row.note}
            </p>
          )}
        </div>
        <Cell label="Choice" testId="cell-choice">
          {row.choice}
        </Cell>
        <Cell label="Written & photo" testId="cell-written">
          {row.handGraded}
        </Cell>
        <Cell label="Total" testId="cell-total">
          {row.total}
        </Cell>
        <Cell label="Students see" testId="cell-see">
          {row.studentsSee}
        </Cell>
      </div>
      <div className="col-start-2 row-start-1 justify-self-end md:col-auto md:row-auto">
        {row.action && (
          <Button
            asChild
            size="sm"
            variant={row.action === "grade" ? "default" : "outline"}
            className="min-w-[104px]"
          >
            <Link
              href={buildStudentGradingHref(courseId, testId, row.studentId)}
            >
              {row.action === "grade" ? "Grade" : "Review"}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The Submissions table: one row per enrolled student, in the order the read
 * gave. Rows arrive as preformatted strings, so this never formats a date.
 * @param rows - The rows to show.
 * @param enrolled - How many students are enrolled; decides whether group bars show.
 */
export function SubmissionsTable({
  rows,
  enrolled,
  courseId,
  testId,
}: {
  rows: SubmissionRow[];
  enrolled: number;
  courseId: string;
  testId: string;
}) {
  const showBars = enrolled > GROUP_BAR_THRESHOLD;
  const groups: { status: SubmissionRow["status"]; rows: SubmissionRow[] }[] =
    [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last.status === row.status) last.rows.push(row);
    else groups.push({ status: row.status, rows: [row] });
  }

  return (
    <section aria-labelledby="submissions-heading" className="space-y-3">
      <h2 id="submissions-heading" className="text-xl font-semibold">
        Students ({enrolled})
      </h2>
      <div className="rounded-xl border bg-card">
        <div
          aria-hidden="true"
          className={`${ROW_GRID} hidden h-10 rounded-t-xl border-b bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid`}
        >
          <span>Student</span>
          <span>Status</span>
          <span>Choice</span>
          <span>Written &amp; photo</span>
          <span>Total</span>
          <span>Students see</span>
          <span />
        </div>
        {groups.map((group) => (
          <div key={group.status}>
            {showBars && (
              <div className="flex items-baseline gap-2 border-b bg-muted/30 px-4 py-2 text-sm font-medium">
                <span>
                  {BADGE[group.status].label} · {group.rows.length}
                </span>
                {GROUP_BAR_HINT[group.status] && (
                  <span className="text-xs font-normal text-muted-foreground">
                    {GROUP_BAR_HINT[group.status]}
                  </span>
                )}
              </div>
            )}
            {group.rows.map((row) => (
              <SubmissionRowView
                key={row.studentId}
                row={row}
                courseId={courseId}
                testId={testId}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Single and multiple choice are graded on submit. Total shows once every
        written and photo answer has a grade. Students see = what the student
        can open right now.
      </p>
    </section>
  );
}
