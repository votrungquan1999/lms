"use client";

import { Flag } from "lucide-react";
import { cn } from "src/lib/utils";
import { useFlags } from "./test-taking.state";

/**
 * The card's "Flag for review" toggle. A flag is the student's own reminder:
 * it never changes the answer or the hand-in.
 * @param questionId - The question the card shows.
 */
export function FlagButton({ questionId }: { questionId: string }) {
  const { isFlagged, toggle } = useFlags();
  const flagged = isFlagged(questionId);
  return (
    <div className="flex items-center gap-3">
      {flagged && (
        <p className="hidden text-xs text-muted-foreground md:block">
          Flags stay on this device and clear when you submit the test.
        </p>
      )}
      <button
        type="button"
        aria-pressed={flagged}
        onClick={() => toggle(questionId)}
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium md:h-10",
          flagged
            ? "border-amber-200 bg-amber-100 text-amber-800"
            : "bg-background hover:bg-muted",
        )}
      >
        <Flag aria-hidden className="size-4" />
        {flagged ? "Flagged" : "Flag for review"}
      </button>
    </div>
  );
}
