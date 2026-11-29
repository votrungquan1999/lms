import { Info } from "lucide-react";

/** Rules of a practice test, shown above its questions. */
export function PracticeNotice() {
  return (
    <div className="flex items-start gap-2 rounded-md border border-[#a5f3fc] bg-[#ecfeff] p-3 text-sm text-[#155e75]">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>
        Practice test: no grades. When you submit an answer, the right answer
        and its explanation show under it. Press Edit answer to change it and
        try again.
      </p>
    </div>
  );
}
