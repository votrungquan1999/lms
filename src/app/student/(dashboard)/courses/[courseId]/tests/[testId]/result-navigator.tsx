import type { ReactNode } from "react";
import type { StudentOrigin } from "../../../../href";
import {
  NavigatorBar,
  NavigatorSummary,
  NavigatorTitle,
} from "./question-navigator.ui";
import type { QuestionResult } from "./question-results";
import {
  BackLink,
  ResultBoxes,
  ResultLegend,
  ResultScore,
  WaitingBoxes,
  WaitingLegend,
  type WaitingQuestion,
} from "./result-navigator.ui";

interface ResultNavigatorProps {
  title: string;
  courseTitle: string;
  courseId: string;
  /** The page the test was opened from, for the back link. */
  from?: StudentOrigin;
  isPractice: boolean;
  /** The test's status badge, shown beside the name from 768px up. */
  badge: ReactNode;
  /** The test score, a whole number out of 100. */
  score: number;
  /** Only what the boxes draw; never the question or the answer. */
  results: Pick<QuestionResult, "id" | "order" | "score" | "result">[];
  /** Extra classes for the bar's root, e.g. a phone order. */
  className?: string;
}

/**
 * Bar pinned to the top of a graded result: the test score, one box per
 * question coloured by how it went, and a link back to the course.
 * @param title - The test name.
 * @param courseTitle - The course the test belongs to.
 * @param courseId - The course to link back to.
 * @param from - The page the test was opened from, if any.
 * @param isPractice - Whether to badge the test as practice.
 * @param badge - The test's status badge.
 * @param score - The test score out of 100.
 * @param results - Each question's order, score and result.
 * @param className - Extra classes for the bar's root.
 */
export function ResultNavigator({
  title,
  courseTitle,
  courseId,
  from,
  isPractice,
  badge,
  score,
  results,
  className,
}: ResultNavigatorProps) {
  return (
    <NavigatorBar className={className}>
      <NavigatorSummary>
        {/* A phone's strip is the score and the boxes; the header keeps the name. */}
        <div className="max-md:hidden md:contents">
          <NavigatorTitle
            title={title}
            courseTitle={courseTitle}
            isPractice={isPractice}
            badge={badge}
          />
        </div>
        <ResultScore score={score} />
        <div className="max-md:hidden">
          <BackLink courseId={courseId} from={from} />
        </div>
      </NavigatorSummary>
      <div className="grid gap-2">
        <div className="max-md:hidden">
          <ResultLegend
            showNotGradedYet={results.some(
              (r) => r.result === "not-graded-yet",
            )}
          />
        </div>
        <ResultBoxes results={results} />
      </div>
    </NavigatorBar>
  );
}

interface WaitingNavigatorProps {
  title: string;
  courseTitle: string;
  courseId: string;
  from?: StudentOrigin;
  badge: ReactNode;
  questions: WaitingQuestion[];
}

/**
 * Bar pinned to the top of a handed-in test whose grades are not out. It takes
 * only question numbers and whether each was answered, so nothing about
 * grading can reach it.
 * @param title - The test name.
 * @param courseTitle - The course the test belongs to.
 * @param courseId - The course to link back to.
 * @param from - The page the test was opened from, if any.
 * @param badge - The test's status badge.
 * @param questions - Each question's number and whether it was answered.
 */
export function WaitingNavigator({
  title,
  courseTitle,
  courseId,
  from,
  badge,
  questions,
}: WaitingNavigatorProps) {
  return (
    <NavigatorBar>
      {/* A phone's strip is the legend and the boxes; the header keeps the name. The whole row hides so it leaves no gap above the legend. */}
      <NavigatorSummary className="max-md:hidden">
        <div className="md:contents">
          <NavigatorTitle
            title={title}
            courseTitle={courseTitle}
            isPractice={false}
            badge={badge}
          />
        </div>
        <div>
          <BackLink courseId={courseId} from={from} />
        </div>
      </NavigatorSummary>
      <div className="grid gap-2">
        <WaitingLegend
          showNotGradedYet={questions.some((q) => q.answered)}
          showLeftBlank={questions.some((q) => !q.answered)}
        />
        <WaitingBoxes questions={questions} />
      </div>
    </NavigatorBar>
  );
}
