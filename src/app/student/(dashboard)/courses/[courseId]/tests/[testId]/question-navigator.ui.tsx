"use client";

import { ChevronDown } from "lucide-react";
import { type MouseEventHandler, type ReactNode, useRef } from "react";
import { Button } from "src/components/ui/button";
import { cn } from "src/lib/utils";
import { questionAnchorId } from "./question-anchor";
import {
  JumpOffsetProvider,
  useJumpOffset,
  usePublishJumpOffset,
} from "./question-jump-offset.state";
import {
  useCurrentQuestion,
  useNavigatorFold,
} from "./question-navigator.state";
import { useFlags } from "./test-taking.state";

/**
 * The bar itself: pinned under the student top bar while the student scrolls.
 * @param children - The bar's rows (title and count, then the question boxes).
 */
export function NavigatorBar({ children }: { children: ReactNode }) {
  const barRef = useRef<HTMLElement>(null);
  const offset = usePublishJumpOffset(barRef);
  return (
    <nav
      ref={barRef}
      aria-label="Question navigator"
      className={cn(
        "border-b bg-background px-2 py-3 shadow-sm",
        "sticky top-[var(--student-top-bar-height,0px)] z-10 grid gap-2",
      )}
    >
      <JumpOffsetProvider value={offset}>{children}</JumpOffsetProvider>
    </nav>
  );
}

/**
 * First row of the bar: test name and course on the left, count, timer and
 * the phone "Questions" button on the right.
 * @param children - The row's items.
 */
export function NavigatorSummary({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
      {children}
    </div>
  );
}

/**
 * The test name, its course and a "Practice" badge on practice tests. Plain
 * text so the bar's only links are the question boxes.
 * @param title - The test name.
 * @param courseTitle - The course the test belongs to.
 * @param isPractice - Whether to show the "Practice" badge.
 */
export function NavigatorTitle({
  title,
  courseTitle,
  isPractice,
}: {
  title: string;
  courseTitle: string;
  isPractice: boolean;
}) {
  return (
    <div className="min-w-0 flex-1 basis-48">
      <div className="flex items-center gap-2">
        <span className="min-w-0 font-semibold wrap-anywhere">{title}</span>
        {isPractice && (
          <span className="shrink-0 rounded-full border px-2 text-xs">
            Practice
          </span>
        )}
      </div>
      <div className="text-xs text-muted-foreground wrap-anywhere">
        {courseTitle}
      </div>
    </div>
  );
}

/**
 * The "N / M answered" status line, with the answered number in bold.
 * @param answered - How many questions have a saved answer.
 * @param total - How many questions the test has.
 */
export function NavigatorCount({
  answered,
  total,
}: {
  answered: number;
  total: number;
}) {
  return (
    <output className="text-muted-foreground">
      <strong className="font-semibold text-foreground">{answered}</strong> /{" "}
      {total} answered
    </output>
  );
}

/** One muted line saying what a box's fill means. */
export function NavigatorLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <LegendItem swatch="border-primary bg-primary">Answered</LegendItem>
      <LegendItem swatch="bg-background">Not answered</LegendItem>
      <LegendItem swatch="border-amber-400 bg-amber-400">Flagged</LegendItem>
    </p>
  );
}

function LegendItem({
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
 * Wrapping row of numbered question boxes.
 * @param children - One `NavigatorBox` per question.
 */
export function NavigatorBoxes({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1">{children}</div>;
}

/**
 * One box per question, the one on screen ringed. Reads which question is
 * current from the page's scroll position.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 */
export function NavigatorQuestionBoxes({
  questions,
  answeredIds,
}: {
  questions: { id: string; order: number }[];
  answeredIds: string[];
}) {
  const current = useCurrentQuestion(
    questions.map((q) => q.order),
    useJumpOffset(),
  );
  const { isFlagged } = useFlags();
  return (
    <NavigatorBoxes>
      {questions.map((q) => {
        const answered = answeredIds.includes(q.id);
        const isCurrent = q.order === current;
        const flagged = isFlagged(q.id);
        return (
          <NavigatorBox
            key={q.id}
            href={`#${questionAnchorId(q.order)}`}
            label={`Question ${q.order}, ${answered ? "answered" : "not answered"}${flagged ? ", flagged" : ""}${isCurrent ? ", current" : ""}`}
            answered={answered}
            current={isCurrent}
            flagged={flagged}
          >
            {q.order}
          </NavigatorBox>
        );
      })}
    </NavigatorBoxes>
  );
}

/**
 * One question's box: filled once its answer is saved, ringed while it is the
 * question on screen.
 * @param href - Link to the question on the page.
 * @param label - Spoken name, saying whether the question is answered and current.
 * @param answered - Whether the question has a saved answer.
 * @param current - Whether the question is the one on screen.
 * @param flagged - Whether the student flagged the question; shown as an amber corner.
 * @param onClick - Runs when the box is clicked, for boxes that do more than jump with the link.
 * @param children - The question number shown in the box.
 */
export function NavigatorBox({
  href,
  label,
  answered,
  current,
  flagged,
  onClick,
  children,
}: {
  href: string;
  label: string;
  answered: boolean;
  current: boolean;
  flagged: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-label={label}
      aria-current={current}
      className={cn(
        "rounded-[6px] border text-xs font-medium tabular-nums",
        "relative grid size-7 place-items-center overflow-hidden",
        answered
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-background text-muted-foreground hover:bg-muted",
        current && "font-bold outline-2 outline-offset-1 outline-primary",
        current && !answered && "border-primary text-primary",
      )}
    >
      {children}
      {flagged && (
        <span
          aria-hidden
          className="absolute top-0 right-0 size-0 border-t-[9px] border-l-[9px] border-t-amber-400 border-l-transparent"
        />
      )}
    </a>
  );
}

/**
 * Phone-only button that shows or hides the question boxes.
 * @param children - The button's label.
 */
export function NavigatorFoldToggle({ children }: { children: ReactNode }) {
  const { isOpen, toggle } = useNavigatorFold();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-expanded={isOpen}
      onClick={toggle}
      className="md:hidden"
    >
      {children}
      <ChevronDown className={cn("size-4", isOpen && "rotate-180")} />
    </Button>
  );
}

/**
 * The question boxes: always shown from tablet width up, folded on phones
 * until opened. Picking a box folds them again so they don't cover the question.
 * @param children - The boxes.
 */
export function NavigatorFoldPanel({ children }: { children: ReactNode }) {
  const { isOpen, close } = useNavigatorFold();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: listens for clicks bubbling up from the box links inside
    // biome-ignore lint/a11y/useKeyWithClickEvents: the links inside already handle Enter
    <div
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("a")) close();
      }}
      className={cn(isOpen ? "block" : "hidden", "md:block")}
    >
      {children}
    </div>
  );
}
