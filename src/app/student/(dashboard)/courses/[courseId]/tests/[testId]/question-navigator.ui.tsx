"use client";

import { ChevronDown, XIcon } from "lucide-react";
import { type MouseEventHandler, type ReactNode, useRef } from "react";
import { Button } from "src/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "src/components/ui/sheet";
import { cn } from "src/lib/utils";
import { questionAnchorId } from "./question-anchor";
import {
  JumpOffsetProvider,
  useJumpOffset,
  usePublishJumpOffset,
} from "./question-jump-offset.state";
import {
  useCurrentQuestion,
  useNavigatorSheet,
  useResumeAtFirstUnanswered,
} from "./question-navigator.state";
import { useFlags, useSubmitCheck } from "./test-taking.state";

/**
 * The bar itself: pinned under the student top bar while the student scrolls.
 * @param children - The bar's rows (title and count, then the question boxes).
 * @param className - Extra classes for the bar's root.
 */
export function NavigatorBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const barRef = useRef<HTMLElement>(null);
  const offset = usePublishJumpOffset(barRef);
  return (
    <nav
      ref={barRef}
      aria-label="Question navigator"
      className={cn(
        "rounded-xl border bg-background px-4 py-3 shadow-sm",
        "sticky top-[var(--student-top-bar-height,0px)] z-10 grid gap-2",
        className,
      )}
    >
      <JumpOffsetProvider value={offset}>{children}</JumpOffsetProvider>
    </nav>
  );
}

/**
 * The bar's top rows: test name and course, then count, timer and the phone
 * "Questions" button (the name takes a row of its own on phones).
 * @param children - The row's items.
 * @param className - Extra classes for the row, e.g. to hide it on a phone.
 */
export function NavigatorSummary({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm",
        className,
      )}
    >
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
 * @param badge - A status badge to show after the name, from 768px up unless `badgeOnPhone`.
 */
export function NavigatorTitle({
  title,
  courseTitle,
  isPractice,
  badge,
  badgeOnPhone = false,
}: {
  title: string;
  courseTitle: string;
  isPractice: boolean;
  badge?: ReactNode;
  /** Whether the badge also shows below 768px, where the bar has a title row. */
  badgeOnPhone?: boolean;
}) {
  return (
    <div className="min-w-0 flex-1 basis-full md:basis-48">
      <div className="flex items-center gap-2">
        <span className="min-w-0 font-semibold wrap-anywhere">{title}</span>
        {isPractice && (
          <span className="shrink-0 rounded-full border px-2 text-xs">
            Practice
          </span>
        )}
        {badge && (
          <span
            className={badgeOnPhone ? "inline-flex" : "hidden md:inline-flex"}
          >
            {badge}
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

type BoxSize = "bar" | "sheet";

/**
 * Wrapping row of numbered question boxes; the sheet's 44px boxes fill
 * as many 44px columns as fit, so a narrow screen shows fewer per row.
 * @param size - The size of the boxes inside.
 * @param children - One `NavigatorBox` per question.
 */
export function NavigatorBoxes({
  size = "bar",
  children,
}: {
  size?: BoxSize;
  children: ReactNode;
}) {
  return (
    <div
      className={
        size === "sheet"
          ? // 4px padding fits the 44px boxes' ring (2px outline, 2px offset) inside the sheet's scroll area.
            "grid grid-cols-[repeat(auto-fill,44px)] justify-between gap-2.5 p-1"
          : "flex flex-wrap gap-1"
      }
    >
      {children}
    </div>
  );
}

/**
 * One box per question, the one on screen ringed. Reads which question is
 * current from the page's scroll position.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 * @param size - Box size: the bar's 28px or the sheet's 44px.
 * @param onPick - Runs with a question's number when its box is clicked, instead of following the link.
 */
export function NavigatorQuestionBoxes({
  questions,
  answeredIds,
  size = "bar",
  onPick,
}: {
  questions: { id: string; order: number }[];
  answeredIds: string[];
  size?: BoxSize;
  onPick?: (order: number) => void;
}) {
  const current = useCurrentQuestion(
    questions.map((q) => q.order),
    useJumpOffset(),
  );
  const { isFlagged } = useFlags();
  return (
    <NavigatorBoxes size={size}>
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
            size={size}
            onClick={
              onPick
                ? (event) => {
                    event.preventDefault();
                    onPick(q.order);
                  }
                : undefined
            }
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
 * @param size - 28px in the bar, 44px in the phone sheet.
 * @param onClick - Runs when the box is clicked, for boxes that do more than jump with the link.
 * @param children - The question number shown in the box.
 */
export function NavigatorBox({
  href,
  label,
  answered,
  current,
  flagged,
  size = "bar",
  onClick,
  children,
}: {
  href: string;
  label: string;
  answered: boolean;
  current: boolean;
  flagged: boolean;
  size?: BoxSize;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <QuestionBox
      href={href}
      onClick={onClick}
      label={label}
      current={current}
      size={size}
      className="relative overflow-hidden"
      toneClass={cn(
        answered
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-background text-muted-foreground hover:bg-muted",
        current && !answered && "border-primary text-primary",
      )}
    >
      {children}
      {flagged && (
        <span
          aria-hidden
          className={cn(
            "absolute top-0 right-0 size-0 border-l-transparent border-t-amber-400",
            size === "sheet"
              ? "border-t-[13px] border-l-[13px]"
              : "border-t-[9px] border-l-[9px]",
          )}
        />
      )}
    </QuestionBox>
  );
}

/**
 * The numbered box every bar draws for a question: a link to the question,
 * ringed while it is the question on screen.
 * @param href - Link to the question on the page.
 * @param label - Spoken name, saying the question's state and whether it is current.
 * @param title - Tooltip text, when the box has one.
 * @param current - Whether the question is the one on screen.
 * @param size - 28px in the bar, 44px in the phone sheet.
 * @param toneClass - Border, fill and text colours for the box's state.
 * @param className - Extra classes for the box.
 * @param onClick - Runs when the box is clicked, for boxes that do more than jump with the link.
 * @param children - The question number, and anything drawn over the box.
 */
export function QuestionBox({
  href,
  label,
  title,
  current,
  size = "bar",
  toneClass,
  className,
  onClick,
  children,
}: {
  href: string;
  label: string;
  title?: string;
  current: boolean;
  size?: BoxSize;
  toneClass: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-label={label}
      aria-current={current}
      title={title}
      className={cn(
        "grid place-items-center border tabular-nums",
        size === "sheet"
          ? "size-11 rounded-lg text-[15px] font-semibold"
          : "size-7 rounded-[6px] text-xs font-medium",
        className,
        toneClass,
        current &&
          cn(
            "font-bold outline-2 outline-primary",
            size === "sheet" ? "outline-offset-2" : "outline-offset-1",
          ),
      )}
    >
      {children}
    </a>
  );
}

/**
 * The legend and question boxes shown in the bar from tablet width up; phones
 * reach the boxes through the Questions sheet instead.
 * @param children - The legend and the boxes.
 */
export function NavigatorBoxesPanel({ children }: { children: ReactNode }) {
  return <div className="hidden md:block">{children}</div>;
}

/**
 * Phone "Questions" button and the bottom sheet it opens: every question as
 * a 44px box, the flags note and "Submit test". Picking a box closes the sheet
 * and then jumps to that question; Submit test closes it and then opens the
 * submit check.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 */
export function NavigatorQuestionsSheet({
  questions,
  answeredIds,
}: {
  questions: { id: string; order: number }[];
  answeredIds: string[];
}) {
  const sheet = useNavigatorSheet();
  const { setOpen: setSubmitCheckOpen } = useSubmitCheck();
  const { isFlagged } = useFlags();
  const flaggedCount = questions.filter((q) => isFlagged(q.id)).length;

  return (
    <Sheet open={sheet.isOpen} onOpenChange={sheet.setOpen}>
      <SheetTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-3 text-[15px] md:hidden"
        >
          Questions
          <ChevronDown
            className={cn("size-4", !sheet.isOpen && "rotate-180")}
          />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        className="max-h-[85dvh] rounded-t-2xl px-4 pt-2 pb-5"
        onCloseAutoFocus={(event) => {
          const next = sheet.followUp;
          if (!next) return;
          // Focus goes to the jumped-to card or the check, not back to the button.
          event.preventDefault();
          sheet.followUpDone();
          if (next.type === "submit") {
            setSubmitCheckOpen(true);
            return;
          }
          const card = document.getElementById(questionAnchorId(next.order));
          card?.scrollIntoView({ block: "start" });
          card?.focus({ preventScroll: true });
        }}
      >
        <div
          aria-hidden
          className="mx-auto h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30"
        />
        <div className="flex shrink-0 items-start justify-between gap-3">
          <div>
            <SheetTitle className="text-lg font-bold">Questions</SheetTitle>
            <p className="text-sm text-muted-foreground">
              {answeredIds.length} of {questions.length} answered
              {flaggedCount > 0 && ` · ${flaggedCount} flagged`}
            </p>
          </div>
          <SheetClose asChild>
            <Button
              type="button"
              variant="ghost"
              className="size-11"
              aria-label="Close"
            >
              <XIcon />
            </Button>
          </SheetClose>
        </div>
        <div className="shrink-0 text-[13px]">
          <NavigatorLegend />
        </div>
        <nav aria-label="All questions" className="min-h-0 overflow-y-auto">
          <NavigatorQuestionBoxes
            questions={questions}
            answeredIds={answeredIds}
            size="sheet"
            onPick={sheet.pick}
          />
        </nav>
        <div className="grid shrink-0 gap-3 border-t pt-3">
          <p className="text-[13px] text-muted-foreground">
            Flags stay on this device and clear when you submit the test.
          </p>
          <Button
            type="button"
            className="h-[52px] w-full text-[17px] font-semibold"
            onClick={sheet.submit}
          >
            Submit test
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Renders nothing; on load it takes a returning student to the first question
 * they have left.
 * @param questions - The test's questions, in display order.
 * @param answeredIds - Ids of the questions whose answer is saved.
 */
export function ResumeAtFirstUnanswered({
  questions,
  answeredIds,
}: {
  questions: { id: string; order: number }[];
  answeredIds: string[];
}) {
  useResumeAtFirstUnanswered(questions, answeredIds);
  return null;
}
