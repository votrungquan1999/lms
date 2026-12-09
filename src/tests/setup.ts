import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";
import { hardenAiEnvironment } from "./harden-ai-environment";

// jsdom does not implement ResizeObserver. Radix UI primitives (used by shadcn
// Tabs/Popover/etc.) read it on mount, so we provide a minimal stub here so
// server-page render tests can render Radix-using subtrees without crashing.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom has no matchMedia; the sidebar's mobile hook reads it on mount.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}

// jsdom does not scroll; cards scrolled to on load or on a jump call this.
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom has no blob URLs; photo thumbnails create one per picked file.
if (typeof URL.createObjectURL === "undefined") {
  URL.createObjectURL = (blob: Blob | MediaSource) =>
    `blob:test/${blob instanceof File ? blob.name : "media"}`;
  URL.revokeObjectURL = () => {};
}

// next/font cannot load under vitest, so the answer box's font module is
// replaced by one that names the same family.
vi.mock("src/lib/fonts/answer-mono", () => ({
  answerMono: {
    className: "answer-mono",
    style: { fontFamily: "'JetBrains Mono', monospace" },
  },
}));

// Test runs never reach a real AI provider: the environment is hardened and a
// fetch guard rejects provider hosts.
hardenAiEnvironment();

const AI_PROVIDER_HOSTS = new Set([
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
  "runner.quanvo.dev",
]);
const realFetch = globalThis.fetch;

/**
 * Fetch for test runs: throws on AI provider hosts, delegates everything else.
 * A plain Error is not retried by the AI SDK, so the failure is immediate.
 * @param input - The request target.
 * @param init - The request options.
 * @returns The real fetch's response for non-provider hosts.
 */
globalThis.fetch = (input, init) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (AI_PROVIDER_HOSTS.has(url.host)) {
    throw new Error(`Blocked request to AI provider ${url.host} in a test run`);
  }
  return realFetch(input, init);
};
