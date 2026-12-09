"use client";

import { Search } from "lucide-react";
import { ReleaseMode } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
import { ReleaseFromList } from "src/app/admin/(dashboard)/grading/page-body/release-from-list";
import { Checkbox } from "src/components/ui/checkbox";
import { Input } from "src/components/ui/input";
import { pluralize } from "src/lib/pluralize";
import {
  type SubmissionsChip,
  useSubmissionsList,
  useSubmissionsListActions,
} from "./submissions-list.state";
import {
  GROUP_BAR_THRESHOLD,
  type RowSelection,
  SubmissionsColumnHeader,
  SubmissionsRows,
} from "./submissions-table.ui";

const NORMAL_CHIPS: { chip: SubmissionsChip; label: string }[] = [
  { chip: "all", label: "All" },
  { chip: "waiting", label: "Waiting" },
  { chip: "graded", label: "Graded" },
  { chip: "writing", label: "Still writing" },
  { chip: "redoRequested", label: "Redo requested" },
  { chip: "notStarted", label: "Not started" },
];

// A practice hand-in is never graded, so it has one Submitted chip instead of Waiting and Graded.
const PRACTICE_CHIPS: { chip: SubmissionsChip; label: string }[] = [
  { chip: "all", label: "All" },
  { chip: "submitted", label: "Submitted" },
  { chip: "writing", label: "Still writing" },
  { chip: "notStarted", label: "Not started" },
];

/**
 * Every enrolled student with status chips and a search box. The heading,
 * chips, search and column header stay pinned while the rows scroll; the
 * phone's 56 px top bar is sticky too, so the block sits just under it there.
 */
export function SubmissionsList({
  isPractice,
  offerSelection,
  courseId,
  testId,
  testTitle,
}: {
  isPractice: boolean;
  /** Whether students can still be released one by one: grades are neither released nor shown on submit. */
  offerSelection: boolean;
  courseId: string;
  testId: string;
  testTitle: string;
}) {
  const {
    query,
    chip,
    total,
    counts,
    visible,
    effectiveSelected,
    releasableCount,
    selectAllState,
    releasedCount,
  } = useSubmissionsList();
  const {
    setQuery,
    setChip,
    toggleSelected,
    selectAllReleasable,
    clearSelected,
    markReleased,
    markRowReleased,
  } = useSubmissionsListActions();
  const selection: RowSelection | undefined = offerSelection
    ? {
        selected: effectiveSelected,
        onToggle: toggleSelected,
        allSelected: selectAllState,
        onToggleAll: selectAllReleasable,
        releasableCount,
      }
    : undefined;
  const selectedCount = effectiveSelected.size;
  // A Redo requested chip at 0 could only filter to an empty table, so it shows while someone has an open redo
  const chips = isPractice
    ? PRACTICE_CHIPS
    : NORMAL_CHIPS.filter(
        (item) => item.chip !== "redoRequested" || counts.redoRequested > 0,
      );

  if (total === 0) {
    return (
      <p className="text-sm text-muted-foreground">No students enrolled.</p>
    );
  }

  return (
    <section aria-labelledby="submissions-heading" className="grid gap-0">
      <div
        data-testid="submissions-pinned"
        className="sticky top-14 z-10 grid gap-2.5 bg-background pt-1 md:top-0"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2
            id="submissions-heading"
            className="whitespace-nowrap text-xl font-semibold"
          >
            Students ({total})
          </h2>
          <fieldset
            aria-label="Filter by status"
            className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0 md:ml-auto"
          >
            {chips.map((item) => (
              <button
                key={item.chip}
                type="button"
                aria-pressed={chip === item.chip}
                onClick={() => setChip(item.chip)}
                className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden ${
                  chip === item.chip
                    ? "border-foreground bg-foreground text-background"
                    : "bg-card hover:bg-muted"
                }`}
              >
                {item.label}
                <span
                  className={
                    chip === item.chip ? "opacity-80" : "text-muted-foreground"
                  }
                >
                  {counts[item.chip]}
                </span>
              </button>
            ))}
          </fieldset>
          <div className="relative block w-full md:w-60">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Search students"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${total} ${pluralize(total, "student")}`}
              className="h-8 pl-8"
            />
          </div>
        </div>
        {selection && (
          <div
            data-testid="submissions-selection"
            className="flex items-center gap-3"
          >
            <Checkbox
              aria-label="Select all graded students"
              className="md:hidden"
              disabled={releasableCount === 0}
              checked={selectAllState}
              onCheckedChange={selectAllReleasable}
            />
            {releasedCount !== null ? (
              <p className="text-sm">
                Released to {releasedCount}{" "}
                {pluralize(releasedCount, "student")}.
              </p>
            ) : (
              selectedCount > 0 && (
                <p className="text-sm">{selectedCount} selected</p>
              )
            )}
            <ReleaseFromList
              testId={testId}
              courseId={courseId}
              testTitle={testTitle}
              variant="outline"
              disabled={selectedCount === 0}
              initialMode={ReleaseMode.Chosen}
              initialChosenIds={effectiveSelected}
              onReleased={({ mode, count }) => {
                if (mode === ReleaseMode.Chosen) markReleased(count);
                else clearSelected();
              }}
            >
              Release to selected
            </ReleaseFromList>
          </div>
        )}
        <div
          data-testid="submissions-header-strip"
          className="hidden rounded-t-xl border border-b-0 bg-background md:block"
        >
          <SubmissionsColumnHeader selection={selection} />
        </div>
      </div>
      <div className="rounded-xl border bg-card md:rounded-t-none md:border-t-0">
        <SubmissionsRows
          rows={visible}
          showBars={total > GROUP_BAR_THRESHOLD}
          courseId={courseId}
          testId={testId}
          selection={selection}
          onReleased={markRowReleased}
        />
        {visible.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            No students match
          </p>
        )}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Single and multiple choice are graded on submit. Total shows once every
        written and photo answer has a grade. Students see = what the student
        can open right now.
      </p>
    </section>
  );
}
