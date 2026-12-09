export type ReturnRole = "student" | "admin";

const AREA: Record<ReturnRole, string> = {
  student: "/student",
  admin: "/admin",
};

const DEFAULT_LANDING: Record<ReturnRole, string> = {
  student: "/student/dashboard",
  admin: "/admin/grading",
};

/**
 * Accepts a post-sign-in return path only when it is a same-site page inside
 * the role's own area; anything else is null so callers fall back to the
 * default landing. Parsing against a dummy origin catches `//host`, `/\host`
 * and dot-segment escapes, because each changes the origin or the pathname.
 */
export function safeReturnPath(next: unknown, role: ReturnRole): string | null {
  if (typeof next !== "string" || next === "") return null;
  // Control characters and backslashes are never part of a real app link.
  for (const char of next) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || char === "\\") return null;
  }
  if (/%(5c|[01][0-9a-f])/i.test(next)) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;

  const base = "http://return-path.invalid";
  let parsed: URL;
  try {
    parsed = new URL(next, base);
  } catch {
    return null;
  }
  if (parsed.origin !== base) return null;

  const area = AREA[role];
  const path = parsed.pathname;
  if (!path.startsWith(`${area}/`)) return null;
  // The sign-in page itself would loop a signed-in user back onto it.
  if (path === `${area}/login` || path.startsWith(`${area}/login/`))
    return null;

  return `${path}${parsed.search}`;
}

/** The role's sign-in page, carrying the requested page when it is safe to return to. */
export function loginPathWithReturn(
  requestedPath: string | null | undefined,
  role: ReturnRole,
): string {
  const loginPath = `${AREA[role]}/login`;
  const safe = safeReturnPath(requestedPath, role);
  // Signing in already lands there, so no link is waiting.
  if (!safe || safe === DEFAULT_LANDING[role]) return loginPath;
  return `${loginPath}?next=${encodeURIComponent(safe)}`;
}
