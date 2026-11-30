import type { QuestionResultKind } from "./question-results";

// A plain module, not "use client": a server component importing a constant from a client file gets a reference, not the value.
// Full class strings so Tailwind's JIT keeps them.
export const RESULT_BOX_CLASS: Record<QuestionResultKind, string> = {
  full: "border-success bg-success text-success-foreground",
  partial: "border-warning bg-warning text-warning-foreground",
  wrong: "border-destructive bg-destructive text-white",
  "not-graded-yet": "bg-muted text-muted-foreground",
};
