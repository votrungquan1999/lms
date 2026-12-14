"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { AiGradingOverlay } from "src/app/admin/(dashboard)/grading/page-body/ai-grading-overlay.ui";
import { Button } from "src/components/ui/button";

interface GradePanelShellProps {
  questionOrder: number;
  studentName: string;
  studentUsername: string;
  /** The student's test score out of 100; shown when every answer is graded. */
  total?: number;
  aiJobNotes?: ReactNode;
  /** When the student's pending AI grading job started; null when none is pending. */
  aiGradingStartedAt?: Date | null;
  /** The old score when the answer was saved after its grade; omitted otherwise. */
  changedAnswerOldScore?: number;
  /** Student-level actions shown on their own row under the title (Grade with AI, More). */
  headerAction?: ReactNode;
  children: ReactNode;
}

/**
 * The grade panel's frame: which question and student the grade is for, then its content.
 * Below 900px it folds into one bar (score, Feedback, Save & next) that expands on tap; folding only hides the fields, so a typed draft stays.
 * The AI job notes and the changed-answer note stay in the folded bar, on a row above its controls.
 * While AI grades the student, an overlay covers the whole panel, folded or not.
 */
export function GradePanelShell({
  questionOrder,
  studentName,
  studentUsername,
  total,
  aiJobNotes,
  aiGradingStartedAt = null,
  changedAnswerOldScore,
  headerAction,
  children,
}: GradePanelShellProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section
      className="group/panel relative flex min-h-0 flex-col gap-3 rounded-lg border p-4 narrow:max-h-[70vh] narrow:data-[collapsed]:max-h-none narrow:data-[collapsed]:flex-row narrow:data-[collapsed]:flex-wrap narrow:data-[collapsed]:items-center narrow:data-[collapsed]:p-2"
      data-testid="grade-card"
      data-collapsed={expanded ? undefined : ""}
    >
      <header className="flex shrink-0 flex-col gap-2 narrow:group-data-[collapsed]/panel:hidden">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold wrap-anywhere">
            Grade · Q{questionOrder} · {studentName}
          </h3>
          <p className="text-xs text-muted-foreground wrap-anywhere">
            @{studentUsername}
          </p>
          {total !== undefined && (
            <p className="text-xs font-medium">Total {total}/100</p>
          )}
        </div>
        {headerAction}
      </header>
      <div className="space-y-3 empty:hidden narrow:group-data-[collapsed]/panel:order-first narrow:group-data-[collapsed]/panel:w-full narrow:group-data-[collapsed]/panel:space-y-1">
        {aiJobNotes}
        {changedAnswerOldScore !== undefined && (
          <p className="shrink-0 rounded-md border border-warning/40 bg-warning/10 px-2 py-1 text-xs text-foreground">
            Answer changed after your grade · was {changedAnswerOldScore}/100
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="hidden shrink-0 narrow:inline-flex narrow:group-data-[collapsed]/panel:order-2"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? "Collapse" : "Feedback"}
      </Button>
      {children}
      <AiGradingOverlay
        startedAt={aiGradingStartedAt}
        studentName={studentName}
      />
    </section>
  );
}
