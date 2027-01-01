import { foldText } from "./search-text";

/**
 * The username rule for people choosing their own: lowercase letters, digits,
 * dots, underscores, plus and dash, 3-32 characters, never starting with a
 * separator. The sign-in account stores the username as a made-up email, whose
 * own rule refuses two dots in a row and a dot at the end. Shared by the
 * self-signup form and the Google provisioner so a username accepted on one
 * path can never silently disagree with the other.
 */
export const USERNAME_PATTERN =
  /^(?!.*\.\.)[a-z0-9][a-z0-9._+-]{1,30}[a-z0-9_+-]$/;

const MAX_LENGTH = 32;

/**
 * Turns what someone typed into a username the rule accepts, or null when too
 * little is left. Reads only the typed text, never the accounts, so it can't
 * tell anyone which usernames exist.
 * @param typed - The refused username.
 */
export function suggestUsername(typed: string): string | null {
  const username = foldText(typed)
    .replace(/[^a-z0-9._+-]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._+-]+/, "")
    .slice(0, MAX_LENGTH)
    .replace(/\.$/, "");
  return USERNAME_PATTERN.test(username) ? username : null;
}

/**
 * Why a username was refused, with a valid one to try when there is one.
 * @param typed - The refused username.
 */
export function usernameRefusal(typed: string): string {
  const rule =
    "A username is 3 to 32 letters, numbers, dots, dashes or underscores, with no spaces or accents.";
  const suggestion = suggestUsername(typed);
  return suggestion ? `${rule} Try “${suggestion}”.` : rule;
}
