"use client";

import Link from "next/link";
import { type ReactNode, useActionState } from "react";
import { ExpectedSchoolField } from "src/components/expected-school-field";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { pluralize } from "src/lib/pluralize";
import { TimedTag } from "../../../../_ui/timed-tag.ui";
import { type StudentOrigin, studentBackLink } from "../../../../href";
import { type StartTestState, startTest } from "./actions";
import { START_FAILED_MESSAGE } from "./start-test-messages";

interface StartTestGateProps {
  testId: string;
  courseId: string;
  /** The page the test was opened from; Not now returns there. */
  from?: StudentOrigin;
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
      message: START_FAILED_MESSAGE,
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
  from,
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
  const onePage =
    questionCount === 1
      ? "The question is on one page."
      : `All ${questionCount} questions are on one page.`;

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 md:gap-5 md:rounded-lg md:border md:bg-card md:p-6 md:text-card-foreground">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          <span className="md:hidden">
            <TimedTag minutes={timeLimitMinutes} />
          </span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight wrap-anywhere md:text-3xl">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {courseTitle}
        </p>
        {description && (
          <p className="hidden text-sm wrap-anywhere md:block">{description}</p>
        )}
      </div>

      {notice}

      <section
        aria-label="Test facts"
        className="hidden grid-cols-2 gap-3 md:grid"
      >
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
      </section>

      <section
        aria-label="About this test"
        className="space-y-2 rounded-md border p-3 text-sm md:hidden"
      >
        {description && <p className="wrap-anywhere">{description}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">Questions</dt>
          <dd className="font-medium">
            {[questionCount, typeBreakdown].filter(Boolean).join(" · ")}
          </dd>
          <dt className="text-muted-foreground">Time limit</dt>
          <dd className="font-medium">{timeLimitMinutes} minutes</dd>
        </dl>
      </section>

      <div
        role="note"
        className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm md:hidden"
      >
        <p className="font-semibold">Timed test</p>
        <p>
          The countdown starts as soon as you tap Start, and the test submits
          automatically when time runs out.
        </p>
      </div>

      <div className="hidden rounded-md border border-info/40 bg-info/10 p-4 text-sm md:block">
        <p className="font-semibold">
          The timer starts when you press Start test.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Leaving or closing the page does not pause the timer.</li>
          <li>When time runs out, your test is submitted automatically.</li>
          <li>{onePage}</li>
          <li>You can change any answer until you submit.</li>
          <li>Flag a question to come back to it. Only you see flags.</li>
        </ul>
      </div>

      <section
        aria-label="While you work"
        className="space-y-1 text-sm md:hidden"
      >
        <h2 className="font-semibold">While you work</h2>
        <p>
          {onePage} Tap <strong>Questions</strong> to jump to any of them.
        </p>
        <p>
          Flag a question to come back to it. Only you see flags. They clear
          when you submit.
        </p>
      </section>

      <form action={formAction} className="flex gap-3">
        <input type="hidden" name="testId" value={testId} />
        <input type="hidden" name="courseId" value={courseId} />
        <ExpectedSchoolField schoolId={schoolId} />
        <Button
          type="submit"
          size="lg"
          disabled={isPending}
          className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:h-[calc(52px+env(safe-area-inset-bottom))] max-md:w-full max-md:rounded-none max-md:pb-[env(safe-area-inset-bottom)] max-md:text-base"
        >
          {isPending ? "Starting..." : "Start test"}
        </Button>
        <Button asChild variant="outline" size="lg" className="max-md:hidden">
          <Link href={studentBackLink(courseId, from).href}>Not now</Link>
        </Button>
      </form>
      {state &&
        !state.success &&
        (state.signedOut ? (
          <SignedOutMessage
            inline
            message={state.message}
            signInHref="/student/login"
          />
        ) : (
          <p className="text-sm text-destructive" role="alert">
            {state.message}
          </p>
        ))}
    </div>
  );
}
