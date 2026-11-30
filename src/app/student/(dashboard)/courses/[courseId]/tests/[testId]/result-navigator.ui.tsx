"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "src/components/ui/button";
import { cn } from "src/lib/utils";
import { questionAnchorId } from "./question-anchor";
import { useJumpOffset } from "./question-jump-offset.state";
import { useCurrentQuestion } from "./question-navigator.state";
import { NavigatorBoxes } from "./question-navigator.ui";
import type { QuestionResult, QuestionResultKind } from "./question-results";

const RESULT_WORDS: Record<QuestionResultKind, string> = {
  full: "full marks",
  partial: "partly right",
  wrong: "wrong",
  "not-graded-yet": "not graded yet",
};

// Full class strings so Tailwind's JIT keeps them.
const RESULT_BOX_CLASS: Record<QuestionResultKind, string> = {
  full: "border-success bg-success text-success-foreground",
  partial: "border-warning bg-warning text-warning-foreground",
  wrong: "border-destructive bg-destructive text-white",
  "not-graded-yet": "bg-muted text-muted-foreground",
};

/**
 * The test score as the number and "/ 100" in two pieces. Testing-library's
 * getByText("80 / 100") then finds only a card badge; Playwright's getByText
 * still matches this paragraph, so e2e lookups target the badge element.
 * @param score - The test score, a whole number.
 */
export function ResultScore({ score }: { score: number }) {
  return (
    <p className="text-muted-foreground">
      <span className="text-2xl font-bold text-primary">{score}</span>{" "}
      <span>/ 100</span>
    </p>
  );
}

/**
 * Outline button link to the course page.
 * @param courseId - The course to go back to.
 */
export function BackToCourseLink({ courseId }: { courseId: string }) {
  return (
    <Button asChild variant="outline" className="min-h-11">
      <Link href={`/student/courses/${courseId}`}>Back to course</Link>
    </Button>
  );
}

/**
 * One muted line saying what a box's colour means.
 * @param showNotGradedYet - Whether a box is waiting for its grade.
 */
export function ResultLegend({
  showNotGradedYet,
}: {
  showNotGradedYet: boolean;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <LegendItem kind="full">Full marks</LegendItem>
      <LegendItem kind="partial">Partly right</LegendItem>
      <LegendItem kind="wrong">Wrong</LegendItem>
      {showNotGradedYet && (
        <LegendItem kind="not-graded-yet">Not graded yet</LegendItem>
      )}
    </p>
  );
}

/**
 * One legend entry: a swatch in the result's box colour and its name.
 * @param kind - The result the swatch stands for.
 * @param children - The result's name.
 */
function LegendItem({
  kind,
  children,
}: {
  kind: QuestionResultKind;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <span
        aria-hidden
        className={cn("size-3 rounded-sm border", RESULT_BOX_CLASS[kind])}
      />
      {children}
    </span>
  );
}

/**
 * One box per question, coloured by its result, the one on screen ringed. On a
 * phone the boxes stop at about 3 rows and scroll inside, keeping the ringed
 * box in view.
 * @param results - Each question's order, score and result.
 */
export function ResultBoxes({
  results,
}: {
  results: Pick<QuestionResult, "id" | "order" | "score" | "result">[];
}) {
  const current = useCurrentQuestion(
    results.map((r) => r.order),
    useJumpOffset(),
  );
  const areaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Moves the area's own scroll, never the window's.
    const area = areaRef.current;
    const box = area?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!area || !box) return;
    if (box.offsetTop < area.scrollTop) {
      area.scrollTop = box.offsetTop;
    } else if (
      box.offsetTop + box.offsetHeight >
      area.scrollTop + area.clientHeight
    ) {
      area.scrollTop = box.offsetTop + box.offsetHeight - area.clientHeight;
    }
  }, [current]);
  return (
    <div
      ref={areaRef}
      className="relative max-md:max-h-[92px] max-md:overflow-y-auto"
    >
      <NavigatorBoxes>
        {results.map(({ id, order, score, result }) => {
          const spoken =
            score === null
              ? `Question ${order}, ${RESULT_WORDS[result]}`
              : `Question ${order}: ${score} / 100, ${RESULT_WORDS[result]}`;
          const isCurrent = order === current;
          return (
            <a
              key={id}
              href={`#${questionAnchorId(order)}`}
              aria-label={isCurrent ? `${spoken}, current` : spoken}
              aria-current={isCurrent}
              title={spoken}
              className={cn(
                "grid size-7 place-items-center rounded-[6px] border text-xs font-medium tabular-nums",
                RESULT_BOX_CLASS[result],
                isCurrent &&
                  "font-bold outline-2 outline-offset-1 outline-primary",
              )}
            >
              {order}
            </a>
          );
        })}
      </NavigatorBoxes>
    </div>
  );
}
