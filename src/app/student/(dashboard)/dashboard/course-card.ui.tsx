import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { touchTarget } from "../_ui/touch-target";
import { studentCourseHref } from "../href";

/**
 * Home tile for one enrolled course: its title and how many tests it has and
 * how many are still to do. The title is the link and covers the whole card,
 * so the link's name is just the course title.
 * @param courseId - The course's id.
 * @param title - Course title.
 * @param testCount - Live tests in the course.
 * @param toDoCount - Tests the student still has to do.
 */
export function CourseCard({
  courseId,
  title,
  testCount,
  toDoCount,
}: {
  courseId: string;
  title: string;
  testCount: number;
  toDoCount: number;
}) {
  return (
    <div className="relative flex min-h-17 items-center gap-3 rounded-xl border bg-card p-4 transition-all focus-within:border-primary/40 hover:border-primary/40 hover:shadow-sm">
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-semibold text-primary"
      >
        {title.trim().charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={studentCourseHref(courseId)}
          className={`flex items-center font-medium after:absolute after:inset-0 ${touchTarget}`}
        >
          <span className="truncate">{title}</span>
        </Link>
        <p className="text-sm text-muted-foreground">
          {testCount} test{testCount === 1 ? "" : "s"} ·{" "}
          {toDoCount > 0 ? `${toDoCount} to do` : "nothing to do"}
        </p>
      </div>
      <ChevronRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    </div>
  );
}
