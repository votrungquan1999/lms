"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { FormulaText } from "src/components/formula-text";
import { Button } from "src/components/ui/button";
import { Card, CardContent, CardHeader } from "src/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "src/components/ui/collapsible";
import { cn } from "src/lib/utils";

interface GradedQuestionShellProps {
  /** Element id the question's box in the pinned bar links to. */
  anchorId: string;
  /** Header line, e.g. "Question 3: Reverse string". */
  questionLabel: string;
  /** Trailing header content: the score badge and the auto-graded note. */
  headerBadge: ReactNode;
  /** Border classes that colour the card's left edge by score band. */
  toneClass: string;
  /** Question text and media, already rendered on the server. */
  prompt: ReactNode;
  /** Whether the question text starts open; full-marks cards fold it. */
  promptDefaultOpen: boolean;
  /** Card body under the question: answer, feedback, explanation. */
  children: ReactNode;
}

/**
 * Card wrapper for a single graded question. Only the question text folds,
 * behind a "Show question" toggle in the head; the answer, feedback and
 * explanation below it always stay open.
 * @param props - See {@link GradedQuestionShellProps}.
 */
export function GradedQuestionShell({
  anchorId,
  questionLabel,
  headerBadge,
  toneClass,
  prompt,
  promptDefaultOpen,
  children,
}: GradedQuestionShellProps) {
  const [promptOpen, setPromptOpen] = useState(promptDefaultOpen);

  return (
    <Card
      id={anchorId}
      // Focusable so a jump from the bar can move focus to the card.
      tabIndex={-1}
      className={cn(
        "border-l-4 scroll-mt-[var(--question-jump-offset,14rem)]",
        toneClass,
      )}
    >
      <Collapsible open={promptOpen} onOpenChange={setPromptOpen}>
        <CardHeader className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0 wrap-anywhere text-lg font-semibold">
              <FormulaText>{questionLabel}</FormulaText>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {headerBadge}
            </span>
          </div>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="group/prompt -ml-2 h-7 w-fit gap-1 text-muted-foreground"
            >
              <ChevronRight className="size-3.5 transition-transform group-data-[state=open]/prompt:rotate-90" />
              {promptOpen ? "Hide question" : "Show question"}
            </Button>
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent className="px-4 pb-4">{prompt}</CollapsibleContent>
      </Collapsible>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}
