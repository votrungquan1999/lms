"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { Button } from "src/components/ui/button";
import { ToDoRow, type ToDoRowData } from "./to-do-row.ui";

const COLLAPSED_ROWS = 5;

/**
 * The To do card: the first five rows, then a button that shows the rest.
 * @param rows - Every row, in the order to show them.
 */
export function ToDoList({ rows }: { rows: ToDoRowData[] }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, COLLAPSED_ROWS);

  return (
    <div className="rounded-xl border bg-card">
      <ul className="divide-y">
        {shown.map((row) => (
          <ToDoRow key={row.testId} row={row} />
        ))}
      </ul>
      {rows.length > COLLAPSED_ROWS && (
        <Button
          type="button"
          variant="ghost"
          className="h-12 w-full rounded-t-none border-t text-primary"
          onClick={() => setShowAll((open) => !open)}
        >
          {showAll ? "Show fewer" : `Show all ${rows.length}`}
          {showAll ? <ChevronUp /> : <ChevronDown />}
        </Button>
      )}
    </div>
  );
}
