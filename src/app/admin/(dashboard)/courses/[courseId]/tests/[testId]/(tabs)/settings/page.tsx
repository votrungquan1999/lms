import { loadOwnedTestPage } from "../../owned-test-page";
import { TestSettingsPanel } from "../../test-settings-panel";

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
  const { test } = await loadOwnedTestPage(params);

  return (
    <TestSettingsPanel
      courseId={courseId}
      testId={testId}
      showGradeAfterSubmit={test.showGradeAfterSubmit}
      showCorrectAnswerAfterSubmit={test.showCorrectAnswerAfterSubmit}
      timeLimitMinutes={test.timeLimitMinutes}
      isPractice={test.isPractice}
      answerRevealMode={test.answerRevealMode}
      gradesReleasedAt={test.gradesReleasedAt}
      correctAnswersReleasedAt={test.correctAnswersReleasedAt}
    />
  );
}
