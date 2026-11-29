"use client";

import Link from "next/link";
import { type ReactNode, useActionState } from "react";
import { ExpectedSchoolField } from "src/components/expected-school-field";
import { Button } from "src/components/ui/button";
import { pluralize } from "src/lib/pluralize";
import { type StartTestState, startTest } from "./actions";

interface StartTestGateProps {
  testId: string;
  courseId: string;
  courseTitle: string;
  title: string;
  description: string | null;
  /** The status badge, drawn by the page from the student status words. */
  badge: ReactNode;
  /** The redo notice, when a teacher asked for a redo. */
  notice?: ReactNode;
  questionCount: number;
  /** The question types alone, e.g. "20 single choice · 10 written". */
  typeBreakdown: string;
  timeLimitMinutes: number;
  schoolId: string;
}

/**
 * Posts the start; a request that fails before the server answers reads like any other failed start.
 * @param previous - The last result.
 * @param formData - The Start form.
 * @returns The server's answer, or the retry sentence.
 */
async function startOrRetrySentence(
  previous: StartTestState | null,
  formData: FormData,
): Promise<StartTestState> {
  try {
    return await startTest(previous, formData);
  } catch {
    return {
      success: false,
      message: "Failed to start test. Please press Start test again.",
    };
  }
}

/**
 * Start gate for a timed test. Shown before the student begins; clicking Start
 * fires the `startTest` action, which records the server-side start time and
 * reveals the questions on the next render.
 */
export function StartTestGate({
  testId,
  courseId,
  courseTitle,
  title,
  description,
  badge,
  notice,
  questionCount,
  typeBreakdown,
  timeLimitMinutes,
  schoolId,
}: StartTestGateProps) {
  const [state, formAction, isPending] = useActionState<
    StartTestState | null,
    FormData
  >(startOrRetrySentence, null);

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-5 rounded-lg border bg-card p-6 text-card-foreground">
      <div className="space-y-2">
        <div>{badge}</div>
        <h1 className="text-3xl font-bold tracking-tight wrap-anywhere">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {courseTitle}
        </p>
        {description && <p className="text-sm wrap-anywhere">{description}</p>}
      </div>

      {notice}

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-md border p-3">
          <p className="font-semibold">
            {questionCount} {pluralize(questionCount, "question")}
          </p>
          {typeBreakdown && (
            <p className="text-sm text-muted-foreground">{typeBreakdown}</p>
          )}
        </div>
        <div className="rounded-md border p-3">
          <p className="font-semibold">{timeLimitMinutes} minutes</p>
          <p className="text-sm text-muted-foreground">time limit</p>
        </div>
      </div>

      <div className="rounded-md border border-info/40 bg-info/10 p-4 text-sm">
        <p className="font-semibold">
          The timer starts when you press Start test.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Leaving or closing the page does not pause the timer.</li>
          <li>When time runs out, your test is submitted automatically.</li>
          <li>
            {questionCount === 1
              ? "The question is on one page."
              : `All ${questionCount} questions are on one page.`}
          </li>
          <li>You can change any answer until you submit.</li>
        </ul>
      </div>

      <form action={formAction} className="flex gap-3">
        <input type="hidden" name="testId" value={testId} />
        <input type="hidden" name="courseId" value={courseId} />
        <ExpectedSchoolField schoolId={schoolId} />
        <Button type="submit" size="lg" disabled={isPending}>
          {isPending ? "Starting..." : "Start test"}
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href={`/student/courses/${courseId}`}>Not now</Link>
        </Button>
      </form>
      {state && !state.success && (
        <p className="text-sm text-destructive" role="alert">
          {state.message}
        </p>
      )}
    </div>
  );
}
