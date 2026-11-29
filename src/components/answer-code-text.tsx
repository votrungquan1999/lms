import type { ReactNode } from "react";
import { answerMono } from "src/lib/fonts/answer-mono";
import { cn } from "src/lib/utils";

/**
 * A written answer shown as code: the answer font, indentation kept, long
 * lines scrolling inside the block instead of widening the page.
 * @param children - The answer text.
 * @param className - Extra classes for the block.
 */
export function AnswerCodeText({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      style={answerMono.style}
      className={cn(
        "overflow-x-auto whitespace-pre text-[13px] leading-[1.5] [font-variant-ligatures:none] [tab-size:4]",
        className,
      )}
    >
      {children}
    </p>
  );
}
