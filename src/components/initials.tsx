/**
 * The uppercase first character of the first and last word of `name`; a
 * one-word name gives one character and a blank name gives none.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = Array.from(words[0])[0];
  if (words.length === 1) return first.toUpperCase();
  const last = Array.from(words[words.length - 1])[0];
  return `${first}${last}`.toUpperCase();
}

/** A round badge showing a person's initials. */
export function Initials({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
    >
      {initialsOf(name)}
    </span>
  );
}
