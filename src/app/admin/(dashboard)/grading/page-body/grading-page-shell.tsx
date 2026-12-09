import { buildTestSubmissionsHref } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/href";
import { courseTestHref } from "src/app/admin/(dashboard)/grading/href";
import { GradingMode } from "src/lib/grading-mode";
import { readGradingScreen } from "src/lib/grading-screen-read";
import {
  answerNeedsGrade,
  isUnmarkedChoiceAnswer,
} from "src/lib/next-answer-to-grade";
import { isMcQuestionType, type Question } from "src/lib/question-service";
import { relativeTimeAgo } from "src/lib/relative-time";
import { gradeReleaseState } from "src/lib/release-state";
import type { Test } from "src/lib/test-service";
import { hasSubmitted, TestStatus } from "src/lib/test-status-service";
import { FinishPanel } from "./finish-panel";
import { GradingDetailQuestion } from "./grading-detail-question";
import { GradingDetailStudent } from "./grading-detail-student";
import { GradingRouteKind } from "./grading-page-body.type";
import {
  GradingProgress,
  GradingScreenLayout,
  PivotToggle,
} from "./grading-page-shell.ui";
import {
  GradingTopBar,
  PracticeChip,
  QuestionPosition,
  StudentPosition,
} from "./grading-top-bar.ui";
import { gradingBasePath, gradingHref } from "./href";
import { QuestionPicker } from "./question-picker";
import { StudentRow } from "./question-row";
import { buildStudentBoxes } from "./question-row-state";
import { ReleaseMenu } from "./release-menu";
import { type ReleaseStudent, releaseStatusOfPair } from "./release-students";
import { StillWritingProvider } from "./still-writing-confirm";
import { StudentPicker } from "./student-picker";
import {
  buildStudentPickerRows,
  handedInIdsInOrder,
  StudentPickerGroup,
} from "./student-picker-rows";

interface GradingSelection {
  mode: GradingMode;
  studentId?: string;
  questionId?: string;
  needsOnly?: boolean;
  /** The save that left nothing to grade asked for the finish panel. */
  done?: boolean;
}

interface GradingPageShellProps {
  test: Test;
  courseId: string;
  /** The page's school — never resolved here. */
  schoolId: string;
  /** Which grading route the page is; every grading link and Save & next stay on it. */
  routeKind: GradingRouteKind;
  /** URL-driven selection. An unknown student opens the oldest waiting one, else the first graded (By question: the first who needs a grade on the question); an unknown question opens the first one (By student: her first answer to grade). */
  selection: GradingSelection;
}

/**
 * Grading shell: a top bar over the focused detail. By student puts the
 * student picker and ‹ › in the top bar and the student's full detail below.
 * By question puts the question picker and ‹ › in the top bar, and below it
 * the row of student boxes for the focused question over the chosen
 * student's answer.
 */
export async function GradingPageShell({
  test,
  courseId,
  schoolId,
  routeKind,
  selection,
}: GradingPageShellProps) {
  const basePath = gradingBasePath({ routeKind, courseId, testId: test.id });
  const screen = await readGradingScreen(schoolId, test);
  const { questions, students: orderedStudents } = screen;

  const pickerRows = buildStudentPickerRows({
    students: orderedStudents,
    pairs: screen.pairs,
    answers: screen.answers,
    questionCount: questions.length,
    isPractice: test.isPractice,
  });
  const studentByIdLookup = new Map(orderedStudents.map((s) => [s.id, s]));

  // Without a valid ?studentId= the oldest waiting student opens, else the first graded one (practice: the first submitted).
  const requestedId = selection.studentId;
  const defaultRow =
    pickerRows.find((r) => r.group === StudentPickerGroup.NeedsGrading) ??
    pickerRows.find((r) => r.group === StudentPickerGroup.Graded) ??
    pickerRows.find((r) => r.group === StudentPickerGroup.Submitted);
  const focused =
    (requestedId && studentByIdLookup.get(requestedId)) ||
    (defaultRow && studentByIdLookup.get(defaultRow.id)) ||
    null;

  const requestedQuestionId = selection.questionId;
  const requestedQuestion =
    (requestedQuestionId &&
      questions.find((q) => q.id === requestedQuestionId)) ||
    null;
  // By question opens the first question with an answer to grade or an unmarked choice answer, else the first written one; practice has no grades to go by.
  const studentAnswerNeedsGrade = (
    studentId: string,
    question: Question,
    redoOpen: boolean,
  ) => {
    const answer = screen.answers.get(studentId)?.get(question.id);
    const grade = screen.grades.get(studentId)?.get(question.id) ?? null;
    return (
      answerNeedsGrade({
        question,
        answer: answer?.answer,
        answeredAt: answer?.submittedAt ?? null,
        grade,
        redoOpen,
      }) ||
      // A handed-in choice answer with no mark is where the Mark button is, so it is a stop too.
      (!redoOpen &&
        hasSubmitted(
          screen.pairs.get(studentId)?.status ?? TestStatus.NotStarted,
        ) &&
        isUnmarkedChoiceAnswer(question, answer?.answer, grade))
    );
  };
  const waitingIds = pickerRows
    .filter((r) => r.group === StudentPickerGroup.NeedsGrading)
    .map((r) => r.id);
  const firstQuestionToGrade =
    selection.mode === GradingMode.Question && !test.isPractice
      ? (questions.find((q) =>
          waitingIds.some((id) => studentAnswerNeedsGrade(id, q, false)),
        ) ?? questions.find((q) => !isMcQuestionType(q.type)))
      : undefined;
  const focusedQuestion =
    requestedQuestion ||
    firstQuestionToGrade ||
    // By student opens the student's first answer that needs a grade, else the first written question; practice has no grades, so the first question the student answered.
    (selection.mode === GradingMode.Student && focused
      ? test.isPractice
        ? questions.find((q) => screen.answers.get(focused.id)?.has(q.id))
        : (questions.find((q) =>
            studentAnswerNeedsGrade(
              focused.id,
              q,
              screen.pairs.get(focused.id)?.redoRequested ?? false,
            ),
          ) ?? questions.find((q) => !isMcQuestionType(q.type)))
      : undefined) ||
    questions[0] ||
    null;

  const studentBoxes = buildStudentBoxes({
    rows: pickerRows,
    question: focusedQuestion ?? { id: "", type: "free_text" },
    answers: screen.answers,
    grades: screen.grades,
    isPractice: test.isPractice,
    requestedStudentId: selection.studentId,
  });

  const currentStudent = studentBoxes.currentId
    ? studentByIdLookup.get(studentBoxes.currentId)
    : undefined;

  const releaseStudents: ReleaseStudent[] = pickerRows.map((row) => ({
    id: row.id,
    name: row.name,
    storedName: row.storedName,
    username: row.username,
    status: releaseStatusOfPair(screen.pairs.get(row.id)),
  }));

  const inGroup = (group: StudentPickerGroup) =>
    pickerRows.filter((r) => r.group === group).length;
  const releaseCounts = {
    graded: inGroup(StudentPickerGroup.Graded),
    waiting: inGroup(StudentPickerGroup.NeedsGrading),
    stillWriting: inGroup(StudentPickerGroup.StillWriting),
    redoRequested: inGroup(StudentPickerGroup.RedoRequested),
    notStarted: inGroup(StudentPickerGroup.NotStarted),
  };

  const choiceQuestionCount = questions.filter(
    (q) => q.type === "single_select" || q.type === "multi_select",
  ).length;
  const offerCorrectAnswers =
    !test.showCorrectAnswerAfterSubmit && !test.correctAnswersReleasedAt;

  // The finish panel shows only while nothing waits, so a link kept from an earlier save falls back to the grade panel.
  const shownStudent =
    selection.mode === GradingMode.Question ? currentStudent : focused;
  const shownGrade =
    shownStudent && focusedQuestion
      ? screen.grades.get(shownStudent.id)?.get(focusedQuestion.id)
      : undefined;
  const savedAgo =
    shownGrade &&
    relativeTimeAgo(shownGrade.updatedAt ?? shownGrade.gradedAt, new Date());
  const finish =
    selection.done &&
    !test.isPractice &&
    shownStudent &&
    focusedQuestion &&
    pickerRows.some((r) => r.group === StudentPickerGroup.Graded) &&
    !pickerRows.some((r) => r.group === StudentPickerGroup.NeedsGrading)
      ? {
          gradeLine: shownGrade
            ? `Your grade: ${shownGrade.score} · saved ${savedAgo}`
            : undefined,
          panel: (
            <FinishPanel
              schoolId={schoolId}
              routeKind={routeKind}
              testTitle={test.title}
              backHref={courseTestHref(courseId, test.id)}
              students={releaseStudents}
              testId={test.id}
              courseId={courseId}
              offerCorrectAnswers={offerCorrectAnswers}
              counts={releaseCounts}
              choiceQuestionCount={choiceQuestionCount}
              savedLine={
                shownGrade
                  ? `${shownStudent.name}'s Q${focusedQuestion.order} saved ${savedAgo}`
                  : ""
              }
            />
          ),
        }
      : undefined;

  const main =
    selection.mode === GradingMode.Question ? (
      focusedQuestion ? (
        <div className="flex h-full min-h-0 flex-col gap-4">
          <StudentRow
            boxes={studentBoxes.boxes}
            currentStudentId={studentBoxes.currentId}
            questionId={focusedQuestion.id}
            testTitle={test.title}
            notStarted={
              pickerRows.filter(
                (r) => r.group === StudentPickerGroup.NotStarted,
              ).length
            }
            basePath={basePath}
            needsOnly={selection.needsOnly ?? false}
            isPractice={test.isPractice}
            isChoice={isMcQuestionType(focusedQuestion.type)}
          />
          {currentStudent ? (
            await GradingDetailQuestion({
              test,
              courseId,
              schoolId,
              question: focusedQuestion,
              student: currentStudent,
              routeKind,
              needsOnly: selection.needsOnly,
              screen,
              finish,
            })
          ) : (
            <p className="mt-4 text-sm text-muted-foreground">
              {orderedStudents.length > 0
                ? "Nobody has submitted yet."
                : "No students enrolled in this course yet."}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          This test has no questions yet.
        </p>
      )
    ) : orderedStudents.length > 0 && questions.length === 0 ? (
      <p className="text-sm text-muted-foreground">
        This test has no questions yet.
      </p>
    ) : focused ? (
      <>
        {(screen.counts?.submitted ?? 0) === 0 && (
          <p className="mb-4 text-sm text-muted-foreground">
            Nobody has submitted yet.
          </p>
        )}
        {
          await GradingDetailStudent({
            test,
            courseId,
            schoolId,
            student: focused,
            questionId: focusedQuestion?.id,
            basePath,
            routeKind,
            needsOnly: selection.needsOnly,
            screen,
            finish,
          })
        }
      </>
    ) : orderedStudents.length > 0 ? (
      <p className="text-sm text-muted-foreground">Nobody has submitted yet.</p>
    ) : (
      <p className="text-sm text-muted-foreground">
        No students enrolled in this course yet.
      </p>
    );

  // Both modes count students fully graded over the students who handed in.
  const progress = {
    numerator: screen.counts?.fullyGraded ?? 0,
    denominator: screen.counts?.submitted ?? 0,
    label: "fully graded",
  };

  // ‹ › step through the students who handed in, in hand-in order.
  const submittedIds = handedInIdsInOrder(pickerRows, screen.pairs);
  const focusedIndex = focused ? submittedIds.indexOf(focused.id) : -1;
  const studentHref = (id: string | undefined) =>
    id === undefined
      ? null
      : gradingHref({
          basePath,
          mode: GradingMode.Student,
          studentId: id,
          needsOnly: selection.needsOnly,
        });
  // A student outside the list opens the first one with › and the last with ‹.
  const previousId =
    focusedIndex === -1
      ? submittedIds[submittedIds.length - 1]
      : submittedIds[focusedIndex - 1];
  const nextId =
    focusedIndex === -1 ? submittedIds[0] : submittedIds[focusedIndex + 1];

  // ‹ › step through the questions in order.
  const questionIndex = questions.findIndex(
    (q) => q.id === focusedQuestion?.id,
  );
  const previousQuestion = questions[questionIndex - 1];
  const nextQuestion = questions[questionIndex + 1];
  const questionHref = (question: Question | undefined) =>
    question === undefined
      ? null
      : gradingHref({
          basePath,
          mode: GradingMode.Question,
          questionId: question.id,
          studentId: currentStudent?.id,
          needsOnly: selection.needsOnly,
        });

  // The back link returns to the page the screen was opened from.
  const backLink =
    routeKind === GradingRouteKind.Hub
      ? { href: "/admin/grading", label: "To grade" }
      : {
          href: buildTestSubmissionsHref(courseId, test.id),
          label: test.title,
        };

  return (
    <StillWritingProvider>
      <GradingScreenLayout
        topBar={
          <GradingTopBar
            backHref={backLink.href}
            backLabel={backLink.label}
            testTitle={
              routeKind === GradingRouteKind.Hub ? test.title : undefined
            }
            pivot={
              <PivotToggle
                mode={selection.mode}
                basePath={basePath}
                studentId={
                  selection.mode === GradingMode.Question
                    ? currentStudent?.id
                    : focused?.id
                }
                questionId={focusedQuestion?.id}
                needsOnly={selection.needsOnly}
              />
            }
            position={
              selection.mode === GradingMode.Student ? (
                <StudentPosition
                  picker={
                    <StudentPicker
                      rows={pickerRows}
                      currentId={focused?.id ?? null}
                      currentName={focused?.name ?? null}
                      currentUsername={focused?.username ?? null}
                      testTitle={test.title}
                      basePath={basePath}
                      needsOnly={selection.needsOnly}
                      isPractice={test.isPractice}
                    />
                  }
                  index={focusedIndex === -1 ? null : focusedIndex + 1}
                  submittedCount={submittedIds.length}
                  previousHref={studentHref(previousId)}
                  nextHref={studentHref(nextId)}
                />
              ) : (
                <QuestionPosition
                  previousHref={questionHref(previousQuestion)}
                  nextHref={questionHref(nextQuestion)}
                  picker={
                    <QuestionPicker
                      questions={questions}
                      current={focusedQuestion}
                      basePath={basePath}
                      studentId={currentStudent?.id}
                      needsOnly={selection.needsOnly}
                    />
                  }
                />
              )
            }
            progress={
              test.isPractice ? null : <GradingProgress {...progress} />
            }
            actions={
              test.isPractice ? (
                <PracticeChip />
              ) : (
                <ReleaseMenu
                  testId={test.id}
                  courseId={courseId}
                  testTitle={test.title}
                  counts={releaseCounts}
                  students={releaseStudents}
                  choiceQuestionCount={choiceQuestionCount}
                  state={gradeReleaseState(test, {
                    releasedTo: screen.counts?.releasedTo ?? 0,
                    fullyGraded: screen.counts?.fullyGraded ?? 0,
                  })}
                  offerGrades={
                    !test.showGradeAfterSubmit && !test.gradesReleasedAt
                  }
                  offerCorrectAnswers={offerCorrectAnswers}
                />
              )
            }
          />
        }
        main={main}
      />
    </StillWritingProvider>
  );
}
