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
import type { Question } from "src/lib/question-service";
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
import { studentCourseHref, studentDashboardHref } from "../../../../href";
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
import { TestQuestionsSection } from "./test-questions-section";
import { TestTakingProvider } from "./test-taking.state";

export const metadata = {
  title: "Test — LMS",
  description: "Answer test questions",
};

// Forced dynamic so each render mints fresh presigned media URLs.
export const dynamic = "force-dynamic";

export default async function StudentTestDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const { courseId, testId } = await params;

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

  // Student can answer if test is not submitted OR if there's an active redo request
  const canAnswer = !isSubmitted || !!activeRedoRequest;

  // Scrub the authored referenceAnswer/explanation off any written question,
  // and the explanation off any choice question, whose reveal gate is closed,
  // before it reaches any client component — mirrors the MC
  // isCorrect/safeOptions scrub in test-questions-section.tsx.
  // Bare `correctAnswersVisible` alone would leak the model answer before the
  // student even submits — it defaults to true from test creation. Three
  // paths open it:
  // - the practice reveal, for a question the student answered;
  // - the graded view, once the question is graded, the student can no longer
  //   change their answer, and correct answers are visible;
  // - a blank question on a visible graded result with correct answers
  //   visible, which opens the explanation only (never the model answer).
  const practiceRevealOpen = (q: Question) => revealMap.get(q.id) ?? false;
  const hasGrade = (q: Question) => gradeMap.has(q.id);
  const blankExplanationOpen = (q: Question) =>
    !answerMap.has(q.id) &&
    !canAnswer &&
    gradesVisible &&
    correctAnswersVisible;
  const revealedQuestions = questions.map((q) => {
    if (q.type === "image_answer") return q;
    if (
      practiceRevealOpen(q) ||
      (hasGrade(q) && !canAnswer && correctAnswersVisible)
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

  const average = await gradeService.getStudentAverageScore(
    testId,
    session.studentId,
    testStatus,
  );

  const testFeedbackService = await getTestFeedbackService(session.schoolId);
  const overallFeedback = await testFeedbackService.getTestFeedback(
    testId,
    session.studentId,
  );

  // Results are worked out only for a released graded result: a redo keeps the
  // status Graded, so computing them anywhere else would carry the old scores
  // into a page the student can answer. A practice test never shows a result,
  // even when it was graded before the teacher switched it to practice.
  const gradedResult =
    !canAnswer &&
    !test.isPractice &&
    gradesVisible &&
    average !== null &&
    questions.length > 0
      ? {
          score: Math.round(average),
          entries: buildQuestionResults(
            questions,
            new Set(answerMap.keys()),
            new Map(grades.map((g) => [g.questionId, g.score])),
          ),
        }
      : null;

  // The waiting bar draws only for a handed-in, non-practice test whose grades are out of sight.
  const waitingForGrades =
    isSubmitted &&
    !activeRedoRequest &&
    !gradesVisible &&
    !test.isPractice &&
    questions.length > 0;

  // ── Timed-test Start gate ────────────────────────────────────────────────
  // A timed test (timeLimitMinutes != null) that the student has not yet
  // started shows a Start gate instead of the questions.
  const testStartService = await getTestStartService();
  const activeStart = await testStartService.getActiveStart(
    testId,
    session.studentId,
  );
  // When non-null, the Start gate is shown and carries the (narrowed) limit;
  // null means the test is untimed, already started, or already handed in
  // with no redo (a limit added later must not hide the student's result).
  // A test with no questions has nothing to start.
  const startGateMinutes =
    test.timeLimitMinutes !== null &&
    activeStart === null &&
    canAnswer &&
    questions.length > 0
      ? test.timeLimitMinutes
      : null;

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
  const redoBadgeInBar = takingBar && !!activeRedoRequest;

  // Whichever bar is drawn names the test, so the header title only stays for screen readers.
  // The result and waiting strips have no title row on a phone, so they hide it from 768px up.
  let titleVisibility = PageTitleVisibility.Visible;
  if (takingBar) titleVisibility = PageTitleVisibility.Hidden;
  else if (gradedResult || waitingForGrades)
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
                className={`flex items-center gap-2 ${gradedResult || waitingForGrades ? "md:hidden" : ""}`}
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

          {waitingForGrades && (
            <WaitingNavigator
              title={test.title}
              courseTitle={course?.title ?? "Course"}
              courseId={courseId}
              badge={badge}
              questions={questions.map((q) => ({
                order: q.order,
                answered: answerMap.has(q.id),
              }))}
            />
          )}

          {activeSubmission && !activeRedoRequest && !gradesVisible && (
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
            isSubmitted={isSubmitted}
            hasActiveRedo={!!activeRedoRequest}
            canAnswer={canAnswer}
            correctAnswersVisible={correctAnswersVisible}
            gradesVisible={gradesVisible}
            answerRevealModeMap={answerRevealModeMap}
            isPractice={test.isPractice}
            revealMap={revealMap}
            attemptCountMap={attemptCountMap}
            className={gradedResult ? "max-md:order-3" : undefined}
          />
        </TestTakingProvider>
      )}
    </div>
  );
}
