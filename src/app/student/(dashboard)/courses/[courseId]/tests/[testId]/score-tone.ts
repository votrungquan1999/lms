/**
 * Colour tone for a graded score, used to colour the card's left border and
 * its score badge. Values intentionally match the semantic Badge variant names
 * so a tone can be looked up directly in {@link SCORE_BADGE_VARIANT}.
 */
export enum ScoreTone {
  Success = "success",
  Warning = "warning",
  Destructive = "destructive",
}

/**
 * Maps a 0–100 score to a colour tone: success for full marks (100),
 * destructive for 0, and warning for anything in between (a fractional score
 * such as 99.5 is partly right).
 * @param score - The score to classify, expected in the 0–100 range.
 * @returns The {@link ScoreTone} for the score.
 */
export function getScoreTone(score: number): ScoreTone {
  if (score >= 100) return ScoreTone.Success;
  if (score <= 0) return ScoreTone.Destructive;
  return ScoreTone.Warning;
}

/**
 * Left-border colour classes for the card, keyed by tone. Full class strings
 * (not interpolated) so Tailwind's JIT keeps them.
 */
export const SCORE_BORDER_CLASS: Record<ScoreTone, string> = {
  [ScoreTone.Success]: "border-l-success",
  [ScoreTone.Warning]: "border-l-warning",
  [ScoreTone.Destructive]: "border-l-destructive",
};

/**
 * Badge `variant` to use for the score badge, keyed by tone.
 */
export const SCORE_BADGE_VARIANT: Record<
  ScoreTone,
  "success" | "warning" | "destructive"
> = {
  [ScoreTone.Success]: "success",
  [ScoreTone.Warning]: "warning",
  [ScoreTone.Destructive]: "destructive",
};
