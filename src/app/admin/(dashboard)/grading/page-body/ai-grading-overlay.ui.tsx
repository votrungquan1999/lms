"use client";

import { Loader2 } from "lucide-react";
import { useAiGradingRequestInFlight } from "src/app/admin/(dashboard)/grading/page-body/ai-grading-request.state";
import { formatVietnamDateTime } from "src/lib/format-date";
import { cn } from "src/lib/utils";

interface AiGradingOverlayProps {
  /** When the student's pending AI grading job started; null when the page knows of none. */
  startedAt: Date | null;
  studentName: string;
}

/**
 * Covers the grade panel while AI grades the student's answers: from the
 * click, while the request is on its way, until the pending job ends. It
 * blocks clicks on the panel so no grade is typed over a coming suggestion.
 * @param props - The pending job's start time and the student's name.
 */
export function AiGradingOverlay({
  startedAt,
  studentName,
}: AiGradingOverlayProps) {
  const requestInFlight = useAiGradingRequestInFlight();
  if (startedAt === null && !requestInFlight) return null;
  return (
    <output
      className={cn(
        "rounded-lg bg-background/85 p-4 text-center backdrop-blur-[1px]",
        "absolute inset-0 z-10 flex flex-col items-center justify-center gap-2",
        // The folded bar is one row high, so the overlay's content sits on one row too
        "narrow:group-data-[collapsed]/panel:flex-row narrow:group-data-[collapsed]/panel:flex-wrap narrow:group-data-[collapsed]/panel:gap-x-2 narrow:group-data-[collapsed]/panel:gap-y-0 narrow:group-data-[collapsed]/panel:p-1 narrow:group-data-[collapsed]/panel:bg-background",
      )}
      data-testid="ai-grading-in-progress"
    >
      <Loader2
        className="size-6 animate-spin text-foreground narrow:group-data-[collapsed]/panel:size-4"
        aria-hidden="true"
      />
      <span className="text-sm font-medium wrap-anywhere">
        AI is grading {studentName}'s answers…
      </span>
      {startedAt !== null && (
        <span className="text-xs text-muted-foreground">
          Started {formatVietnamDateTime(startedAt)}
        </span>
      )}
    </output>
  );
}
