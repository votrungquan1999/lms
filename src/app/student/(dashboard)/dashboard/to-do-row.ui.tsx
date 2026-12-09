import Link from "next/link";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import {
  type StudentAction,
  StudentWordTone,
} from "src/lib/student-status-words";
import { TimedTag } from "../_ui/timed-tag.ui";
import { touchTarget } from "../_ui/touch-target";
import { StudentOrigin, studentTestHref } from "../href";

const TONE_VARIANT = {
  [StudentWordTone.Grey]: "secondary",
  [StudentWordTone.Blue]: "info",
  [StudentWordTone.Amber]: "warning",
  [StudentWordTone.Green]: "success",
} as const;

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
  /** False for a plain to-do row: the To do heading already says it. */
  showPill: boolean;
  tone: StudentWordTone;
  action: StudentAction;
}

/**
 * A To do row: title with its tags, the course and question count, the status
 * word and the one button that opens the test. On a phone the button shares
 * the title's line and the course and status run full width under them.
 * @param row - The row's data.
 */
export function ToDoRow({ row }: { row: ToDoRowData }) {
  return (
    <li
      className={`grid min-h-16 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-4 gap-y-1 px-4 py-3 ${
        row.showPill
          ? "[grid-template-areas:'title_action'_'meta_meta'_'status_status']"
          : "[grid-template-areas:'title_action'_'meta_meta']"
      } md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-y-0.5 md:[grid-template-areas:'title_status_action'_'meta_status_action']`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 [grid-area:title]">
        <span className="font-medium wrap-anywhere md:truncate">
          {row.title}
        </span>
        {row.timeLimitMinutes !== null && (
          <TimedTag minutes={row.timeLimitMinutes} />
        )}
        {row.isPractice && <Badge variant="outline">Practice</Badge>}
      </div>
      <p className="truncate text-sm text-muted-foreground [grid-area:meta]">
        {row.courseTitle} · {row.questionCount} question
        {row.questionCount === 1 ? "" : "s"}
      </p>
      {row.showPill && (
        <Badge
          variant={TONE_VARIANT[row.tone]}
          className="justify-self-start [grid-area:status]"
        >
          {row.label}
        </Badge>
      )}
      <Button
        asChild
        variant="default"
        className={`min-w-26 [grid-area:action] ${touchTarget}`}
      >
        <Link
          href={studentTestHref(row.courseId, row.testId, StudentOrigin.Home)}
        >
          {row.action}
        </Link>
      </Button>
    </li>
  );
}
