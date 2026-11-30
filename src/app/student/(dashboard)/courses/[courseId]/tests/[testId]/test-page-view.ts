/** Which state the student test page is in; every show/hide gate reads it. */
export enum TestPageView {
  /** A timed test the student has not started: only the Start page shows. */
  StartGate = "start-gate",
  /** Answering, with no redo open. */
  Taking = "taking",
  /** Answering again after the teacher reopened the test. */
  TakingRedo = "taking-redo",
  /** Handed in, grades not out yet: the grey waiting bar. */
  WaitingForGrades = "waiting-for-grades",
  /** Handed in, grades not out yet, with no bar: a practice test or a test with no questions. */
  SubmittedNoBar = "submitted-no-bar",
  /** Released result: result bar, score card and score badges. */
  GradedResult = "graded-result",
  /** Handed-in practice test with grades visible, graded before it became practice: no total, no score badges. */
  PracticeReleased = "practice-released",
  /** Grades visible but no result to draw: no average yet, or no questions. */
  ReleasedNoResult = "released-no-result",
}

/** The facts the page state is worked out from. */
export interface TestPageFacts {
  isSubmitted: boolean;
  hasActiveRedo: boolean;
  isPractice: boolean;
  /** The grade-reveal rule lets this student see their grades. */
  gradesVisible: boolean;
  /** The student's average score exists. */
  hasAverage: boolean;
  questionCount: number;
  /** A time limit is set and the student has not pressed Start. */
  timedAndNotStarted: boolean;
}

/**
 * Works out the page state once, so the bars, cards and answer-key gates agree.
 * @param facts - The submission, redo, grade and test facts for this student.
 * @returns The one state the page is in.
 */
export function testPageView(facts: TestPageFacts): TestPageView {
  const canAnswer = !facts.isSubmitted || facts.hasActiveRedo;
  if (canAnswer) {
    // A test with no questions has nothing to start.
    if (facts.timedAndNotStarted && facts.questionCount > 0) {
      return TestPageView.StartGate;
    }
    return facts.hasActiveRedo ? TestPageView.TakingRedo : TestPageView.Taking;
  }
  if (!facts.gradesVisible) {
    return !facts.isPractice && facts.questionCount > 0
      ? TestPageView.WaitingForGrades
      : TestPageView.SubmittedNoBar;
  }
  // A practice test never shows a result, even one graded before the switch.
  if (facts.isPractice) return TestPageView.PracticeReleased;
  return facts.hasAverage && facts.questionCount > 0
    ? TestPageView.GradedResult
    : TestPageView.ReleasedNoResult;
}

/**
 * Whether the student can still change answers in this state.
 * @param view - The page state.
 */
export function canAnswerIn(view: TestPageView): boolean {
  return (
    view === TestPageView.StartGate ||
    view === TestPageView.Taking ||
    view === TestPageView.TakingRedo
  );
}

/**
 * Whether the test is handed in and its grades are still out of sight.
 * @param view - The page state.
 */
export function awaitsGradesIn(view: TestPageView): boolean {
  return (
    view === TestPageView.WaitingForGrades ||
    view === TestPageView.SubmittedNoBar
  );
}

/**
 * Whether the test is handed in and its grades are visible to the student.
 * @param view - The page state.
 */
export function gradesReleasedIn(view: TestPageView): boolean {
  return (
    view === TestPageView.GradedResult ||
    view === TestPageView.PracticeReleased ||
    view === TestPageView.ReleasedNoResult
  );
}

/**
 * Whether a handed-in bar (result or waiting) is drawn; it carries the test
 * name and badge from 768px up.
 * @param view - The page state.
 */
export function hasHandedInBar(view: TestPageView): boolean {
  return (
    view === TestPageView.GradedResult || view === TestPageView.WaitingForGrades
  );
}
