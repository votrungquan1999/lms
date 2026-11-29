"use client";

import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useState,
} from "react";

// Room left under the bar so a jumped-to title never touches it.
const BREATHING_ROOM_PX = 8;

// Used until the bar has been measured; student cards' CSS fallback is a larger 14rem (224px).
export const DEFAULT_JUMP_OFFSET_PX = 160;

const JumpOffsetContext = createContext(DEFAULT_JUMP_OFFSET_PX);

export const JumpOffsetProvider = JumpOffsetContext.Provider;

/**
 * How far down the page the pinned bar reaches, in pixels.
 * @returns The measured offset, or the default before the first measurement.
 */
export function useJumpOffset(): number {
  return useContext(JumpOffsetContext);
}

/**
 * Measures how far down the pinned bar reaches and publishes it as
 * `--question-jump-offset`, so a question card's scroll margin clears the bar
 * however tall it grows.
 * @param barRef - The pinned bar element.
 * @returns The measured offset in pixels, for observers that cannot read a CSS variable.
 */
export function usePublishJumpOffset(
  barRef: RefObject<HTMLElement | null>,
): number {
  const [offset, setOffset] = useState(DEFAULT_JUMP_OFFSET_PX);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const publish = () => {
      // `top` is the sticky gap above the bar (the student top bar's height).
      const stickyTop = Number.parseFloat(getComputedStyle(bar).top) || 0;
      const next = stickyTop + bar.offsetHeight + BREATHING_ROOM_PX;
      root.style.setProperty("--question-jump-offset", `${next}px`);
      setOffset(next);
    };
    publish();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(publish);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--question-jump-offset");
    };
  }, [barRef]);
  return offset;
}
