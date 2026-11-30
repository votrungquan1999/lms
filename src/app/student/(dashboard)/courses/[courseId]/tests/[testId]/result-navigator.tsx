import type { ReactNode } from "react";
import {
  NavigatorBar,
  NavigatorSummary,
  NavigatorTitle,
} from "./question-navigator.ui";
import type { QuestionResult } from "./question-results";
import {
  BackToCourseLink,
  ResultBoxes,
  ResultLegend,
  ResultScore,
} from "./result-navigator.ui";

interface ResultNavigatorProps {
  title: string;
  courseTitle: string;
  courseId: string;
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
          <BackToCourseLink courseId={courseId} />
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
