"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GuardedLink } from "src/app/admin/(dashboard)/guarded-link";
import { useLeaveGuard } from "src/app/admin/(dashboard)/leave-guard.state";
import { Button } from "src/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "src/components/ui/dropdown-menu";
import { Input } from "src/components/ui/input";
import { cn } from "src/lib/utils";
import { StillWritingConfirm, useStillWriting } from "./still-writing-confirm";
import {
  matchesPickerSearch,
  STUDENT_PICKER_GROUPS,
  StudentPickerGroup,
  type StudentPickerRow,
} from "./student-picker-rows";

interface StudentPickerUiProps {
  /** The student on screen, or null when none is open. */
  currentName: string | null;
  currentUsername: string | null;
  testTitle: string;
  rows: StudentPickerRow[];
  currentId: string | null;
  /** Where picking a student goes. */
  hrefFor: Record<string, string>;
  /** Where "Next waiting student" goes, or null when no other student waits. */
  nextWaitingHref: string | null;
  /** A practice test has no waiting students and never asks before opening one still writing. */
  isPractice: boolean;
}

/** Shrinks long before the name does: the given name comes last in Vietnamese names, so a cut name hides who it is. */
const USERNAME = "shrink-[9999] truncate text-xs text-muted-foreground";

const GROUP_TITLES: Record<StudentPickerGroup, string> = {
  [StudentPickerGroup.NeedsGrading]: "Needs grading",
  [StudentPickerGroup.Graded]: "Graded",
  [StudentPickerGroup.Submitted]: "Submitted",
  [StudentPickerGroup.StillWriting]: "Still writing",
  [StudentPickerGroup.RedoRequested]: "Redo requested",
  [StudentPickerGroup.NotStarted]: "Not started",
};

/** The student picker: a dropdown naming the open student, listing every student under her status. */
export function StudentPickerUi({
  currentName,
  currentUsername,
  testTitle,
  rows,
  currentId,
  hrefFor,
  nextWaitingHref,
  isPractice,
}: StudentPickerUiProps) {
  const router = useRouter();
  const { requestLeave } = useLeaveGuard();
  const { confirm, isConfirmed } = useStillWriting();
  const [query, setQuery] = useState("");
  // The still-writing student the teacher picked and has not yet confirmed.
  const [asking, setAsking] = useState<StudentPickerRow | null>(null);
  const matching = rows.filter((row) => matchesPickerSearch(row, query));

  return (
    <>
      <DropdownMenu onOpenChange={() => setQuery("")}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Student picker"
            // A name too long for one line wraps, so its end stays readable.
            className="h-auto min-h-7 min-w-0 max-w-96 shrink gap-1 text-left whitespace-normal"
          >
            <span className="min-w-0 font-medium wrap-anywhere">
              {currentName ?? "Pick a student"}
            </span>
            {currentName && currentUsername && (
              <span className={cn(USERNAME, "font-normal")}>
                @{currentUsername}
              </span>
            )}
            <ChevronDown className="size-3 shrink-0" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="max-h-96 w-96 max-w-[calc(100vw-3rem)] overflow-y-auto"
        >
          <div className="p-1">
            <Input
              type="search"
              aria-label="Search students"
              placeholder="Search name or @username"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              // Keys typed here must not drive the menu's own type-ahead and arrow keys.
              onKeyDown={(event) => event.stopPropagation()}
            />
          </div>
          {query.trim() !== "" || isPractice ? null : nextWaitingHref ===
            null ? (
            <DropdownMenuItem disabled>
              <NextWaitingLabel />
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild>
              <GuardedLink href={nextWaitingHref} scroll={false}>
                <NextWaitingLabel />
              </GuardedLink>
            </DropdownMenuItem>
          )}
          {matching.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">
              No student matches
            </p>
          )}
          {STUDENT_PICKER_GROUPS.map((group) => {
            const members = matching.filter((row) => row.group === group);
            if (members.length === 0) return null;
            return (
              <DropdownMenuGroup key={group}>
                <DropdownMenuLabel>
                  {GROUP_TITLES[group]} · {members.length}
                </DropdownMenuLabel>
                {members.map((row) => (
                  <PickerItem
                    key={row.id}
                    row={row}
                    current={row.id === currentId}
                    href={hrefFor[row.id]}
                    ask={!isPractice && !isConfirmed(row.id)}
                    onAsk={() => setAsking(row)}
                  />
                ))}
              </DropdownMenuGroup>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <StillWritingConfirm
        student={asking}
        testTitle={testTitle}
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          const href = asking ? hrefFor[asking.id] : undefined;
          if (asking) confirm(asking.id);
          setAsking(null);
          if (href) requestLeave(() => router.push(href));
        }}
      />
    </>
  );
}

/** The picker's "Next waiting student" entry text. */
function NextWaitingLabel() {
  return <span className="truncate">Next waiting student</span>;
}

/** One student's entry in the picker: a link to her, or a request to confirm first when she is still writing. */
function PickerItem({
  row,
  current,
  href,
  ask,
  onAsk,
}: {
  row: StudentPickerRow;
  current: boolean;
  href: string | undefined;
  /** Opening a student still writing asks first. */
  ask: boolean;
  onAsk: () => void;
}) {
  const label = (
    <span className="flex w-full min-w-0 items-baseline justify-between gap-2">
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className="min-w-0 wrap-anywhere">{row.name}</span>
        {/* Two students can share a name, so the username tells them apart. */}
        <span className={USERNAME}>@{row.username}</span>
      </span>
      {row.detail && (
        <span className="shrink-0 text-xs text-muted-foreground">
          {row.detail}
        </span>
      )}
    </span>
  );
  if (!row.openable || href === undefined) {
    return <DropdownMenuItem disabled>{label}</DropdownMenuItem>;
  }
  if (ask && row.group === StudentPickerGroup.StillWriting) {
    return (
      <DropdownMenuItem
        aria-current={current ? "true" : undefined}
        onSelect={onAsk}
      >
        {label}
      </DropdownMenuItem>
    );
  }
  return (
    <DropdownMenuItem asChild>
      <GuardedLink
        href={href}
        scroll={false}
        aria-current={current ? "true" : undefined}
      >
        {label}
      </GuardedLink>
    </DropdownMenuItem>
  );
}
