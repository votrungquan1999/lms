import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { StudentWordTone } from "src/lib/student-status-words";

/** One test still to do, as the home lists it. */
export interface ToDoRowData {
  testId: string;
  courseId: string;
  title: string;
  courseTitle: string;
  questionCount: number;
  timeLimitMinutes: number | null;
  isPractice: boolean;
  label: string;
  tone: StudentWordTone;
  action: string;
}

/**
 * A To do row: title with its tags, the course and question count, the status
 * word and the one button that opens the test.
 * @param row - The row's data.
 */
export function ToDoRow({ row }: { row: ToDoRowData }) {
  return (
    <li className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{row.title}</span>
          {row.timeLimitMinutes !== null && (
            <Badge variant="outline">Timed {row.timeLimitMinutes} min</Badge>
          )}
          {row.isPractice && <Badge variant="outline">Practice</Badge>}
        </div>
        <p className="truncate text-sm text-muted-foreground">
          {row.courseTitle} · {row.questionCount} question
          {row.questionCount === 1 ? "" : "s"}
        </p>
      </div>
      <Badge variant={row.tone === StudentWordTone.Blue ? "info" : "secondary"}>
        {row.label}
      </Badge>
      <Button asChild variant="default" className="min-w-24">
        <Link href={`/student/courses/${row.courseId}/tests/${row.testId}`}>
          {row.action}
        </Link>
      </Button>
    </li>
  );
}
