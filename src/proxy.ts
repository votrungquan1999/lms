import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { isPublicSignUpAllowed } from "src/lib/config";
import { REQUESTED_PATH_HEADER } from "src/lib/requested-path";
import { loginPathWithReturn } from "src/lib/return-path";

const LOGIN_PATHS = ["/admin/login", "/student/login"];

/** Every admin and student page needs a session except the two sign-in pages.
 * A page left off this check loads blank when Back returns to it after sign-out. */
function isProtectedPath(path: string): boolean {
  const isAdminOrStudent =
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/student" ||
    path.startsWith("/student/");
  const isLogin = LOGIN_PATHS.some(
    (login) => path === login || path.startsWith(`${login}/`),
  );
  return isAdminOrStudent && !isLogin;
}

/** Only this exact path is gated — never a `/api/auth/:path*` wildcard,
 * which would also block sign-in/callback/sign-out/get-session. */
const SIGN_UP_PATH = "/api/auth/sign-up/email";

export default async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;

  // Direct signup is closed by default (BUG-1) — only the school's own
  // screens (invite links, bulk import) create accounts in-process, which
  // never goes through this HTTP boundary.
  if (path === SIGN_UP_PATH && !isPublicSignUpAllowed()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const sessionCookie = getSessionCookie(req);

  // Redirect authenticated users from landing page to role-based redirect
  if (path === "/" && sessionCookie) {
    return NextResponse.redirect(new URL("/redirect", req.nextUrl));
  }

  const isProtectedRoute = isProtectedPath(path);

  // A server action posted after the login ended must reach the action: it
  // answers the missing session on the same screen, where a redirect would
  // replace the page and lose what was typed.
  const isServerAction = req.headers.has("next-action");

  // Redirect to login if accessing protected route without session
  if (isProtectedRoute && !sessionCookie && !isServerAction) {
    const loginPath = loginPathWithReturn(
      `${path}${req.nextUrl.search}`,
      path.startsWith("/admin") ? "admin" : "student",
    );
    return NextResponse.redirect(new URL(loginPath, req.nextUrl));
  }

  // Server pages can't see the URL they were opened on; the page guard reads
  // it from here to send a stale login back to the same page after sign-in.
  const forwardedHeaders = new Headers(req.headers);
  forwardedHeaders.set(REQUESTED_PATH_HEADER, `${path}${req.nextUrl.search}`);
  return NextResponse.next({ request: { headers: forwardedHeaders } });
}

// Next parses this array statically at build time, before constant folding —
// a variable reference here is unresolvable and silently discards the whole
// matcher, widening the proxy to every route. Keep it a literal; SIGN_UP_PATH
// above is for the runtime comparison only.
export const config = {
  matcher: ["/", "/admin/:path*", "/student/:path*", "/api/auth/sign-up/email"],
};
