import type { Db } from "mongodb";
import type { AnswerDocument } from "src/lib/answer-service";
import type { GradeDocument } from "src/lib/grade-service";
import type { PairGradingResult } from "src/lib/grading-count-service";
import { needsGrade } from "src/lib/needs-grade";
import type { QuestionDocument } from "src/lib/question-service";
import { relativeDay } from "src/lib/relative-time";
import type { Student } from "src/lib/student-service";
import type { TestDocument } from "src/lib/test-service";
import { TestStatus } from "src/lib/test-status-service";
import type { TestSubmissionDocument } from "src/lib/test-submission-service";
import { weightedMeanScore } from "src/lib/weighted-mean-score";

/** What the Submissions table shows for one enrolled student; every cell is preformatted. */
export interface SubmissionRow {
  studentId: string;
  name: string;
  /** The name stored when the account was made; the search also matches it. */
  storedName: string;
  username: string;
  status:
    | "waiting"
    | "graded"
    | "writing"
    | "redoRequested"
    | "notStarted"
    | "submitted";
  /** "Submitted today", "2 of 5 answered", or empty. */
  note: string;
  choice: string;
  handGraded: string;
  total: string;
  studentsSee: string;
  action: "grade" | "review" | null;
  /** Whether the teacher can tick this student to release her grade. */
  releasable: boolean;
}

/** How one question stands among the students who handed in. */
export interface QuestionProgress {
  questionId: string;
  order: number;
  type: QuestionDocument["type"];
  /** autoGraded: choice. graded: every answer graded or none answered. waiting: no answer graded. mixed: some of each. */
  state: "autoGraded" | "graded" | "waiting" | "mixed";
  /** Handed-in answers still without a grade. */
  waiting: number;
  /** Handed-in answers with a grade. */
  graded: number;
}

export interface ByQuestionSummary {
  questions: QuestionProgress[];
  /** Students who handed in, assumed hand-ins included. */
  submittedCount: number;
  /** Answers waiting, summed over the hand-graded questions. */
  waitingTotal: number;
}

export interface TestSubmissionsRead {
  rows: SubmissionRow[];
  byQuestion: ByQuestionSummary;
}

export interface ReadTestSubmissionsInput {
  db: Db;
  test: Pick<
    TestDocument,
    | "id"
    | "isPractice"
    | "showCorrectAnswerAfterSubmit"
    | "correctAnswersReleasedAt"
    | "showGradeAfterSubmit"
    | "gradesReleasedAt"
  >;
  /** The test's live questions. */
  questions: Pick<QuestionDocument, "id" | "type" | "weight" | "order">[];
  students: Pick<Student, "id" | "name" | "storedName" | "username">[];
  /** The school's grading pairs; the ones of other tests are ignored. */
  pairs: PairGradingResult[];
  /** Students whose grade the teacher may release one by one; the caller decides who, since that rule lives in the page layer. */
  releasableStudentIds: ReadonlySet<string>;
  now: Date;
}

const NONE = "—";

/** Whole numbers plain, anything else with one decimal. */
function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Oldest hand-in first; a row without one goes after those with one. */
function compareHandInTime(a: Date | null, b: Date | null): number {
  if (a && b) return a.getTime() - b.getTime();
  if (a) return -1;
  if (b) return 1;
  return 0;
}

/** Rows sort by group first, then by the group's own key, then by id. */
const GROUP_ORDER: Record<SubmissionRow["status"], number> = {
  waiting: 0,
  submitted: 0,
  graded: 1,
  writing: 2,
  redoRequested: 3,
  notStarted: 4,
};

/**
 * Reads the Submissions table for one test: two batch reads whatever the
 * number of students, plus the stored hand-ins only while a redo is open,
 * pivoted in memory with the school's grading pairs.
 */
export async function readTestSubmissions({
  db,
  test,
  questions,
  students,
  pairs,
  releasableStudentIds,
  now,
}: ReadTestSubmissionsInput): Promise<TestSubmissionsRead> {
  const testId = test.id;
  // Answers and grades of deleted questions stay stored; only live ones count
  const typeById = new Map(questions.map((q) => [q.id, q.type]));
  const live = (questionId: string) => typeById.has(questionId);

  const [grades, answers] = await Promise.all([
    db
      .collection<GradeDocument>("grade")
      .find({ testId })
      .project<
        Pick<
          GradeDocument,
          | "studentId"
          | "questionId"
          | "score"
          | "gradedAt"
          | "updatedAt"
          | "gradedAnswerAt"
        >
      >({
        _id: 0,
        studentId: 1,
        questionId: 1,
        score: 1,
        gradedAt: 1,
        updatedAt: 1,
        gradedAnswerAt: 1,
      })
      .sort({ gradedAt: -1 })
      .toArray(),
    // Which questions each student answered, and when last, is all the table needs from answers
    db
      .collection<AnswerDocument>("answer")
      .aggregate<{ _id: { s: string; q: string }; latestAt: Date }>([
        { $match: { testId } },
        {
          $group: {
            _id: { s: "$studentId", q: "$questionId" },
            latestAt: { $max: "$submittedAt" },
          },
        },
      ])
      .toArray(),
  ]);

  // A redo keeps her old grade visible to her when her hand-in was released to her alone, which only her stored hand-in says
  const releasedToHer = new Set<string>();
  const anyRedo =
    !test.isPractice &&
    pairs.some((pair) => pair.testId === testId && pair.redoRequested);
  if (anyRedo) {
    const handIns = await db
      .collection<TestSubmissionDocument>("test_submission")
      .find({ testId, deletedAt: null })
      .project<Pick<TestSubmissionDocument, "studentId" | "releasedAt">>({
        _id: 0,
        studentId: 1,
        releasedAt: 1,
      })
      .toArray();
    for (const handIn of handIns) {
      if (handIn.releasedAt) releasedToHer.add(handIn.studentId);
    }
  }

  // Newest grade first, so the first one seen per question wins
  const gradeByPair = new Map<string, (typeof grades)[number]>();
  for (const g of grades) {
    if (!live(g.questionId)) continue;
    const key = `${g.studentId}|${g.questionId}`;
    if (!gradeByPair.has(key)) gradeByPair.set(key, g);
  }
  const scoreByPair = new Map(
    [...gradeByPair].map(([key, g]) => [key, g.score]),
  );
  const answeredByStudent = new Map<string, Set<string>>();
  const latestAnswerAt = new Map<string, Date>();
  for (const a of answers) {
    if (!live(a._id.q)) continue;
    const set = answeredByStudent.get(a._id.s) ?? new Set<string>();
    set.add(a._id.q);
    answeredByStudent.set(a._id.s, set);
    latestAnswerAt.set(`${a._id.s}|${a._id.q}`, a.latestAt);
  }
  // The shared rule: no grade, or an answer newer than the one its grade describes, still waits
  const stillWaits = (studentId: string, questionId: string) =>
    needsGrade({
      answered: true,
      latestAnswerAt: latestAnswerAt.get(`${studentId}|${questionId}`) ?? null,
      grade: gradeByPair.get(`${studentId}|${questionId}`) ?? null,
      redoOpen: false,
    });

  const choiceIds = questions
    .filter((q) => q.type === "single_select" || q.type === "multi_select")
    .map((q) => q.id);
  const handIds = questions
    .filter((q) => q.type === "free_text" || q.type === "image_answer")
    .map((q) => q.id);
  const answersOpen = Boolean(
    test.showCorrectAnswerAfterSubmit || test.correctAnswersReleasedAt,
  );
  const studentById = new Map(students.map((s) => [s.id, s]));

  const entries: { row: SubmissionRow; submittedAt: Date | null }[] = [];
  for (const pair of pairs) {
    const student = studentById.get(pair.studentId);
    if (pair.testId !== testId || !student) continue;
    const answered = answeredByStudent.get(student.id) ?? new Set<string>();
    const submitted =
      pair.status === TestStatus.Submitted || pair.status === TestStatus.Graded;

    // The counts hold her old hand-in while the redo is open, so she reads In progress with her hand-in time kept
    const redoOpen =
      !test.isPractice &&
      pair.redoRequested &&
      pair.status === TestStatus.InProgress &&
      pair.submittedAt !== null;

    let status: SubmissionRow["status"];
    if (redoOpen) {
      status = "redoRequested";
    } else if (pair.status === TestStatus.Submitted) {
      // A practice hand-in is never graded, so nothing waits
      status = test.isPractice ? "submitted" : "waiting";
    } else if (pair.status === TestStatus.Graded) status = "graded";
    else if (pair.status === TestStatus.InProgress) status = "writing";
    else status = "notStarted";

    let note = "";
    if (redoOpen) {
      note = "Grades kept until the redo is handed in";
    } else if (submitted && pair.submittedAt) {
      note = `Submitted ${relativeDay(pair.submittedAt, now)}`;
    } else if (status === "writing") {
      note = `${answered.size} of ${questions.length} answered`;
    }

    let choice = NONE;
    let handGraded = NONE;
    let total = NONE;
    let studentsSee = NONE;
    if (test.isPractice) {
      if (submitted) studentsSee = "Answers as they go";
    } else if (redoOpen) {
      // The student page keeps showing her old grade while the redo is open, under the same gate as any grade
      const everyAnswerGraded = [...answered].every((questionId) =>
        scoreByPair.has(`${student.id}|${questionId}`),
      );
      const gradeOpen =
        everyAnswerGraded &&
        Boolean(
          test.showGradeAfterSubmit ||
            test.gradesReleasedAt ||
            releasedToHer.has(student.id),
        );
      if (gradeOpen) studentsSee = answersOpen ? "Grade + answers" : "Grade";
      else studentsSee = answersOpen ? "Answers only" : "Nothing yet";
    } else if (submitted) {
      const earned = choiceIds.reduce(
        (sum, id) => sum + (scoreByPair.get(`${student.id}|${id}`) ?? 0) / 100,
        0,
      );
      // An inferred hand-in has no auto-grades until it is written
      if (choiceIds.length > 0 && !pair.assumedHandIn) {
        choice = `${formatScore(earned)} / ${choiceIds.length}`;
      }
      const handAnswered = handIds.filter((id) => answered.has(id));
      const handDone = handAnswered.filter((id) => !stillWaits(student.id, id));
      if (handIds.length > 0) {
        // Every written question counts; a skipped one is named, not hidden
        const blank = handIds.length - handAnswered.length;
        handGraded =
          blank === handIds.length
            ? "All blank"
            : `${handDone.length} of ${handIds.length} graded${
                blank > 0 ? ` · ${blank} blank` : ""
              }`;
      }
      if (status === "graded" && !pair.assumedHandIn) {
        const studentScores = new Map(
          questions.flatMap((q) => {
            const score = scoreByPair.get(`${student.id}|${q.id}`);
            return score === undefined ? [] : [[q.id, score] as const];
          }),
        );
        total = `${weightedMeanScore(questions, studentScores)}/100`;
      }
      if (status === "graded" && !pair.gradedHidden) {
        studentsSee = answersOpen ? "Grade + answers" : "Grade";
      } else {
        studentsSee = answersOpen ? "Answers only" : "Nothing yet";
      }
    }

    entries.push({
      submittedAt: pair.submittedAt,
      row: {
        studentId: student.id,
        name: student.name,
        storedName: student.storedName,
        username: student.username,
        status,
        note,
        choice,
        handGraded,
        total,
        studentsSee,
        action:
          status === "waiting"
            ? "grade"
            : status === "graded"
              ? "review"
              : null,
        releasable: !redoOpen && releasableStudentIds.has(student.id),
      },
    });
  }

  entries.sort((a, b) => {
    const group = GROUP_ORDER[a.row.status] - GROUP_ORDER[b.row.status];
    if (group !== 0) return group;
    // Waiting and Graded run oldest hand-in first, the rest by name; one key
    // per group keeps the order total when only some rows have a hand-in time
    if (GROUP_ORDER[a.row.status] <= GROUP_ORDER.graded) {
      const byTime = compareHandInTime(a.submittedAt, b.submittedAt);
      if (byTime !== 0) return byTime;
    } else {
      const byName = a.row.name.localeCompare(b.row.name);
      if (byName !== 0) return byName;
    }
    return a.row.studentId.localeCompare(b.row.studentId);
  });

  // Per question, over the students who handed in (assumed hand-ins too)
  const handedIn = pairs.filter(
    (pair) =>
      pair.testId === testId &&
      (pair.status === TestStatus.Submitted ||
        pair.status === TestStatus.Graded),
  );
  let waitingTotal = 0;
  const progress: QuestionProgress[] = questions.map((q) => {
    if (q.type === "single_select" || q.type === "multi_select") {
      return {
        questionId: q.id,
        order: q.order,
        type: q.type,
        state: "autoGraded",
        waiting: 0,
        graded: 0,
      };
    }
    let waiting = 0;
    let graded = 0;
    for (const pair of handedIn) {
      if (!answeredByStudent.get(pair.studentId)?.has(q.id)) continue;
      if (stillWaits(pair.studentId, q.id)) waiting++;
      else graded++;
    }
    waitingTotal += waiting;
    // A question nobody answered has nothing waiting, so it counts as graded
    let state: QuestionProgress["state"] = "graded";
    if (waiting > 0) state = graded > 0 ? "mixed" : "waiting";
    return {
      questionId: q.id,
      order: q.order,
      type: q.type,
      state,
      waiting,
      graded,
    };
  });

  return {
    rows: entries.map((e) => e.row),
    byQuestion: {
      questions: progress,
      submittedCount: handedIn.length,
      waitingTotal,
    },
  };
}
