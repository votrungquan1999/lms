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
export const RESULT_BOX_CLASS: Record<QuestionResultKind, string> = {
  full: "border-success bg-success text-success-foreground",
  partial: "border-warning bg-warning text-warning-foreground",
  wrong: "border-destructive bg-destructive text-white",
  "not-graded-yet": "bg-muted text-muted-foreground",
};

// A blank question is dashed so it reads apart from an answered, ungraded one.
const BLANK_BOX_CLASS = "border-dashed bg-background text-muted-foreground";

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
      <LegendItem swatch={RESULT_BOX_CLASS.full}>Full marks</LegendItem>
      <LegendItem swatch={RESULT_BOX_CLASS.partial}>Partly right</LegendItem>
      <LegendItem swatch={RESULT_BOX_CLASS.wrong}>Wrong</LegendItem>
      {showNotGradedYet && (
        <LegendItem swatch={RESULT_BOX_CLASS["not-graded-yet"]}>
          Not graded yet
        </LegendItem>
      )}
    </p>
  );
}

/**
 * One entry: a swatch in a box colour and its name.
 * @param swatch - The box classes the swatch copies.
 * @param children - The name of what the colour means.
 */
export function LegendItem({
  swatch,
  children,
}: {
  swatch: string;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <span aria-hidden className={cn("size-3 rounded-sm border", swatch)} />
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
  return (
    <BoxStrip>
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
    </BoxStrip>
  );
}

/**
 * Holds a bar's boxes: on a phone it stops at about 3 rows and scrolls inside,
 * keeping the ringed box in view.
 * @param children - The boxes, re-rendered whenever the ringed one changes.
 */
function BoxStrip({ children }: { children: ReactNode }) {
  const areaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Runs after every render so a new ringed box is brought into view; moves the area's own scroll, never the window's.
    const area = areaRef.current;
    const box = area?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!area || !box) return;
    // Keeps the ring's 3px reach inside the area, not just the box.
    const ring = 3;
    if (box.offsetTop - ring < area.scrollTop) {
      area.scrollTop = box.offsetTop - ring;
    } else if (
      box.offsetTop + box.offsetHeight + ring >
      area.scrollTop + area.clientHeight
    ) {
      area.scrollTop =
        box.offsetTop + box.offsetHeight + ring - area.clientHeight;
    }
  });
  return (
    <div
      ref={areaRef}
      // 3px padding lets the ring outside the boxes show; 98px is 3 rows of 28px boxes with 4px gaps plus that padding.
      className="relative max-md:max-h-[98px] max-md:overflow-y-auto max-md:p-[3px]"
    >
      {children}
    </div>
  );
}

/** One question as the waiting bar draws it: its number and whether it was answered. */
export interface WaitingQuestion {
  order: number;
  answered: boolean;
}

/**
 * One line saying what a waiting box's look means; each entry is listed only
 * when a box looks that way.
 * @param showNotGradedYet - Whether an answered question is waiting.
 * @param showLeftBlank - Whether a box was left blank.
 */
export function WaitingLegend({
  showNotGradedYet,
  showLeftBlank,
}: {
  showNotGradedYet: boolean;
  showLeftBlank: boolean;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {showNotGradedYet && (
        <LegendItem swatch={RESULT_BOX_CLASS["not-graded-yet"]}>
          Not graded yet
        </LegendItem>
      )}
      {showLeftBlank && (
        <LegendItem swatch={BLANK_BOX_CLASS}>Left blank</LegendItem>
      )}
    </p>
  );
}

/**
 * One grey box per question, a dashed one for a blank question, the one on
 * screen ringed. Draws only whether a question was answered.
 * @param questions - Each question's number and whether it was answered.
 */
export function WaitingBoxes({ questions }: { questions: WaitingQuestion[] }) {
  const current = useCurrentQuestion(
    questions.map((q) => q.order),
    useJumpOffset(),
  );
  return (
    <BoxStrip>
      <NavigatorBoxes>
        {questions.map(({ order, answered }) => {
          const spoken = answered
            ? `Question ${order}, answered, not graded yet`
            : `Question ${order}, left blank`;
          const isCurrent = order === current;
          return (
            <a
              key={order}
              href={`#${questionAnchorId(order)}`}
              aria-label={isCurrent ? `${spoken}, current` : spoken}
              aria-current={isCurrent}
              title={spoken}
              className={cn(
                "grid size-7 place-items-center rounded-[6px] border text-xs font-medium tabular-nums",
                answered ? RESULT_BOX_CLASS["not-graded-yet"] : BLANK_BOX_CLASS,
                isCurrent &&
                  "font-bold outline-2 outline-offset-1 outline-primary",
              )}
            >
              {order}
            </a>
          );
        })}
      </NavigatorBoxes>
    </BoxStrip>
  );
}
