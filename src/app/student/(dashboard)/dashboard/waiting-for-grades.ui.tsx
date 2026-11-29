import { Clock } from "lucide-react";
import Link from "next/link";

/** One handed-in test whose grades are not visible yet. */
export interface WaitingRowData {
  testId: string;
  courseId: string;
  title: string;
  courseTitle: string;
  /** "today", "yesterday" or "3 days ago". */
  submittedWhen: string;
}

/**
 * A quiet, compact row for a test waiting for grades: it never shows a score
 * or says the test was graded, because the grade is not visible yet.
 * @param row - The row's data.
 */
export function WaitingRow({ row }: { row: WaitingRowData }) {
  return (
    <li>
      <Link
        href={`/student/courses/${row.courseId}/tests/${row.testId}`}
        className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-4 py-2 text-muted-foreground hover:bg-muted/50"
      >
        <Clock aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-foreground">
            {row.title}
          </span>
          <span className="block truncate text-sm">
            {row.courseTitle} · submitted {row.submittedWhen}
          </span>
        </span>
        <span className="shrink-0 text-sm">Submitted — waiting for grades</span>
      </Link>
    </li>
  );
}

/**
 * The Waiting for grades list.
 * @param children - The waiting rows.
 */
export function WaitingList({ children }: { children: React.ReactNode }) {
  return <ul className="space-y-2">{children}</ul>;
}
