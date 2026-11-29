"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { Input } from "src/components/ui/input";
import { pluralize } from "src/lib/pluralize";
import { matchesSearch } from "src/lib/search-text";
import { CourseChip, inChip } from "src/lib/student-status-words";
import { touchTarget } from "../../_ui/touch-target";
import { type CourseRowData, TestRow, TestsColumnHeader } from "./test-row.ui";

const CHIPS = Object.values(CourseChip);

/**
 * Every test of the course under an "All tests" heading, newest first, with
 * filter chips and a title search over the rows already loaded. The column
 * header stays pinned under the top bar while the rows scroll.
 * @param rows - The course's tests in display order.
 */
export function CourseTestsTable({ rows }: { rows: CourseRowData[] }) {
  const [chip, setChip] = useState(CourseChip.All);
  const [query, setQuery] = useState("");

  const visible = rows.filter(
    (row) => inChip(row, chip) && matchesSearch(row.title, query),
  );

  return (
    <section aria-labelledby="all-tests-heading" className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="all-tests-heading" className="text-xl font-semibold">
          All tests ({rows.length})
        </h2>
        <span className="text-[13px] text-muted-foreground">Newest first</span>
        <fieldset
          aria-label="Filter tests"
          className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0 md:ml-auto"
        >
          {CHIPS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={chip === item}
              onClick={() => setChip(item)}
              className={`inline-flex ${touchTarget} items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden ${
                chip === item
                  ? "border-foreground bg-foreground text-background"
                  : "bg-card hover:bg-muted"
              }`}
            >
              {item}{" "}
              <span
                className={
                  chip === item ? "opacity-80" : "text-muted-foreground"
                }
              >
                {rows.filter((row) => inChip(row, item)).length}
              </span>
            </button>
          ))}
        </fieldset>
        <div className="relative block w-full md:w-60">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-3.5 left-2.5 size-4 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search tests"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${rows.length} ${pluralize(rows.length, "test")}`}
            className={`${touchTarget} pl-8`}
          />
        </div>
      </div>
      <div>
        <TestsColumnHeader total={rows.length} />
        <ul className="divide-y rounded-xl border bg-card md:rounded-t-none">
          {visible.map((row) => (
            <TestRow key={row.testId} row={row} />
          ))}
          {visible.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">
              No tests match
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
