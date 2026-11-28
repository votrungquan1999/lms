import { getSchoolGradingCounts } from "src/lib/school-grading-counts";
import { loadOwnedTestPage } from "../../owned-test-page";
import { TestSettingsPanel } from "../../test-settings-panel";
import { DeleteTestCard } from "./delete-test-card.ui";
import { StudentsSeeCard } from "./students-see-card.ui";

export const metadata = {
  title: "Test Settings — LMS Admin",
  description: "Change how students take the test",
};

// Fresh settings and release dates on every request.
export const dynamic = "force-dynamic";

/** The Settings tab of a test. */
export default async function TestSettingsPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const { courseId, testId } = await params;
  const { session, test } = await loadOwnedTestPage(params);

  // Shares the request's cached school count with the header; a test missing from it has no graded students yet
  const { tests } = await getSchoolGradingCounts(session.school.id);
  const testCounts = tests.find((t) => t.testId === testId);
  const counts = {
    releasedTo: testCounts?.releasedTo ?? 0,
    fullyGraded: testCounts?.fullyGraded ?? 0,
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <TestSettingsPanel
        courseId={courseId}
        testId={testId}
        showGradeAfterSubmit={test.showGradeAfterSubmit}
        showCorrectAnswerAfterSubmit={test.showCorrectAnswerAfterSubmit}
        timeLimitMinutes={test.timeLimitMinutes}
        isPractice={test.isPractice}
        answerRevealMode={test.answerRevealMode}
      />
      <div className="space-y-6">
        <StudentsSeeCard
          test={test}
          counts={counts}
          courseId={courseId}
          testId={testId}
        />
        <DeleteTestCard courseId={courseId} testId={testId} />
      </div>
    </div>
  );
}
