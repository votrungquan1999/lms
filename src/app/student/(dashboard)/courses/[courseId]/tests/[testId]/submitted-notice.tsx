import Link from "next/link";
import { Button } from "src/components/ui/button";
import { relativeDay } from "src/lib/relative-time";
import { studentDashboardHref } from "../../../../href";

interface SubmittedNoticeProps {
  submittedAt: Date;
  answeredCount: number;
  questionCount: number;
  isPractice: boolean;
}

/** Tells a student who handed in a test that grades are not out yet, or that a practice test has none. */
export function SubmittedNotice({
  submittedAt,
  answeredCount,
  questionCount,
  isPractice,
}: SubmittedNoticeProps) {
  const when = relativeDay(submittedAt, new Date());
  return (
    <div className="space-y-3 rounded-md border border-info/30 bg-info/10 p-4">
      <h2 className="text-xl font-semibold">
        {isPractice
          ? "Your practice test is submitted"
          : "Your test is submitted"}
      </h2>
      <p className="text-sm">
        Submitted {when} · {answeredCount} of {questionCount} answered.{" "}
        {isPractice
          ? "Practice tests are not graded."
          : "Your teacher is grading it."}
      </p>
      {!isPractice && (
        <p className="text-sm text-muted-foreground">
          Your score, feedback and explanations show on this page once your
          teacher shares them. You&apos;ll also find it under{" "}
          <strong>Recent results</strong> on My courses.
        </p>
      )}
      <Button asChild>
        <Link href={studentDashboardHref()}>Go to My courses</Link>
      </Button>
    </div>
  );
}
