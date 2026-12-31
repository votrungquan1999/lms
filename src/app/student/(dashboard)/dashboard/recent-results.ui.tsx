import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { StudentOrigin, studentResultsHref, studentTestHref } from "../href";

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
 * Heading row of the Recent results section: the title and, on a wider
 * screen, the link to the full list when there are more results than cards.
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
          href={studentResultsHref()}
          className="hidden text-sm font-medium text-primary hover:underline md:inline"
        >
          See all {totalCount} ›
        </Link>
      )}
    </div>
  );
}

/**
 * The phone's link to the full list: a full-width row at the bottom of the
 * results card, shown only when there are more results than cards.
 * @param totalCount - Every released result the student has.
 * @param shownCount - How many cards the section shows.
 */
export function RecentResultsSeeAllRow({
  totalCount,
  shownCount,
}: {
  totalCount: number;
  shownCount: number;
}) {
  if (totalCount <= shownCount) return null;
  return (
    <Link
      href={studentResultsHref()}
      className="flex min-h-12 items-center justify-center text-sm font-medium text-primary md:hidden"
    >
      See all {totalCount} results ›
    </Link>
  );
}

/**
 * A result: title, whole-number score out of 100, the course and the link to
 * the test, with a redo over the result beside the score. A card of its own
 * on a wider screen; on a phone the featured (newest) result is drawn large
 * with a full-width "See your result" bar and the others are compact rows.
 * @param result - The result's data.
 * @param featured - The newest result, drawn larger on a phone.
 */
export function RecentResultCard({
  result,
  featured = false,
}: {
  result: RecentResultCardData;
  featured?: boolean;
}) {
  return (
    <Link
      href={studentTestHref(result.courseId, result.testId, StudentOrigin.Home)}
      className={`transition-all md:flex md:flex-col md:gap-3 md:rounded-xl md:border md:bg-card md:p-4 md:hover:border-primary/40 md:hover:shadow-sm ${
        featured
          ? "flex flex-col gap-3 p-4"
          : "grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 [grid-template-areas:'score_title_chevron'_'score_course_chevron'] md:items-stretch"
      }`}
    >
      <span
        className={`font-medium wrap-anywhere md:truncate ${featured ? "" : "[grid-area:title]"}`}
      >
        {result.title}
      </span>
      <span
        className={`flex gap-x-2 gap-y-1 md:flex-row md:flex-wrap md:items-baseline ${
          featured
            ? "flex-wrap items-baseline"
            : "flex-col items-start [grid-area:score]"
        }`}
      >
        <span className="inline-flex items-baseline gap-x-2 whitespace-nowrap">
          <span
            className={`font-semibold text-primary md:text-4xl ${featured ? "text-4xl" : "text-lg"}`}
          >
            {result.score}
          </span>
          <span className="text-muted-foreground">/ 100</span>
        </span>
        {result.redoOpen && <Badge variant="warning">Redo requested</Badge>}
      </span>
      <span
        className={`flex min-w-0 items-center gap-2 text-sm md:justify-between ${featured ? "" : "[grid-area:course]"}`}
      >
        <span className="truncate text-muted-foreground">
          {result.courseTitle}
        </span>
        {featured && !result.redoOpen && (
          <span className="shrink-0 text-muted-foreground md:hidden">
            · Graded
          </span>
        )}
        <span className="hidden shrink-0 font-medium text-primary md:inline">
          See result ›
        </span>
      </span>
      {featured ? (
        <span className="flex min-h-12 items-center justify-center rounded-lg bg-primary font-medium text-primary-foreground md:hidden">
          See your result
        </span>
      ) : (
        <ChevronRight
          aria-hidden
          className="size-4 text-muted-foreground [grid-area:chevron] md:hidden"
        />
      )}
    </Link>
  );
}
