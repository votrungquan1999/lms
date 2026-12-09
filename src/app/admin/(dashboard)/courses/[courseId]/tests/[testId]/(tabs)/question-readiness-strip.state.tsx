"use client";

import { useEffect, useRef, useState } from "react";
import { questionAnchorId } from "src/lib/question-anchor";
import {
  QuestionReadiness,
  type ReadinessSummary,
} from "src/lib/question-readiness";
import {
  OutlineBox,
  OutlineBoxes,
  OutlineBoxTone,
  OutlineCard,
  OutlineLegend,
  OutlineLegendItem,
  OutlinePinnedRow,
} from "./question-readiness-strip.ui";

export interface OutlineQuestion {
  order: number;
  /** Lowercase type word, e.g. "single choice". */
  typeWord: string;
  readiness: QuestionReadiness;
}

const READINESS_TONE: Record<QuestionReadiness, OutlineBoxTone> = {
  [QuestionReadiness.NeedsOptions]: OutlineBoxTone.Red,
  [QuestionReadiness.NoAnswerKey]: OutlineBoxTone.Red,
  [QuestionReadiness.NoExplanation]: OutlineBoxTone.Amber,
  [QuestionReadiness.Ready]: OutlineBoxTone.Grey,
};

const READINESS_NOTE: Record<QuestionReadiness, string> = {
  [QuestionReadiness.NeedsOptions]: ", needs answer options",
  [QuestionReadiness.NoAnswerKey]: ", no answer key",
  [QuestionReadiness.NoExplanation]: ", no explanation",
  [QuestionReadiness.Ready]: "",
};

/** The cards' own word when every counted question shares it, else both words. */
function noAnswerKeyLabel(summary: ReadinessSummary): string {
  if (summary.noAnswerKeyWritten === 0) return "No answer key";
  if (summary.noAnswerKeyWritten === summary.noAnswerKey) {
    return "No model answer";
  }
  return "No answer key or model answer";
}

/**
 * The teacher's question outline: a numbered box per question coloured by
 * what it lacks, with a legend. It tracks which card is in view and whether
 * the page has scrolled past its own spot, so it can show the test title and
 * "Back to top" only while pinned. Without `IntersectionObserver` it shows
 * the boxes and legend with no tracking.
 * @param testTitle - Shown beside "Back to top" while pinned.
 * @param questions - One entry per question, in order.
 * @param summary - Counts for the legend.
 */
export function QuestionReadinessStrip({
  testTitle,
  questions,
  summary,
}: {
  testTitle: string;
  questions: OutlineQuestion[];
  summary: ReadinessSummary;
}) {
  const [currentOrder, setCurrentOrder] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Tracks which cards are on screen; the first one is the "current" box. A
  // card counts once at least 64 px of it shows below the top 160 px (the
  // cards' scroll-mt-40 landing line), so the tail of the card above a
  // just-jumped-to question, or a sliver under the pinned row, does not.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Set<number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const order = Number(entry.target.getAttribute("data-order"));
          if (entry.intersectionRect.height >= 64) visible.add(order);
          else visible.delete(order);
        }
        setCurrentOrder(visible.size > 0 ? Math.min(...visible) : null);
      },
      {
        rootMargin: "-160px 0px 0px 0px",
        // Re-checked every tenth of a card, so a card is picked up soon after
        // enough of it has scrolled below the landing line.
        threshold: Array.from({ length: 11 }, (_, step) => step / 10),
      },
    );
    for (const question of questions) {
      const card = document.getElementById(questionAnchorId(question.order));
      if (!card) continue;
      card.setAttribute("data-order", String(question.order));
      observer.observe(card);
    }
    return () => observer.disconnect();
  }, [questions]);

  // The sentinel sits just above the card. The huge bottom margin counts everything below the
  // window as visible, so it stops intersecting only once it has scrolled off the top (the card is pinned).
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setPinned(!entry.isIntersecting),
      { rootMargin: "0px 0px 100000px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={sentinelRef} aria-hidden className="h-px" />
      <OutlineCard>
        {pinned && <OutlinePinnedRow title={testTitle} />}
        <OutlineBoxes>
          {questions.map((question) => {
            const current = question.order === currentOrder;
            return (
              <OutlineBox
                key={question.order}
                href={`#${questionAnchorId(question.order)}`}
                label={`Question ${question.order}, ${question.typeWord}${READINESS_NOTE[question.readiness]}${current ? ", in view" : ""}`}
                tone={READINESS_TONE[question.readiness]}
                current={current}
              >
                {question.order}
              </OutlineBox>
            );
          })}
        </OutlineBoxes>
        <OutlineLegend>
          <OutlineLegendItem
            tone={OutlineBoxTone.Red}
            label={noAnswerKeyLabel(summary)}
            count={summary.noAnswerKey}
          />
          <OutlineLegendItem
            tone={OutlineBoxTone.Amber}
            label="No explanation"
            count={summary.noExplanation}
          />
          <OutlineLegendItem
            tone={OutlineBoxTone.Grey}
            label="Ready"
            count={summary.ready}
          />
        </OutlineLegend>
      </OutlineCard>
    </>
  );
}
