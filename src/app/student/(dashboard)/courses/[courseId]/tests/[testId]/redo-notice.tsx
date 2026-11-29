/** Tells a student their teacher reopened a handed-in test. */
export function RedoNotice() {
  return (
    <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
      <p className="font-semibold">Redo Required ↩</p>
      <p className="mt-0.5 text-muted-foreground">
        Your teacher has requested that you redo this test. Please re-answer the
        questions and submit again.
      </p>
    </div>
  );
}
