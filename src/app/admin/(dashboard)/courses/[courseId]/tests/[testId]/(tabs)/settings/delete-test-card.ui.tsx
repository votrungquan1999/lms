import { DeleteTestButton } from "../../delete-test-button";

/** The card that removes the test from students while keeping its records. */
export function DeleteTestCard({
  courseId,
  testId,
}: {
  courseId: string;
  testId: string;
}) {
  return (
    <section
      aria-labelledby="delete-test-heading"
      className="space-y-3 rounded-xl border border-destructive/40 bg-card p-5"
    >
      <h2
        id="delete-test-heading"
        className="text-lg font-semibold text-destructive"
      >
        Delete test
      </h2>
      <p className="text-sm text-muted-foreground">
        Students can no longer see or submit it. Its records are kept.
      </p>
      <DeleteTestButton courseId={courseId} testId={testId} />
    </section>
  );
}
