import Link from "next/link";
import { buildTestSubmissionsHref } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/href";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { GradingMode } from "src/lib/grading-mode";
import { pluralize } from "src/lib/pluralize";
import { questionTypeSummary } from "src/lib/question-type-words";
import { relativeDay } from "src/lib/relative-time";
import { GradeReleaseKind, gradeReleaseText } from "src/lib/release-state";
import { getSchoolGradingCounts } from "src/lib/school-grading-counts";
import { getPageGuard } from "src/lib/services-singleton";
import { GradedGroupProvider } from "./graded-group.state";
import { courseHref, coursesHref, courseTestHref } from "./href";
import { gradingHref } from "./page-body/href";
import { ReleaseFromGradedGroup } from "./page-body/release-from-graded-group";
import {
  GradedGroupPanel,
  GradedGroupToggle,
  ReleasedNotice,
  ToGradeColumn,
  ToGradeCount,
  ToGradeCourseLink,
  ToGradeEmphasis,
  ToGradeEmptyCard,
  ToGradeEmptyTitle,
  ToGradeGroup,
  ToGradeGroupHeader,
  ToGradeHeader,
  ToGradeNote,
  ToGradeNoteLink,
  ToGradePageTitle,
  ToGradeRow,
  ToGradeRowActions,
  ToGradeRowDetails,
  ToGradeRowLine,
  ToGradeRowMeta,
  ToGradeRowTitle,
  ToGradeRowTitleLink,
  ToGradeSection,
  ToGradeSectionHeader,
  ToGradeSectionHeading,
  ToGradeSummary,
} from "./to-grade.ui";
import {
  groupReadyToReleaseByCourse,
  groupWaitingByCourse,
} from "./to-grade-groups";

export const metadata = {
  title: "To grade — STEM Venture",
  description: "Tests with work waiting for a grade",
};

/**
 * To grade — the teacher's home: tests with submissions waiting, grouped by
 * course, the course with the oldest waiting hand-in first.
 */
export default async function ToGradePage() {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();

  const counts = await getSchoolGradingCounts(session.school.id);
  const now = new Date();
  const groups = groupWaitingByCourse(counts);
  const testsWaiting = groups.reduce((sum, g) => sum + g.tests.length, 0);
  const releaseGroups = groupReadyToReleaseByCourse(counts);
  const testsToRelease = counts.testsReadyToRelease;
  // A test with a hand-in still waiting is not "ready to release", yet its graded students may not see their grades
  const testsHoldingGrades = counts.tests
    .filter((t) => !t.isPractice && t.gradedHidden > 0)
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title) || a.testId.localeCompare(b.testId),
    );
  // Every graded student not yet released, on tests ready to release and on tests still waiting on work
  const studentsNotReleased = counts.tests
    .filter((t) => !t.isPractice)
    .reduce((sum, t) => sum + t.gradedHidden, 0);
  const notReleasedCount = `${studentsNotReleased} ${pluralize(studentsNotReleased, "student")}`;

  return (
    <ToGradeColumn>
      <ToGradeHeader>
        <ToGradePageTitle>To grade</ToGradePageTitle>
        <ToGradeSummary>
          {counts.waiting > 0
            ? `${counts.waiting} ${pluralize(counts.waiting, "submission")} waiting`
            : "Nothing waiting"}
        </ToGradeSummary>
      </ToGradeHeader>

      <ToGradeSection>
        <ToGradeSectionHeading>
          Needs grading
          {testsWaiting > 0 && (
            <>
              {" "}
              <ToGradeCount>
                ({testsWaiting} {pluralize(testsWaiting, "test")})
              </ToGradeCount>
            </>
          )}
        </ToGradeSectionHeading>
        {groups.length === 0 && (
          <ToGradeEmptyCard>
            <ToGradeEmptyTitle>All caught up</ToGradeEmptyTitle>
            <ToGradeNote>
              No submissions are waiting for a grade. New ones show up here as
              students hand them in.
            </ToGradeNote>
            <Button asChild>
              <Link href={coursesHref()}>Go to courses</Link>
            </Button>
          </ToGradeEmptyCard>
        )}
        {groups.map(({ course, tests }) => (
          <ToGradeGroup key={course.courseId}>
            <ToGradeGroupHeader>
              <ToGradeCourseLink href={courseHref(course.courseId)}>
                {course.title}
              </ToGradeCourseLink>
              <span>
                {` · ${course.waiting} waiting · ${tests.length} ${pluralize(tests.length, "test")}`}
              </span>
            </ToGradeGroupHeader>
            {tests.map((test) => (
              <ToGradeRow key={test.testId} testId={test.testId}>
                <ToGradeRowDetails>
                  <ToGradeRowTitle>
                    <ToGradeRowTitleLink
                      href={courseTestHref(test.courseId, test.testId)}
                    >
                      {test.title}
                    </ToGradeRowTitleLink>
                    <Badge variant="warning">{test.waiting} waiting</Badge>
                    {test.redoWaiting > 0 && (
                      <Badge variant="warning">
                        {test.redoWaiting} {pluralize(test.redoWaiting, "redo")}
                      </Badge>
                    )}
                  </ToGradeRowTitle>
                  <ToGradeRowLine>
                    {test.oldestWaitingStudentName} submitted{" "}
                    {test.oldestWaitingAt
                      ? relativeDay(test.oldestWaitingAt, now)
                      : ""}
                    {" · "}
                    <ToGradeEmphasis>
                      {test.answersLeft} {pluralize(test.answersLeft, "answer")}{" "}
                      left
                    </ToGradeEmphasis>{" "}
                    to grade
                  </ToGradeRowLine>
                  <ToGradeRowMeta>
                    {questionTypeSummary(test.questionCount, test.typeCounts)}
                  </ToGradeRowMeta>
                </ToGradeRowDetails>
                <ToGradeRowActions>
                  <Button variant="outline" asChild>
                    <Link
                      href={gradingHref({
                        basePath: `/admin/grading/${test.testId}`,
                        mode: GradingMode.Question,
                      })}
                    >
                      By question
                    </Link>
                  </Button>
                  <Button asChild>
                    <Link
                      href={gradingHref({
                        basePath: `/admin/grading/${test.testId}`,
                      })}
                    >
                      Continue grading
                    </Link>
                  </Button>
                </ToGradeRowActions>
              </ToGradeRow>
            ))}
          </ToGradeGroup>
        ))}
      </ToGradeSection>
      <ToGradeSection>
        <GradedGroupProvider initiallyOpen={testsToRelease > 0}>
          <ToGradeSectionHeader>
            {testsToRelease > 0 ? (
              <GradedGroupToggle>
                Graded, not released ({notReleasedCount})
              </GradedGroupToggle>
            ) : (
              <ToGradeSectionHeading>
                {studentsNotReleased > 0
                  ? `Graded, not released (${notReleasedCount})`
                  : "Graded, not released"}
              </ToGradeSectionHeading>
            )}
            {testsToRelease > 0 && (
              <ToGradeNote>
                Students can&apos;t see these grades until you release them.
              </ToGradeNote>
            )}
          </ToGradeSectionHeader>
          <ReleasedNotice />
          {/* The heading counts these students too, but only tests ready to release are listed below. */}
          {testsToRelease > 0 &&
            testsHoldingGrades
              .filter((test) => !test.readyToRelease)
              .map((test) => (
                <ToGradeNote key={test.testId}>
                  {`${test.gradedHidden} of these ${studentsNotReleased} students ${test.gradedHidden === 1 ? "is" : "are"} graded in a test you are still grading · `}
                  <ToGradeNoteLink
                    href={buildTestSubmissionsHref(test.courseId, test.testId)}
                  >
                    {test.title}
                  </ToGradeNoteLink>
                </ToGradeNote>
              ))}
          {testsToRelease === 0 && testsHoldingGrades.length === 0 && (
            <ToGradeNote>Nothing to release.</ToGradeNote>
          )}
          {testsToRelease === 0 &&
            testsHoldingGrades.map((test) => (
              <ToGradeNote key={test.testId}>
                {`${test.gradedHidden} graded ${pluralize(test.gradedHidden, "student")} can't see ${test.gradedHidden === 1 ? "their grade" : "their grades"} yet · `}
                <ToGradeNoteLink
                  href={buildTestSubmissionsHref(test.courseId, test.testId)}
                >
                  {test.title}
                </ToGradeNoteLink>
              </ToGradeNote>
            ))}
          {testsToRelease > 0 && (
            <GradedGroupPanel>
              {releaseGroups.map(({ course, tests }) => (
                <ToGradeGroup key={course.courseId}>
                  <ToGradeGroupHeader>
                    <ToGradeCourseLink href={courseHref(course.courseId)}>
                      {course.title}
                    </ToGradeCourseLink>
                    <span>
                      {` · ${course.students} ${pluralize(course.students, "student")}`}
                    </span>
                  </ToGradeGroupHeader>
                  {tests.map((test) => (
                    <ToGradeRow key={test.testId} testId={test.testId}>
                      <ToGradeRowDetails>
                        <ToGradeRowTitle>
                          <ToGradeRowTitleLink
                            href={courseTestHref(test.courseId, test.testId)}
                          >
                            {test.title}
                          </ToGradeRowTitleLink>
                          <Badge variant="success">
                            {test.fullyGraded} graded
                          </Badge>
                          {test.releasedTo > 0 && (
                            <Badge variant="secondary">
                              {gradeReleaseText({
                                kind: GradeReleaseKind.ReleasedToSome,
                                releasedTo: test.releasedTo,
                                fullyGraded: test.fullyGraded,
                              })}
                            </Badge>
                          )}
                        </ToGradeRowTitle>
                        <ToGradeRowMeta>
                          {questionTypeSummary(
                            test.questionCount,
                            test.typeCounts,
                          )}
                        </ToGradeRowMeta>
                      </ToGradeRowDetails>
                      <ToGradeRowActions>
                        <ReleaseFromGradedGroup
                          testId={test.testId}
                          courseId={test.courseId}
                          testTitle={test.title}
                        />
                      </ToGradeRowActions>
                    </ToGradeRow>
                  ))}
                </ToGradeGroup>
              ))}
            </GradedGroupPanel>
          )}
        </GradedGroupProvider>
      </ToGradeSection>
    </ToGradeColumn>
  );
}
