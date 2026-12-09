import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import {
  type CourseRowGroup,
  PRACTICE_WORD,
  type StudentAction,
  type StudentWordTone,
} from "src/lib/student-status-words";
import { StatusBadge } from "../../_ui/status-badge.ui";
import { TimedTag } from "../../_ui/timed-tag.ui";
import { touchTarget } from "../../_ui/touch-target";
import { studentTestHref } from "../../href";

/** One test of the course as the page lists it. */
export interface CourseRowData {
  testId: string;
  courseId: string;
  title: string;
  /** "30 questions". */
  meta: string;
  timeLimitMinutes: number | null;
  isPractice: boolean;
  hasNoQuestions: boolean;
  label: string;
  tone: StudentWordTone;
  action: StudentAction;
  /** "91 / 100", "No grade" or "—". */
  score: string;
  group: CourseRowGroup | null;
}

/** Columns shared by the header and every row: title, status, score, action. */
export const ROW_COLUMNS = "md:grid-cols-[1fr_236px_88px_120px]";

/**
 * A test row: the title (the row's one link named by it), its tags and meta, the
 * status word, the score and the one action link.
 * @param row - The row's data.
 */
export function TestRow({ row }: { row: CourseRowData }) {
  const href = studentTestHref(row.courseId, row.testId);
  return (
    <li
      className={`grid min-h-18 items-center gap-x-4 gap-y-2 px-4 py-3 ${ROW_COLUMNS}`}
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={href}
            className={`inline-flex items-center font-medium wrap-anywhere hover:underline ${touchTarget}`}
          >
            {row.title}
          </Link>
          {row.timeLimitMinutes !== null && (
            <TimedTag minutes={row.timeLimitMinutes} />
          )}
          {/* A handed-in practice row already says Practice in its status badge */}
          {row.isPractice && row.label !== PRACTICE_WORD && (
            <Badge variant="outline">Practice</Badge>
          )}
          {row.hasNoQuestions && (
            <Badge variant="outline">No questions yet</Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{row.meta}</p>
      </div>
      <div>
        <StatusBadge label={row.label} tone={row.tone} />
      </div>
      {/* A bare "—" means nothing without the desktop Score column above it */}
      <p
        className={`text-sm ${row.score.includes("/") ? "font-semibold" : "text-muted-foreground"} ${row.score === "—" ? "hidden md:block" : ""}`}
      >
        {row.score}
      </p>
      <Button asChild className={`${touchTarget} w-full md:min-w-24`}>
        <Link href={href}>{row.action}</Link>
      </Button>
    </li>
  );
}

/** The column titles above the rows; the phone has no columns, so it hides them. */
export function TestsColumnHeader() {
  return (
    <div
      aria-hidden="true"
      data-testid="all-tests-header"
      className={`hidden gap-x-4 border-b bg-background px-4 py-2 text-xs font-medium text-muted-foreground uppercase md:sticky md:top-16 md:z-10 md:grid ${ROW_COLUMNS}`}
    >
      <span>Test</span>
      <span>Status</span>
      <span>Score</span>
      <span />
    </div>
  );
}
