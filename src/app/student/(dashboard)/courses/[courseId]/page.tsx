import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "src/components/ui/breadcrumb";
import { Button } from "src/components/ui/button";
import { attachCourseMaterialUrls } from "src/lib/course-material-urls";
import type { PairGradingResult } from "src/lib/grading-count-service";
import { pluralize } from "src/lib/pluralize";
import { questionTypeSummary } from "src/lib/question-type-words";
import { getCourseService, getPageGuard } from "src/lib/services-singleton";
import { CourseRowGroup, courseRowWord } from "src/lib/student-status-words";
import {
  getStudentCourseOverview,
  resultsList,
} from "src/lib/student-test-overview";
import { TestStatus } from "src/lib/test-status-service";
import { PageHeader } from "../../_ui/page-header.ui";
import { CourseToDo } from "./course-to-do.ui";
import { MaterialsList } from "./materials-list";
import { type CourseRowData, TestRow, TestsColumnHeader } from "./test-row.ui";

export const metadata = {
  title: "Course — LMS",
  description: "View course tests",
};

// Materials render short-lived presigned download URLs minted per request.
export const dynamic = "force-dynamic";

/** An open redo first, then in progress, then not started. */
function toDoRank(pair: PairGradingResult): number {
  if (pair.redoRequested) return 0;
  return pair.status === TestStatus.InProgress ? 1 : 2;
}

/**
 * Course detail page: a header with course info and a count summary, the tests
 * still to do, the materials, and every test with its status word, score and
 * one action.
 */
export default async function StudentCourseDetailPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;

  const guard = await getPageGuard();
  const session = await guard.requireStudentLogin();
  await guard.requireEnrollment(session, courseId);

  const courseService = await getCourseService(session.schoolId);
  const course = await courseService.getCourse(courseId);
  if (!course) {
    notFound();
  }

  const materials = await attachCourseMaterialUrls(course.materials);

  // One batched read gives every row; the score comes only from results the student may see
  const overview = await getStudentCourseOverview(
    session.schoolId,
    session.studentId,
    courseId,
  );
  const scoreByTest = new Map(
    resultsList(overview).map((r) => [r.entry.test.testId, r.score]),
  );
  const rows = overview.entries.map(({ test, pair }) => {
    const word = courseRowWord(
      pair,
      test,
      scoreByTest.get(test.testId) ?? null,
    );
    const row: CourseRowData = {
      testId: test.testId,
      courseId: test.courseId,
      title: test.title,
      meta: questionTypeSummary(test.questionCount, test.typeCounts),
      timeLimitMinutes: test.timeLimitMinutes,
      isPractice: test.isPractice,
      hasNoQuestions: test.questionCount === 0,
      ...word,
    };
    return { row, rank: toDoRank(pair) };
  });

  const toDoRows = rows
    .filter(({ row }) => row.group === CourseRowGroup.ToDo)
    .map((r, index) => ({ ...r, index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ row }) => row);
  const countOf = (group: CourseRowGroup) =>
    rows.filter(({ row }) => row.group === group).length;
  const summary = [
    `${rows.length} ${pluralize(rows.length, "test")}`,
    ...(toDoRows.length > 0 ? [`${toDoRows.length} to do`] : []),
    ...(countOf(CourseRowGroup.Waiting) > 0
      ? [`${countOf(CourseRowGroup.Waiting)} waiting for grades`]
      : []),
    ...(countOf(CourseRowGroup.Graded) > 0
      ? [`${countOf(CourseRowGroup.Graded)} graded`]
      : []),
  ].join(" · ");

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href="/student/dashboard">My courses</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="wrap-anywhere">
                  {course.title}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        }
        title={course.title}
        description={course.description}
      >
        <p className="text-sm text-muted-foreground">{summary}</p>
      </PageHeader>

      {toDoRows.length > 0 && <CourseToDo rows={toDoRows} />}

      {materials.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">
            Materials ({materials.length})
          </h2>
          <MaterialsList materials={materials} />
        </section>
      )}

      {rows.length > 0 ? (
        <section aria-labelledby="all-tests-heading" className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 id="all-tests-heading" className="text-xl font-semibold">
              All tests ({rows.length})
            </h2>
            <span className="text-[13px] text-muted-foreground">
              Newest first
            </span>
          </div>
          <div>
            <TestsColumnHeader total={rows.length} />
            <ul className="divide-y rounded-xl border bg-card md:rounded-t-none">
              {rows.map(({ row }) => (
                <TestRow key={row.testId} row={row} />
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Tests</h2>
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card/50 px-6 py-14 text-center">
            <h3 className="font-medium">No tests yet</h3>
            <p className="text-sm text-muted-foreground">
              When your teacher adds a test to this course, it shows here and
              under To do on your home page.
            </p>
            <Button asChild className="min-h-11">
              <Link href="/student/dashboard">Back to My courses</Link>
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
