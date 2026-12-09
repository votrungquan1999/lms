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
import type { AnnotationEntry } from "src/lib/annotation-service";
import {
  type AnswerImage,
  attachAnswerImageUrls,
} from "src/lib/answer-image-urls";
import { attachQuestionMediaUrls } from "src/lib/question-media-urls";
import { isMcQuestion, type Question } from "src/lib/question-service";
import {
  countQuestionTypes,
  questionTypeBreakdown,
} from "src/lib/question-type-words";
import {
  getAnnotationService,
  getAnswerService,
  getCourseService,
  getGradeService,
  getGradeVisibilityService,
  getPageGuard,
  getQuestionService,
  getRedoRequestService,
  getTestFeedbackService,
  getTestService,
  getTestStartService,
  getTestStatusService,
  getTestSubmissionService,
} from "src/lib/services-singleton";
import { headerWord } from "src/lib/student-status-words";
import {
  PageHeader,
  PageTitleVisibility,
} from "../../../../_ui/page-header.ui";
import { StatusBadge } from "../../../../_ui/status-badge.ui";
import {
  parseStudentOrigin,
  studentCourseHref,
  studentDashboardHref,
} from "../../../../href";
import { TestCountdown } from "./countdown.state";
import { PracticeNotice } from "./practice-notice";
import { QuestionNavigator } from "./question-navigator";
import { buildQuestionResults, summarizeResults } from "./question-results";
import { RedoNotice } from "./redo-notice";
import { ResultNavigator, WaitingNavigator } from "./result-navigator";
import { ScoreCard } from "./score-card";
import { StartTestGate } from "./start-test-gate";
import { SubmitCheck, SubmitTestTrigger } from "./submit-test-button";
import { SubmittedNotice } from "./submitted-notice";
import {
  awaitsGradesIn,
  canAnswerIn,
  gradesReleasedIn,
  hasHandedInBar,
  TestPageView,
  testPageView,
} from "./test-page-view";
import { TestQuestionsSection } from "./test-questions-section";
import { TestTakingProvider } from "./test-taking.state";

export const metadata = {
  title: "Test — STEM Venture",
  description: "Answer test questions",
};

// Forced dynamic so each render mints fresh presigned media URLs.
export const dynamic = "force-dynamic";

export default async function StudentTestDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; testId: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { courseId, testId } = await params;
  const from = parseStudentOrigin((await searchParams).from);

  const guard = await getPageGuard();
  const session = await guard.requireStudentLogin();
  await guard.requireEnrollment(session, courseId);

  const testService = await getTestService(session.schoolId);
  const test = await testService.getTest(testId);
  if (!test || test.courseId !== courseId) {
    notFound();
  }

  const courseService = await getCourseService(session.schoolId);
  const course = await courseService.getCourse(courseId);

  const questionService = await getQuestionService(session.schoolId);
  const questions = await attachQuestionMediaUrls(
    await questionService.listQuestions(testId),
  );

  // Atomic-reveal gate for MC correct answers. When closed, every option's
  // `isCorrect` is overwritten to `false` before reaching any client component,
  // so devtools / page-source inspection cannot recover the answer key.
  const correctAnswersVisible =
    test.showCorrectAnswerAfterSubmit || test.correctAnswersReleasedAt != null;

  const answerService = await getAnswerService(session.schoolId);
  // A question can be deleted after the student answers it — that answer
  // must not keep counting toward their progress once the question is gone.
  const liveQuestionIds = new Set(questions.map((q) => q.id));
  const latestAnswers = (
    await answerService.getLatestAnswers(testId, session.studentId)
  ).filter((a) => liveQuestionIds.has(a.questionId));
  // Map questionId → StudentAnswer object
  const answerMap = new Map(latestAnswers.map((a) => [a.questionId, a.answer]));

  // Per-question submission counts, for the practice "Attempt N" indicator.
  const attemptCountMap = await answerService.getAttemptCounts(
    testId,
    session.studentId,
  );

  // Per-question practice-mode reveal gate: open only once the test is a
  // practice test AND the student has answered that specific question.
  // Closed for every question when the test isn't practice (D8 fail-closed).
  const revealMap = new Map(
    questions.map((q) => [q.id, test.isPractice && answerMap.has(q.id)]),
  );

  // Effective free-text reveal mode, resolved once here so no component
  // downstream re-derives it: the question's own override if it set one,
  // otherwise the test's default. Meaningless for non-free-text questions,
  // which never read it.
  const answerRevealModeMap = new Map(
    questions.map((q) => [
      q.id,
      (q.type === "free_text" ? q.answerRevealMode : undefined) ??
        test.answerRevealMode,
    ]),
  );

  // First per-student submission read: the status lookup hands in an expired
  // attempt, so the reads below see the hand-in.
  // ── Compute test status for atomic-reveal visibility checks ──────────────
  const testStatusService = await getTestStatusService(session.schoolId);
  const testStatus = await testStatusService.getStatus(
    testId,
    session.studentId,
    questions.length,
  );

  // Hoisted above the scrub below so its graded-view disjunct can consult
  // submission/grading state — each of these depends only on
  // testId/studentId/questions.length, never on the scrub's own output.
  const testSubmissionService = await getTestSubmissionService(
    session.schoolId,
  );
  const activeSubmission = await testSubmissionService.getActiveSubmission(
    testId,
    session.studentId,
  );
  const isSubmitted = activeSubmission !== null;

  // Same reveal rule the grade lookups below apply; the blank-question
  // marker has no grade row of its own to be gated through them.
  const gradeVisibilityService = await getGradeVisibilityService(
    session.schoolId,
  );
  const gradesVisible = await gradeVisibilityService.canRevealGrades(
    testId,
    session.studentId,
    testStatus,
  );

  // Badge only: Graded reads as Submitted until grades are visible. Every
  // lookup below keeps the raw status.
  const displayStatus = await gradeVisibilityService.getStudentFacingStatus(
    testId,
    session.studentId,
    testStatus,
  );

  // ── Fetch grades via visibility-aware methods ─────────────────────────────
  const gradeService = await getGradeService(session.schoolId);
  const grades = await gradeService.getStudentGrades(
    testId,
    session.studentId,
    testStatus,
  );
  const gradeMap = new Map(grades.map((g) => [g.questionId, g]));

  const redoRequestService = await getRedoRequestService(session.schoolId);
  const activeRedoRequest = await redoRequestService.getActiveRedoRequest(
    testId,
    session.studentId,
  );

  const average = await gradeService.getStudentAverageScore(
    testId,
    session.studentId,
    testStatus,
  );

  const testStartService = await getTestStartService();
  const activeStart = await testStartService.getActiveStart(
    testId,
    session.studentId,
  );

  // Every show/hide gate below reads this one state.
  const view = testPageView({
    isSubmitted,
    hasActiveRedo: !!activeRedoRequest,
    isPractice: test.isPractice,
    gradesVisible,
    hasAverage: average !== null,
    questionCount: questions.length,
    timedAndNotStarted: test.timeLimitMinutes !== null && activeStart === null,
  });
  const canAnswer = canAnswerIn(view);
  const gradesReleased = gradesReleasedIn(view);

  // Scrub the answer key off every question whose reveal gate is closed,
  // before it reaches any component: a choice question's isCorrect marks, a
  // written question's referenceAnswer and either one's explanation.
  // Bare `correctAnswersVisible` alone would leak the key before the student
  // even submits — it defaults to true from test creation.
  const practiceRevealOpen = (q: Question) => revealMap.get(q.id) ?? false;
  const hasGrade = (q: Question) => gradeMap.has(q.id);
  // Choice marks open for a practice question once answered; on any other test
  // only on a released result with correct answers visible, so never in a redo.
  const choiceKeyOpen = (q: Question) =>
    practiceRevealOpen(q) ||
    (!test.isPractice && gradesReleased && correctAnswersVisible);
  const choiceKeyOpenMap = new Map(
    questions.map((q) => [q.id, choiceKeyOpen(q)]),
  );
  const withChoiceKeyGate = (q: Question): Question =>
    isMcQuestion(q) && !choiceKeyOpen(q)
      ? { ...q, options: q.options.map((o) => ({ ...o, isCorrect: false })) }
      : q;
  // The explanation and model answer open on three paths:
  // - the practice reveal, for a question the student answered;
  // - the graded view, once the question is graded, grades are released to
  //   the student, and correct answers are visible;
  // - a skipped question with correct answers visible, on a released result
  //   or on a handed-in practice test (which no one grades); this opens the
  //   explanation only, never the model answer.
  const blankExplanationOpen = (q: Question) =>
    !answerMap.has(q.id) &&
    correctAnswersVisible &&
    (gradesReleased || (test.isPractice && isSubmitted && !canAnswer));
  const revealedQuestions = questions.map((question) => {
    const q = withChoiceKeyGate(question);
    if (q.type === "image_answer") return q;
    if (
      practiceRevealOpen(q) ||
      (hasGrade(q) && gradesReleased && correctAnswersVisible)
    ) {
      return q;
    }
    if (blankExplanationOpen(q)) {
      return q.type === "free_text" ? { ...q, referenceAnswer: undefined } : q;
    }
    return q.type === "free_text"
      ? { ...q, referenceAnswer: undefined, explanation: undefined }
      : { ...q, explanation: undefined };
  });

  // Mint photo URLs for image answers whose grade is revealed, plus the
  // grader's annotations (stored separately from the grade) over those photos.
  // Same reveal gate as grades — annotations stay hidden until release.
  const annotationService = await getAnnotationService(session.schoolId);
  const answerImagesMap = new Map<string, AnswerImage[]>();
  const annotationsMap = new Map<string, AnnotationEntry[]>();
  for (const [questionId, ans] of answerMap) {
    if (ans.type === "image" && gradeMap.has(questionId)) {
      answerImagesMap.set(
        questionId,
        await attachAnswerImageUrls(ans.mediaKeys),
      );
      annotationsMap.set(
        questionId,
        await annotationService.getAnnotations(
          testId,
          questionId,
          session.studentId,
        ),
      );
    }
  }

  const testFeedbackService = await getTestFeedbackService(session.schoolId);
  const overallFeedback = await testFeedbackService.getTestFeedback(
    testId,
    session.studentId,
  );

  // Results are worked out only for a released graded result: a redo keeps the
  // status Graded, so computing them anywhere else would carry the old scores
  // into a page the student can answer.
  const gradedResult =
    view === TestPageView.GradedResult && average !== null
      ? {
          score: Math.round(average),
          entries: buildQuestionResults(
            questions,
            new Set(answerMap.keys()),
            new Map(grades.map((g) => [g.questionId, g.score])),
          ),
        }
      : null;

  // The Start page carries the limit; a limit added after hand-in never hides the result.
  const startGateMinutes =
    view === TestPageView.StartGate ? test.timeLimitMinutes : null;

  // Once a timed test is started and still answerable, show a live countdown to
  // the true deadline (startedAt + limit). Null otherwise (untimed, not yet
  // started, or already submitted with no active redo).
  const countdownDeadlineMs =
    test.timeLimitMinutes !== null && activeStart !== null && canAnswer
      ? activeStart.startedAt.getTime() + test.timeLimitMinutes * 60_000
      : null;

  // A timed test keeps the bar even with no questions: the countdown in it auto-submits.
  const takingBar =
    canAnswer && (questions.length > 0 || countdownDeadlineMs !== null);
  // A redo's badge sits in the taking bar, so the header drops its copy.
  const redoBadgeInBar = takingBar && view === TestPageView.TakingRedo;

  // Whichever bar is drawn names the test, so the header title only stays for screen readers.
  // The result and waiting strips have no title row on a phone, so they hide it from 768px up.
  let titleVisibility = PageTitleVisibility.Visible;
  if (takingBar) titleVisibility = PageTitleVisibility.Hidden;
  else if (hasHandedInBar(view))
    titleVisibility = PageTitleVisibility.HiddenFromMd;

  const breadcrumb = (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href={studentDashboardHref()}>My courses</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem className="min-w-0">
          <BreadcrumbLink asChild className="wrap-anywhere">
            <Link href={studentCourseHref(courseId)}>
              {course?.title ?? "Course"}
            </Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem className="min-w-0">
          <BreadcrumbPage className="wrap-anywhere">
            {test.title}
          </BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );

  const badge = (
    <StatusBadge
      {...headerWord(
        displayStatus,
        test.isPractice,
        questions.length,
        !!activeRedoRequest,
      )}
    />
  );

  return (
    <div
      className={`mx-auto flex w-full max-w-5xl flex-col gap-6 p-6 ${
        startGateMinutes !== null
          ? "max-md:gap-4 max-md:p-4 max-md:pb-[calc(52px+2rem+env(safe-area-inset-bottom))]"
          : ""
      }`}
    >
      {startGateMinutes !== null ? (
        <>
          <div className="max-md:hidden">{breadcrumb}</div>
          <Link
            href={studentDashboardHref()}
            className="inline-flex min-h-11 items-center text-sm font-medium text-muted-foreground hover:text-foreground md:hidden"
          >
            ‹ My courses
          </Link>
          <StartTestGate
            testId={testId}
            courseId={courseId}
            from={from}
            courseTitle={course?.title ?? "Course"}
            title={test.title}
            description={test.description}
            badge={badge}
            notice={
              activeRedoRequest && (
                <RedoNotice
                  requestedAt={activeRedoRequest.requestedAt}
                  handedIn={isSubmitted}
                  onStartPage
                  answeredCount={answerMap.size}
                  questionCount={questions.length}
                />
              )
            }
            questionCount={questions.length}
            typeBreakdown={questionTypeBreakdown(
              countQuestionTypes(questions.map((q) => q.type)),
            )}
            schoolId={session.schoolId}
            timeLimitMinutes={startGateMinutes}
          />
        </>
      ) : (
        <TestTakingProvider
          studentId={session.studentId}
          testId={testId}
          questionIds={questions.map((q) => q.id)}
          // Flags are only for answering: a handed-in test with no redo open drops them.
          handedIn={!canAnswer}
        >
          <PageHeader
            breadcrumb={breadcrumb}
            title={test.title}
            description={test.description}
            titleVisibility={titleVisibility}
          >
            {/* A result or waiting bar carries the badge from 768px up, so the header copy is for phones. */}
            {!redoBadgeInBar && (
              <div
                className={`flex items-center gap-2 ${hasHandedInBar(view) ? "md:hidden" : ""}`}
              >
                {badge}
              </div>
            )}

            {activeRedoRequest && (
              <RedoNotice
                requestedAt={activeRedoRequest.requestedAt}
                handedIn={isSubmitted}
                onStartPage={false}
                answeredCount={answerMap.size}
                questionCount={questions.length}
              />
            )}
          </PageHeader>

          {view === TestPageView.WaitingForGrades && (
            <WaitingNavigator
              title={test.title}
              courseTitle={course?.title ?? "Course"}
              courseId={courseId}
              from={from}
              badge={badge}
              questions={questions.map((q) => ({
                order: q.order,
                answered: answerMap.has(q.id),
              }))}
            />
          )}

          {activeSubmission && awaitsGradesIn(view) && (
            <SubmittedNotice
              submittedAt={activeSubmission.submittedAt}
              answeredCount={answerMap.size}
              questionCount={questions.length}
              isPractice={test.isPractice}
            />
          )}

          {gradedResult && (
            <ResultNavigator
              title={test.title}
              courseTitle={course?.title ?? "Course"}
              courseId={courseId}
              from={from}
              isPractice={test.isPractice}
              badge={badge}
              score={gradedResult.score}
              className="max-md:order-2"
              results={gradedResult.entries.map(
                ({ id, order, score, result }) => ({
                  id,
                  order,
                  score,
                  result,
                }),
              )}
            />
          )}

          {gradedResult && (
            <ScoreCard
              score={gradedResult.score}
              summary={summarizeResults(gradedResult.entries)}
              feedback={overallFeedback}
              correctAnswersHeld={!correctAnswersVisible}
              className="max-md:order-1"
            />
          )}

          {takingBar && (
            <QuestionNavigator
              title={test.title}
              courseTitle={course?.title ?? "Course"}
              isPractice={test.isPractice}
              questions={questions.map((q) => ({ id: q.id, order: q.order }))}
              answeredIds={new Set(answerMap.keys())}
              badge={redoBadgeInBar ? badge : undefined}
              submit={questions.length > 0 && <SubmitTestTrigger />}
              timer={
                countdownDeadlineMs !== null &&
                test.timeLimitMinutes !== null && (
                  <TestCountdown
                    deadlineMs={countdownDeadlineMs}
                    testId={testId}
                    courseId={courseId}
                    schoolId={session.schoolId}
                    timeLimitMinutes={test.timeLimitMinutes}
                  />
                )
              }
            />
          )}
          {canAnswer && questions.length > 0 && (
            <SubmitCheck
              testId={testId}
              courseId={courseId}
              schoolId={session.schoolId}
              questions={questions.map((q) => ({ id: q.id, order: q.order }))}
              answeredIds={questions
                .filter((q) => answerMap.has(q.id))
                .map((q) => q.id)}
              deadlineMs={countdownDeadlineMs}
              isPractice={test.isPractice}
            />
          )}
          {test.isPractice && canAnswer && questions.length > 0 && (
            <PracticeNotice />
          )}
          <TestQuestionsSection
            testId={testId}
            courseId={courseId}
            schoolId={session.schoolId}
            questions={revealedQuestions}
            answerMap={answerMap}
            gradeMap={gradeMap}
            answerImagesMap={answerImagesMap}
            annotationsMap={annotationsMap}
            testStatus={testStatus}
            view={view}
            correctAnswersVisible={correctAnswersVisible}
            choiceKeyOpenMap={choiceKeyOpenMap}
            answerRevealModeMap={answerRevealModeMap}
            isPractice={test.isPractice}
            revealMap={revealMap}
            attemptCountMap={attemptCountMap}
            className={
              view === TestPageView.GradedResult ? "max-md:order-3" : undefined
            }
          />
        </TestTakingProvider>
      )}
    </div>
  );
}
