/**
 * Makes `window.matchMedia` answer `(min-width: Npx)` queries for a screen of
 * the given width; the test setup's default stub reports a phone.
 * @param width - The screen width in pixels.
 * @returns A function that puts the previous `matchMedia` back.
 */
export function setScreenWidth(width: number): () => void {
  const original = window.matchMedia;
  window.matchMedia = (query: string) =>
    ({
      matches: Number(/min-width:\s*(\d+)px/.exec(query)?.[1]) <= width,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
  return () => {
    window.matchMedia = original;
  };
}
