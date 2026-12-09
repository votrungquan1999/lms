import Link from "next/link";
import type { ReactNode } from "react";
import { ReleaseFromList } from "src/app/admin/(dashboard)/grading/page-body/release-from-list";
import { TimedTag } from "src/app/student/(dashboard)/_ui/timed-tag.ui";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { summarizeReadiness } from "src/lib/question-readiness";
import type { QuestionType } from "src/lib/question-service";
import { questionTypeSummary } from "src/lib/question-type-words";
import { gradeReleaseState, gradeReleaseText } from "src/lib/release-state";
import { getSchoolGradingCounts } from "src/lib/school-grading-counts";
import { getQuestionService } from "src/lib/services-singleton";
import { buildTestGradingHref } from "../href";
import { loadOwnedTestPage } from "../owned-test-page";
import { ReleaseButton } from "./release-button";
import { releaseControl } from "./release-wording";
import { TestTabs } from "./test-tabs";

const NO_TYPE_COUNTS: Record<QuestionType, number> = {
  free_text: 0,
  single_select: 0,
  multi_select: 0,
  image_answer: 0,
};

/**
 * The test page frame shared by the Questions, Submissions and Settings tabs:
 * the title, a counts line, the Grade button and the tab strip.
 */
export default async function TestTabsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const { courseId, testId } = await params;
  const { session, test } = await loadOwnedTestPage(params);

  // Shares the request's cached school count with the sidebar badge.
  const counts = await getSchoolGradingCounts(session.school.id);
  const testCounts = counts.tests.find((t) => t.testId === testId);
  const courseCounts = counts.courses.find((c) => c.courseId === courseId);
  const questionCount = testCounts?.questionCount ?? 0;
  const submitted = testCounts?.submitted ?? 0;
  const waiting = testCounts?.waiting ?? 0;
  const enrolled = courseCounts?.students ?? 0;

  // The same flags the question outline shows; a test has no Publish step, so
  // students see it even while questions are unfinished.
  const questions = await (
    await getQuestionService(session.school.id)
  ).listQuestions(testId, { raw: true });
  const readiness = summarizeReadiness(questions);
  const hasFlaggedQuestion =
    readiness.noAnswerKey + readiness.noExplanation > 0;

  // A test missing from the counts has no graded students yet
  const releaseCounts = {
    releasedTo: testCounts?.releasedTo ?? 0,
    fullyGraded: testCounts?.fullyGraded ?? 0,
  };
  const control = releaseControl(test, releaseCounts);

  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <header
        id="top"
        className="flex w-full max-w-5xl flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-x-4"
      >
        <div className="min-w-0 md:flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-3xl font-bold tracking-tight wrap-anywhere">
              {test.title}
            </h1>
            {questionCount === 0 && (
              <Badge variant="outline">No questions yet</Badge>
            )}
            {test.timeLimitMinutes ? (
              <TimedTag minutes={test.timeLimitMinutes} />
            ) : null}
            <Badge variant="secondary" data-testid="release-badge">
              {test.isPractice
                ? "Practice test"
                : gradeReleaseText(gradeReleaseState(test, releaseCounts))}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {questionTypeSummary(
              questionCount,
              testCounts?.typeCounts ?? NO_TYPE_COUNTS,
            )}{" "}
            · {submitted} of {enrolled} submitted
          </p>
          {test.description && (
            <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
              {test.description}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <Button asChild>
            <Link href={buildTestGradingHref(courseId, testId)}>
              {waiting > 0 ? `Grade · ${waiting} waiting` : "Grade"}
            </Link>
          </Button>
          {control === "grades" && (
            <ReleaseFromList
              testId={testId}
              courseId={courseId}
              testTitle={test.title}
              variant="outline"
            >
              Release…
            </ReleaseFromList>
          )}
          {control === "correctAnswers" && (
            <ReleaseButton testId={testId} courseId={courseId} />
          )}
        </div>
      </header>

      {hasFlaggedQuestion && (
        <p className="text-sm text-amber-600">
          Students can already see this test.
        </p>
      )}

      <div className="w-full max-w-5xl">
        <TestTabs courseId={courseId} testId={testId} />
      </div>

      <div className="flex w-full max-w-5xl flex-col gap-6">{children}</div>
    </div>
  );
}
