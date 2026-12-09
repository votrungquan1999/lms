import {
  ReleaseStudentStatus,
  releaseStatusOfPair,
} from "src/app/admin/(dashboard)/grading/page-body/release-students";
import { getDatabase } from "src/lib/database";
import { getSchoolGradingCounts } from "src/lib/school-grading-counts";
import {
  getQuestionService,
  getStudentService,
} from "src/lib/services-singleton";
import { readTestSubmissions } from "src/lib/test-submissions-read";
import { loadOwnedTestPage } from "../../owned-test-page";
import { ByQuestionStrip } from "./by-question-strip.ui";
import { SubmissionsListProvider } from "./submissions-list.state";
import { SubmissionsList } from "./submissions-list.ui";

export const metadata = {
  title: "Test Submissions — STEM Venture",
  description: "See who handed in the test",
};

/** The Submissions tab of a test. */
export default async function TestSubmissionsPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const { courseId, testId } = await params;
  const { session, test } = await loadOwnedTestPage(params);

  // The cached counts hold every enrolled student's status for this test
  const { pairs: schoolPairs } = await getSchoolGradingCounts(
    session.school.id,
  );
  const pairs = schoolPairs.filter((pair) => pair.testId === testId);

  const studentService = await getStudentService(session.school.id);
  const questionService = await getQuestionService(session.school.id);
  const [students, questions, db] = await Promise.all([
    studentService.findByIds(pairs.map((pair) => pair.studentId)),
    questionService.listQuestions(testId),
    getDatabase(),
  ]);

  // Only a graded student whose grade is still hidden and who has no open redo can be released one by one
  const releasableStudentIds = new Set(
    pairs
      .filter(
        (pair) => releaseStatusOfPair(pair) === ReleaseStudentStatus.Graded,
      )
      .map((pair) => pair.studentId),
  );

  const { rows, byQuestion } = await readTestSubmissions({
    db,
    test,
    questions,
    students,
    pairs,
    releasableStudentIds,
    now: new Date(),
  });

  // A practice hand-in is never graded, so nothing is in progress to show
  const showStrip = !test.isPractice && byQuestion.submittedCount > 0;

  return (
    <SubmissionsListProvider rows={rows}>
      <div className="space-y-6">
        {showStrip && (
          <ByQuestionStrip
            summary={byQuestion}
            courseId={courseId}
            testId={testId}
          />
        )}
        <SubmissionsList
          isPractice={test.isPractice}
          offerSelection={
            !test.isPractice &&
            !test.showGradeAfterSubmit &&
            !test.gradesReleasedAt
          }
          courseId={courseId}
          testId={testId}
          testTitle={test.title}
        />
      </div>
    </SubmissionsListProvider>
  );
}
