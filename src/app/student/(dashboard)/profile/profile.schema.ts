import { z } from "zod";

export const MAX_DISPLAY_NAME_LENGTH = 60;

const EMPTY_NAME_MESSAGE = "Enter your name";

/**
 * The "Your name" field: invisible control and format characters (zero-width, text-direction) are dropped,
 * then whitespace runs (line breaks included) collapse to one space before the checks.
 */
export const displayNameSchema = z
  .string()
  .transform((value) =>
    value
      // Whitespace controls (tab, line break) stay so they collapse to a space below
      .replace(/(?!\s)[\p{Cc}\p{Cf}]/gu, "")
      .replace(/\s+/g, " ")
      .trim(),
  )
  .pipe(
    z
      .string()
      .min(1, EMPTY_NAME_MESSAGE)
      // A name of only symbols or punctuation would show as blank initials
      .refine((value) => /[\p{L}\p{N}]/u.test(value), EMPTY_NAME_MESSAGE)
      .refine(
        // Code points, so an emoji counts once
        (value) => Array.from(value).length <= MAX_DISPLAY_NAME_LENGTH,
        `Use at most ${MAX_DISPLAY_NAME_LENGTH} characters`,
      ),
  );
