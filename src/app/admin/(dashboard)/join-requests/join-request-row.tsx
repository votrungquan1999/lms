import Link from "next/link";
import { Initials } from "src/components/initials";
import { buildCourseStudentsHref } from "../courses/[courseId]/href";
import { ApproveRejectButtons } from "./approve-reject-buttons";
import type { JoinRequestRow as JoinRequestRowModel } from "./join-request-page.type";

/**
 * One row of the join-request queue: who is asking, which course, and, on a
 * waiting request, the actions that turn it into an enrollment.
 */
export function JoinRequestRow({
  row,
  canAct,
}: {
  row: JoinRequestRowModel;
  canAct: boolean;
}) {
  return (
    <div
      data-testid={`join-request-row-${row.id}`}
      className="flex min-h-[72px] flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0"
    >
      <Initials name={row.studentName} />
      {/* The basis is the width the name keeps before the buttons wrap below it. */}
      <div className="min-w-0 flex-1 basis-44 wrap-anywhere">
        <p className="text-[15px] font-semibold">{row.studentName}</p>
        <p className="text-[13px] text-muted-foreground">
          @{row.studentUsername} wants to join{" "}
          <Link
            href={buildCourseStudentsHref(row.courseId)}
            className="underline underline-offset-2"
          >
            {row.courseTitle}
          </Link>
        </p>
      </div>
      {canAct && (
        <ApproveRejectButtons
          requestId={row.id}
          studentName={row.studentName}
          studentUsername={row.studentUsername}
        />
      )}
    </div>
  );
}
