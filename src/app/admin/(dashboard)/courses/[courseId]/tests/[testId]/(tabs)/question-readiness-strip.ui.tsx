import type { ReactNode } from "react";
import { cn } from "src/lib/utils";

export enum OutlineBoxTone {
  Red = "red",
  Amber = "amber",
  Grey = "grey",
}

const BOX_TONE_CLASSES: Record<OutlineBoxTone, string> = {
  [OutlineBoxTone.Red]:
    "border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/20",
  [OutlineBoxTone.Amber]:
    "border-warning/60 bg-warning/15 text-warning hover:bg-warning/25 dark:bg-warning/20",
  [OutlineBoxTone.Grey]: "bg-background text-muted-foreground hover:bg-muted",
};

/**
 * The outline card. Pinned under the phone's 56 px top bar, or to the top of
 * the window from tablet width, while the question list scrolls.
 * @param children - The title row (while pinned), the boxes and the legend.
 */
export function OutlineCard({ children }: { children: ReactNode }) {
  return (
    <section
      aria-label="Question outline"
      className="sticky top-14 z-10 grid grid-cols-[minmax(0,1fr)] gap-2 rounded-md border bg-background p-3 shadow-sm md:top-0"
    >
      {children}
    </section>
  );
}

/**
 * Row shown only while the card is pinned: the test title and a link back to
 * the page header.
 * @param title - The test's title.
 */
export function OutlinePinnedRow({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0 truncate font-semibold">{title}</span>
      <a href="#top" className="shrink-0 text-primary hover:underline">
        Back to top
      </a>
    </div>
  );
}

/**
 * Wrapping row of numbered question boxes.
 * @param children - One `OutlineBox` per question.
 */
export function OutlineBoxes({ children }: { children: ReactNode }) {
  return (
    <nav aria-label="Jump to question" className="flex flex-wrap gap-1.5">
      {children}
    </nav>
  );
}

/**
 * One question's box, coloured by what it still lacks.
 * @param href - Link to the question's card.
 * @param label - Spoken name: number, type and what is missing.
 * @param tone - Red for no answer key, amber for no explanation, grey when ready.
 * @param current - Whether the question's card is in view.
 * @param children - The question number.
 */
export function OutlineBox({
  href,
  label,
  tone,
  current,
  children,
}: {
  href: string;
  label: string;
  tone: OutlineBoxTone;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-label={label}
      aria-current={current ? "location" : undefined}
      className={cn(
        "grid size-7 place-items-center rounded-md border text-xs font-medium tabular-nums",
        BOX_TONE_CLASSES[tone],
        current && "ring-2 ring-ring",
      )}
    >
      {children}
    </a>
  );
}

/**
 * The legend under the boxes: how many questions are in each state.
 * @param children - The legend items.
 */
export function OutlineLegend({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {children}
    </div>
  );
}

/**
 * One legend item: a swatch, the state's name and its count.
 * @param tone - The swatch colour, matching the boxes.
 * @param label - The state's name.
 * @param count - How many questions are in the state.
 */
export function OutlineLegendItem({
  tone,
  label,
  count,
}: {
  tone: OutlineBoxTone;
  label: string;
  count: number;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden
        className={cn("size-3 rounded-sm border", BOX_TONE_CLASSES[tone])}
      />
      <span>
        {label} {count}
      </span>
    </span>
  );
}
