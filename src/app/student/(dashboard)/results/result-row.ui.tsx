import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { StudentOrigin, studentDashboardHref, studentTestHref } from "../href";

/** One released result as a row of the All results list. */
export interface ResultRowData {
  testId: string;
  courseId: string;
  title: string;
  courseTitle: string;
  score: number;
  /** An open redo sits over this result. */
  redoOpen: boolean;
}

/**
 * A result row: whole-number score out of 100, test name, course and the
 * link to the test. A redo over the result shows beside the score. On a phone
 * the test name runs full width on a line of its own, over the score.
 * @param row - The row's data.
 */
export function ResultRow({ row }: { row: ResultRowData }) {
  return (
    <li>
      <Link
        href={studentTestHref(row.courseId, row.testId, StudentOrigin.Results)}
        className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-muted/50"
      >
        <span className="flex w-28 shrink-0 flex-wrap items-baseline gap-x-1.5">
          <span className="text-2xl font-semibold text-primary">
            {row.score}
          </span>
          <span className="text-sm text-muted-foreground">/ 100</span>
        </span>
        <span className="min-w-0 max-md:order-first max-md:basis-full md:flex-1">
          <span className="block font-medium wrap-anywhere md:truncate">
            {row.title}
          </span>
          <span className="block truncate text-sm text-muted-foreground">
            {row.courseTitle}
          </span>
        </span>
        {row.redoOpen && <Badge variant="warning">Redo requested</Badge>}
        <span className="ml-auto shrink-0 text-sm font-medium text-primary">
          See result ›
        </span>
      </Link>
    </li>
  );
}

/**
 * The list card that holds the result rows.
 * @param children - The result rows.
 */
export function ResultList({ children }: { children: React.ReactNode }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {children}
    </ul>
  );
}

/**
 * The phone's back step to My courses, shown instead of the breadcrumb below
 * the medium breakpoint.
 */
export function PhoneBackLink() {
  return (
    <Link
      href={studentDashboardHref()}
      className="inline-flex min-h-11 items-center text-sm font-medium text-primary md:hidden"
    >
      ‹ My courses
    </Link>
  );
}
