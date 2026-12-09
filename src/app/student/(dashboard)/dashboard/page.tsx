import { relativeDay } from "src/lib/relative-time";
import { getPageGuard, getSchoolDirectory } from "src/lib/services-singleton";
import { isToDo, toDoWord } from "src/lib/student-status-words";
import {
  getStudentTestOverview,
  resultsList,
  waitingList,
} from "src/lib/student-test-overview";
import { TestStatus } from "src/lib/test-status-service";
import { PageHeader } from "../_ui/page-header.ui";
import { PendingRequestNotice } from "../_ui/pending-request-notice.ui";
import { CourseCard } from "./course-card.ui";
import { HomeEmpty } from "./home-empty.ui";
import {
  RecentResultCard,
  RecentResultsHeader,
  RecentResultsSeeAllRow,
} from "./recent-results.ui";
import { ToDoList } from "./to-do-list";
import type { ToDoRowData } from "./to-do-row.ui";
import { WaitingList, WaitingRow } from "./waiting-for-grades.ui";

const RECENT_RESULT_COUNT = 3;

export const metadata = {
  title: "My courses — STEM Venture",
  description: "View your enrolled courses",
};

/**
 * Student home for the active school: the newest released results, the tests
 * still to do, the tests waiting for grades, then the enrolled courses.
 */
export default async function StudentDashboardPage() {
  const guard = await getPageGuard();
  const session = await guard.requireStudentLogin();
  const { studentId, schoolId } = session;

  // Read across every school: a request for another school's course
  // still shows, whichever school the student is active in.
  const schoolDirectory = await getSchoolDirectory();
  const pendingRequests =
    await schoolDirectory.listPendingJoinRequestsForStudent(studentId);

  const overview = await getStudentTestOverview(schoolId, studentId);

  // Home shows the newest three; the count and the full list come from the same results
  const results = resultsList(overview);
  const recentResults = results.slice(0, RECENT_RESULT_COUNT);

  const waiting = waitingList(overview);

  const toDoEntries = overview.entries.filter((e) => isToDo(e.pair, e.test));
  // An open redo first, then in progress, then not started; each stays newest test first
  const rank = (e: (typeof toDoEntries)[number]) => {
    if (e.pair.redoRequested) return 0;
    return e.pair.status === TestStatus.InProgress ? 1 : 2;
  };
  const toDoRows: ToDoRowData[] = [...toDoEntries]
    .sort((a, b) => rank(a) - rank(b))
    .map(({ test, pair, courseTitle }) => {
      const word = toDoWord(pair, test);
      return {
        testId: test.testId,
        courseId: test.courseId,
        title: test.title,
        courseTitle,
        questionCount: test.questionCount,
        timeLimitMinutes: test.timeLimitMinutes,
        isPractice: test.isPractice,
        label: word.label,
        showPill: pair.redoRequested || pair.status === TestStatus.InProgress,
        tone: word.tone,
        action: word.action,
      };
    });
  const toDoByCourse = new Map<string, number>();
  for (const { test } of toDoEntries) {
    toDoByCourse.set(test.courseId, (toDoByCourse.get(test.courseId) ?? 0) + 1);
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-4 md:p-6">
      <PageHeader title={`Hi ${overview.studentName ?? session.username}`} />

      {pendingRequests.map(({ requestId, courseTitle }) => (
        <PendingRequestNotice key={requestId} courseTitle={courseTitle} />
      ))}

      {overview.courses.length === 0 && pendingRequests.length === 0 && (
        <HomeEmpty />
      )}

      {recentResults.length > 0 && (
        <section className="space-y-3">
          <RecentResultsHeader
            totalCount={results.length}
            shownCount={recentResults.length}
          />
          <div className="divide-y rounded-xl border bg-card md:grid md:grid-cols-3 md:gap-4 md:divide-y-0 md:rounded-none md:border-0 md:bg-transparent">
            {recentResults.map(({ entry, score, redoOpen }, index) => (
              <RecentResultCard
                key={entry.test.testId}
                featured={index === 0}
                result={{
                  testId: entry.test.testId,
                  courseId: entry.test.courseId,
                  title: entry.test.title,
                  courseTitle: entry.courseTitle,
                  score,
                  redoOpen,
                }}
              />
            ))}
            <RecentResultsSeeAllRow
              totalCount={results.length}
              shownCount={recentResults.length}
            />
          </div>
        </section>
      )}

      {overview.courses.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">To do · {toDoRows.length}</h2>
          {toDoRows.length > 0 ? (
            <ToDoList rows={toDoRows} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing to do right now.
            </p>
          )}
        </section>
      )}

      {waiting.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[15px] font-semibold text-muted-foreground">
            Waiting for grades · {waiting.length}
          </h2>
          <WaitingList>
            {waiting.map(({ entry, submittedAt }) => (
              <WaitingRow
                key={entry.test.testId}
                row={{
                  testId: entry.test.testId,
                  courseId: entry.test.courseId,
                  title: entry.test.title,
                  courseTitle: entry.courseTitle,
                  // One clock for the whole page, so a hand-in near midnight cannot read two ways
                  submittedWhen: relativeDay(submittedAt, overview.now),
                }}
              />
            ))}
          </WaitingList>
        </section>
      )}

      {overview.courses.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">My courses</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {overview.courses.map((course) => (
              <CourseCard
                key={course.courseId}
                courseId={course.courseId}
                title={course.title}
                testCount={course.tests}
                toDoCount={toDoByCourse.get(course.courseId) ?? 0}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
