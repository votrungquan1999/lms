import Link from "next/link";
import { Badge } from "src/components/ui/badge";

/** One released result as a card. */
export interface RecentResultCardData {
  testId: string;
  courseId: string;
  title: string;
  courseTitle: string;
  score: number;
  /** An open redo sits over this result. */
  redoOpen: boolean;
}

/**
 * Heading row of the Recent results section: the title and, when there are
 * more results than cards, the link to the full list.
 * @param totalCount - Every released result the student has.
 * @param shownCount - How many cards the section shows.
 */
export function RecentResultsHeader({
  totalCount,
  shownCount,
}: {
  totalCount: number;
  shownCount: number;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-xl font-semibold">Recent results</h2>
      {totalCount > shownCount && (
        <Link
          href="/student/results"
          className="text-sm font-medium text-primary hover:underline"
        >
          See all {totalCount} ›
        </Link>
      )}
    </div>
  );
}

/**
 * A result card: title, whole-number score out of 100, the course and the
 * link to the test. A redo over the result shows beside the score.
 * @param result - The card's data.
 */
export function RecentResultCard({ result }: { result: RecentResultCardData }) {
  return (
    <Link
      href={`/student/courses/${result.courseId}/tests/${result.testId}`}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm"
    >
      <span className="truncate font-medium">{result.title}</span>
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-4xl font-semibold text-primary">
          {result.score}
        </span>
        <span className="text-muted-foreground">/ 100</span>
        {result.redoOpen && <Badge variant="warning">Redo requested</Badge>}
      </span>
      <span className="flex items-center justify-between gap-2 text-sm">
        <span className="truncate text-muted-foreground">
          {result.courseTitle}
        </span>
        <span className="shrink-0 font-medium text-primary">See result ›</span>
      </span>
    </Link>
  );
}
