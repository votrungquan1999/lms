"use client";

import { questionAnchorId } from "src/lib/question-anchor";
import { useQuestionsPage } from "./questions-page.state";

/**
 * A status-line sentence that jumps to a question. It goes through
 * `revealQuestion` so Student view, which has no anchors, flips back to
 * Teacher view before the scroll.
 * @param order - The question the link points to.
 * @param children - The sentence.
 */
export function StatusLineLink({
  order,
  children,
}: {
  order: number;
  children: React.ReactNode;
}) {
  const { revealQuestion } = useQuestionsPage();

  return (
    <a
      href={`#${questionAnchorId(order)}`}
      onClick={(event) => {
        event.preventDefault();
        revealQuestion(order);
      }}
      className="text-destructive underline-offset-4 hover:underline"
    >
      {children}
    </a>
  );
}
