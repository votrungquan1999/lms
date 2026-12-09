import type { ReactNode } from "react";
import { NavigatorSheetProvider } from "./question-navigator.state";
import {
  NavigatorBar,
  NavigatorBoxesPanel,
  NavigatorCount,
  NavigatorLegend,
  NavigatorQuestionBoxes,
  NavigatorQuestionsSheet,
  NavigatorSummary,
  NavigatorTitle,
  ResumeAtFirstUnanswered,
} from "./question-navigator.ui";

interface NavigatorQuestion {
  id: string;
  order: number;
}

interface QuestionNavigatorProps {
  title: string;
  courseTitle: string;
  isPractice: boolean;
  questions: NavigatorQuestion[];
  /** Questions with a saved answer. */
  answeredIds: Set<string>;
  /** The status badge shown beside the name, at every width. */
  badge?: ReactNode;
  /** The live countdown, on a timed test. */
  timer?: ReactNode;
  /** The "Submit test" button, while the student can still answer. */
  submit?: ReactNode;
}

/**
 * Bar pinned to the top of the test page while the student can answer: the
 * answered count and one box per question, filled once its answer is saved.
 * On phones the boxes sit behind a "Questions" button that opens a sheet.
 * @param title - The test name.
 * @param courseTitle - The course the test belongs to.
 * @param isPractice - Whether to badge the test as practice.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 * @param badge - The status badge to show beside the test name.
 * @param timer - The countdown to show beside the count, if the test is timed.
 * @param submit - The "Submit test" button to show beside the timer.
 */
export function QuestionNavigator({
  title,
  courseTitle,
  isPractice,
  questions,
  answeredIds,
  badge,
  timer,
  submit,
}: QuestionNavigatorProps) {
  const answered = questions
    .filter((q) => answeredIds.has(q.id))
    .map((q) => q.id);

  return (
    <NavigatorSheetProvider>
      <NavigatorBar>
        <NavigatorSummary>
          <NavigatorTitle
            title={title}
            courseTitle={courseTitle}
            isPractice={isPractice}
            badge={badge}
            badgeOnPhone
          />
          <NavigatorCount answered={answered.length} total={questions.length} />
          {timer}
          {submit && <div className="hidden md:block">{submit}</div>}
          {questions.length > 0 && (
            <NavigatorQuestionsSheet
              questions={questions}
              answeredIds={answered}
            />
          )}
        </NavigatorSummary>
        <NavigatorBoxesPanel>
          <NavigatorLegend />
          <NavigatorQuestionBoxes
            questions={questions}
            answeredIds={answered}
          />
        </NavigatorBoxesPanel>
      </NavigatorBar>
      <ResumeAtFirstUnanswered questions={questions} answeredIds={answered} />
    </NavigatorSheetProvider>
  );
}
