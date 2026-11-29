import { type CourseRowData, TestRow } from "./test-row.ui";

/**
 * The To do card: the course's tests the student can still act on, in the same
 * row style as the full list.
 * @param rows - The to do rows, already ordered.
 */
export function CourseToDo({ rows }: { rows: CourseRowData[] }) {
  return (
    <section aria-labelledby="course-to-do-heading" className="space-y-3">
      <h2 id="course-to-do-heading" className="text-xl font-semibold">
        To do ({rows.length})
      </h2>
      <ul className="divide-y rounded-xl border bg-card">
        {rows.map((row) => (
          <TestRow key={row.testId} row={row} />
        ))}
      </ul>
    </section>
  );
}
