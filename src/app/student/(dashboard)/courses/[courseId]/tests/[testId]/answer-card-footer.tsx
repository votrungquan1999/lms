import type { ReactNode } from "react";

/**
 * Bottom row of an answer card: the card's actions on the left and an
 * optional slot on the right.
 * @param children - The actions (submit, edit, cancel) and any status message.
 * @param end - Content pinned to the right edge of the row.
 */
export function AnswerCardFooter({
  children,
  end,
}: {
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t pt-3">
      {children}
      {end && <div className="ml-auto">{end}</div>}
    </div>
  );
}
