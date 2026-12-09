import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { Checkbox } from "src/components/ui/checkbox";
import type { SubmissionRow } from "src/lib/test-submissions-read";
import { buildStudentGradingHref } from "../../href";
import { ReleaseGradeButton } from "./release-grade-button";

/** The tick boxes of the rows and the header; absent when no student can be released one by one. */
export interface RowSelection {
  selected: ReadonlySet<string>;
  onToggle: (studentId: string) => void;
  allSelected: boolean | "indeterminate";
  onToggleAll: () => void;
  releasableCount: number;
}

/** [box] | Student | Status | Choice | Written & photo | Total | Students see | action (Release over Grade); on a phone the columns stack under the name. Written & photo is wide enough for its title to hold one line at 1280 px beside the tick box. */
function rowGrid(withBox: boolean): string {
  const base = "grid gap-x-4 gap-y-2 px-4 md:items-center";
  return withBox
    ? `${base} grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[auto_minmax(160px,1.4fr)_130px_76px_140px_60px_130px_104px]`
    : `${base} grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(160px,1.4fr)_130px_76px_140px_60px_130px_104px]`;
}

/** Groups with more than this many enrolled students get a bar above their rows. */
export const GROUP_BAR_THRESHOLD = 10;

const BADGE: Record<
  SubmissionRow["status"],
  { label: string; variant: "warning" | "success" | "info" | "secondary" }
> = {
  waiting: { label: "Waiting", variant: "warning" },
  graded: { label: "Graded", variant: "success" },
  writing: { label: "Still writing", variant: "info" },
  redoRequested: { label: "Redo requested", variant: "secondary" },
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
  selection,
  onReleased,
}: {
  row: SubmissionRow;
  courseId: string;
  testId: string;
  selection?: RowSelection;
  onReleased: (studentId: string) => void;
}) {
  const badge = BADGE[row.status];
  return (
    <div
      data-testid={`submission-row-${row.studentId}`}
      className={`${rowGrid(Boolean(selection))} min-h-[64px] border-b py-3 last:border-b-0 hover:bg-muted/30`}
    >
      {selection && (
        <Checkbox
          aria-label={`Select ${row.name}`}
          disabled={!row.releasable}
          checked={selection.selected.has(row.studentId)}
          onCheckedChange={() => selection.onToggle(row.studentId)}
        />
      )}
      <div className="min-w-0">
        <p className="font-semibold wrap-anywhere">{row.name}</p>
        <p className="text-[13px] text-muted-foreground wrap-anywhere">
          @{row.username}
        </p>
      </div>
      <div className={`${selection ? "col-span-3" : "col-span-2"} md:contents`}>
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
      <div
        className={`${selection ? "col-start-3" : "col-start-2"} row-start-1 flex flex-wrap items-center justify-end gap-2 md:col-auto md:row-auto md:flex-col md:items-stretch md:flex-nowrap`}
      >
        {row.releasable && row.status === "graded" && (
          <ReleaseGradeButton
            row={row}
            courseId={courseId}
            testId={testId}
            onReleased={onReleased}
          />
        )}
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

/** The column titles; hidden on a phone, where each cell carries its own label. The tick box stays in the accessibility tree, the titles do not. */
export function SubmissionsColumnHeader({
  selection,
}: {
  selection?: RowSelection;
}) {
  return (
    <div
      className={`${rowGrid(Boolean(selection))} hidden h-10 rounded-t-xl border-b bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid`}
    >
      {selection && (
        <Checkbox
          aria-label="Select all graded students"
          disabled={selection.releasableCount === 0}
          checked={selection.allSelected}
          onCheckedChange={selection.onToggleAll}
        />
      )}
      <span aria-hidden="true">Student</span>
      <span aria-hidden="true">Status</span>
      <span aria-hidden="true">Choice</span>
      <span aria-hidden="true">Written &amp; photo</span>
      <span aria-hidden="true">Total</span>
      <span aria-hidden="true">Students see</span>
      <span />
    </div>
  );
}

/**
 * The rows in the order given, one bar per status group when asked. Rows
 * arrive as preformatted strings, so this never formats a date.
 * @param rows - The rows to show.
 * @param showBars - Whether each status group gets a bar above its rows.
 * @param selection - The tick boxes, absent when no row can be ticked.
 * @param onReleased - Called with the student after that row's own Release button released them.
 */
export function SubmissionsRows({
  rows,
  showBars,
  courseId,
  testId,
  selection,
  onReleased,
}: {
  rows: SubmissionRow[];
  showBars: boolean;
  courseId: string;
  testId: string;
  selection?: RowSelection;
  onReleased: (studentId: string) => void;
}) {
  const groups: { status: SubmissionRow["status"]; rows: SubmissionRow[] }[] =
    [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (last && last.status === row.status) last.rows.push(row);
    else groups.push({ status: row.status, rows: [row] });
  }

  return groups.map((group) => (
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
          selection={selection}
          onReleased={onReleased}
        />
      ))}
    </div>
  ));
}
