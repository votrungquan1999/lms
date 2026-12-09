"use client";

import { useEffect, useRef } from "react";
import { GuardedLink } from "src/app/admin/(dashboard)/guarded-link";
import { Badge } from "src/components/ui/badge";

/** What a grading detail shows once grading is done. */
export interface FinishView {
  /** The finish panel, in place of the grade panel. */
  panel: React.ReactNode;
  /** Under the answer: the grade just saved; absent when the answer has none. */
  gradeLine?: string;
}

interface FinishPanelViewProps {
  testTitle: string;
  /** The graded students named on the panel; the rest read "and n more". */
  gradedStudents: { name: string; username: string; released: boolean }[];
  moreGraded: number;
  /** Said once every graded student can see their grade; absent while some cannot. */
  releasedLine: string | null;
  /** Who is still writing or has not started; empty when everyone has handed in. */
  notInLine: string;
  /** Where the top bar's back link goes. */
  backHref: string;
  /** What the top bar's back link reads. */
  backLabel: string;
  /** Where "Next in To grade" goes. */
  nextHref: string;
  /** Said under it when no other test has work waiting; absent when one does. */
  nextNote: string | null;
  /** The pinned release control under the content. */
  release: React.ReactNode;
}

/** The finish panel's content. The heading takes focus so a keyboard user lands on the news. */
export function FinishPanelView({
  testTitle,
  gradedStudents,
  moreGraded,
  releasedLine,
  notInLine,
  backHref,
  backLabel,
  nextHref,
  nextNote,
  release,
}: FinishPanelViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <section
      className="flex min-h-0 flex-col gap-3 rounded-lg border p-4"
      data-testid="finish-panel"
    >
      <header>
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-semibold wrap-anywhere outline-none"
        >
          Grading done · {testTitle}
        </h3>
      </header>
      <div className="min-h-0 space-y-3 overflow-y-auto">
        <ul className="space-y-1 text-sm">
          {gradedStudents.map((s) => (
            <li key={s.username} className="flex items-center gap-2">
              <span className="min-w-0 wrap-anywhere">
                {s.name}{" "}
                <span className="text-xs text-muted-foreground">
                  @{s.username}
                </span>
              </span>
              <Badge variant={s.released ? "success" : "secondary"}>
                {s.released ? "Released" : "Graded"}
              </Badge>
            </li>
          ))}
          {moreGraded > 0 && (
            <li className="text-xs text-muted-foreground">
              and {moreGraded} more
            </li>
          )}
        </ul>
        {releasedLine && <p className="text-sm">{releasedLine}</p>}
        {notInLine && (
          <p className="text-sm text-muted-foreground">{notInLine}</p>
        )}
      </div>
      <div className="space-y-2">
        <div>
          <GuardedLink
            href={nextHref}
            className="inline-block text-sm underline underline-offset-2"
          >
            Next in To grade
          </GuardedLink>
          {nextNote && (
            <p className="text-xs text-muted-foreground">{nextNote}</p>
          )}
        </div>
        <GuardedLink
          href={backHref}
          className="inline-block text-sm underline underline-offset-2"
        >
          {backLabel}
        </GuardedLink>
      </div>
      {release}
    </section>
  );
}
