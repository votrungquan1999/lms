import type { ReactNode } from "react";
import {
  NavigatorBar,
  NavigatorBoxesPanel,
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
 */
export function ResultNavigator({
  title,
  courseTitle,
  courseId,
  isPractice,
  badge,
  score,
  results,
}: ResultNavigatorProps) {
  return (
    <NavigatorBar>
      <NavigatorSummary>
        <NavigatorTitle
          title={title}
          courseTitle={courseTitle}
          isPractice={isPractice}
          badge={badge}
        />
        <ResultScore score={score} />
        <BackToCourseLink courseId={courseId} />
      </NavigatorSummary>
      <NavigatorBoxesPanel>
        <ResultLegend
          showNotGradedYet={results.some((r) => r.result === "not-graded-yet")}
        />
        <ResultBoxes results={results} />
      </NavigatorBoxesPanel>
    </NavigatorBar>
  );
}
