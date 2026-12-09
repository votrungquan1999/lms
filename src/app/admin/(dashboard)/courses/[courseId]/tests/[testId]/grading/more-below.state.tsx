"use client";

import { type RefObject, useEffect, useState } from "react";

/**
 * Tells whether a scroll box has more content below its visible part.
 * @param boxRef - The scroll box element.
 * @param contentKey - Changes when the box's content is replaced, so the check runs again for it.
 * @returns True while some content sits below the visible part.
 */
export function useMoreBelow(
  boxRef: RefObject<HTMLElement | null>,
  contentKey?: string,
): boolean {
  const [moreBelow, setMoreBelow] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: contentKey re-runs the check for replaced content
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const update = () => {
      setMoreBelow(box.scrollHeight - box.scrollTop - box.clientHeight > 1);
    };
    update();
    box.addEventListener("scroll", update);
    const observer = new ResizeObserver(update);
    observer.observe(box);
    for (const child of Array.from(box.children)) observer.observe(child);
    return () => {
      box.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [boxRef, contentKey]);
  return moreBelow;
}
