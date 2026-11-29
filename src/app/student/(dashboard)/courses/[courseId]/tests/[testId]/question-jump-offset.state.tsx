"use client";

import { type RefObject, useEffect } from "react";

// Room left under the bar so a jumped-to title never touches it.
const BREATHING_ROOM_PX = 8;

/**
 * Publishes how far down the pinned bar reaches as `--question-jump-offset`,
 * so a question card's scroll margin clears the bar however tall it grows.
 * @param barRef - The pinned bar element.
 */
export function usePublishJumpOffset(barRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const publish = () => {
      // `top` is the sticky gap above the bar (the student top bar's height).
      const stickyTop = Number.parseFloat(getComputedStyle(bar).top) || 0;
      const offset = stickyTop + bar.offsetHeight + BREATHING_ROOM_PX;
      root.style.setProperty("--question-jump-offset", `${offset}px`);
    };
    publish();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--question-jump-offset");
    };
  }, [barRef]);
}
