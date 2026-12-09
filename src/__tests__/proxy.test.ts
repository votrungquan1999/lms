import { NextRequest } from "next/server";
import { GET as redirectGet } from "src/app/redirect/route";
import proxy, { config as proxyConfig } from "src/proxy";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ getSession })),
}));

/**
 * Feature: nobody can create an account by posting straight at the sign-in
 * system — only the school's own screens can (BUG-1 boundary closure)
 */
describe("Feature: the sign-up endpoint refuses direct requests unless explicitly allowed", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("blocks a direct sign-up POST by default, opens only via the flag, and touches no other auth route", async () => {
    // Given ALLOW_PUBLIC_SIGNUP is unset (closed by default)
    vi.stubEnv("ALLOW_PUBLIC_SIGNUP", "");

    // When a request posts straight at the sign-up endpoint
    const blocked = await proxy(
      new NextRequest("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
      }),
    );

    // Then it is refused before ever reaching Better Auth
    expect(blocked.status).toBe(404);

    // Given the e2e escape hatch is explicitly opened
    vi.stubEnv("ALLOW_PUBLIC_SIGNUP", "true");

    // When the same request is made again
    const allowed = await proxy(
      new NextRequest("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
      }),
    );

    // Then it passes through to Better Auth
    expect(allowed.status).toBe(200);

    // And the matcher names only these exact routes — a wildcard here would
    // also gate sign-in/callback/sign-out/get-session
    expect(proxyConfig.matcher).toEqual([
      "/",
      "/admin/:path*",
      "/student/:path*",
      "/api/auth/sign-up/email",
    ]);
  });

  it("stays closed on any non-exact-'true' value, not just empty string", async () => {
    // Given the flag is set to a truthy-looking but non-exact value
    vi.stubEnv("ALLOW_PUBLIC_SIGNUP", "yes");

    // When a request posts straight at the sign-up endpoint
    const stillBlocked = await proxy(
      new NextRequest("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
      }),
    );

    // Then it is still refused — fail-closed on garbage, not truthy-parsed
    expect(stillBlocked.status).toBe(404);
  });

  it("leaves sign-in and OAuth callback untouched while signup is closed", async () => {
    // Given ALLOW_PUBLIC_SIGNUP is unset (closed by default)
    vi.stubEnv("ALLOW_PUBLIC_SIGNUP", "");

    // When a request hits sign-in or the OAuth callback, not the sign-up path
    const signIn = await proxy(
      new NextRequest("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
      }),
    );
    const callback = await proxy(
      new NextRequest("http://localhost:3000/api/auth/callback/google", {
        method: "GET",
      }),
    );

    // Then neither is refused — the deny branch checks the exact path, not a
    // prefix, independently of whatever Next's own matcher does at build time
    expect(signIn.status).not.toBe(404);
    expect(callback.status).not.toBe(404);
  });
});

/**
 * Feature: a stale session cookie never loops a visitor between `/` and
 * `/redirect` forever — the proxy alone only proves the bounce to
 * `/redirect`; chaining into the route handler is what proves the cookie
 * actually gets cleared, so the next visit to `/` doesn't bounce again.
 */
describe("Feature: a stale cookie is cleared, not bounced forever, between / and /redirect", () => {
  // better-auth writes the plain name over http and the `__Secure-` name
  // (with the Secure flag) over https, both at Path=/. getSessionCookie
  // also accepts a dash-joined prefix-name form as a fallback, so a stale
  // cookie under either naming scheme must bounce and clear the same way.
  it.each([
    ["better-auth.session_token", false],
    ["__Secure-better-auth.session_token", true],
    ["better-auth-session_token", false],
    ["__Secure-better-auth-session_token", true],
  ] as const)(
    "proxy sends a stale %s visit to /redirect, and /redirect clears that same cookie",
    async (cookieName, secure) => {
      // Given a request to "/" carrying a stale session cookie
      const staleCookie = `${cookieName}=stale`;
      const toHome = new NextRequest("http://localhost:3000/", {
        headers: { cookie: staleCookie },
      });

      // When it passes through the proxy
      const bounced = await proxy(toHome);

      // Then it is redirected to /redirect, never straight back to "/"
      expect(bounced.status).toBe(307);
      expect(new URL(bounced.headers.get("location") ?? "").pathname).toBe(
        "/redirect",
      );

      // And when that same cookie reaches /redirect with no resolvable session
      getSession.mockResolvedValueOnce(null);
      const cleared = await redirectGet(
        new Request("http://localhost:3000/redirect", {
          headers: { cookie: staleCookie },
        }),
      );

      // Then the visitor lands home and that exact cookie comes back expired
      // at Path=/ — a browser ignores a `__Secure-` clear that isn't itself
      // Secure, which would leave the cookie and loop the next visit to "/"
      expect(new URL(cleared.headers.get("location") ?? "").pathname).toBe("/");
      const clear = cleared.headers
        .getSetCookie()
        .find((c) => c.startsWith(`${cookieName}=;`));
      expect(clear).toBeDefined();
      expect(clear).toMatch(/; Path=\/(;|$)/);
      expect(clear).toMatch(/; Expires=Thu, 01 Jan 1970 00:00:00 GMT(;|$)/);
      expect(/; Secure(;|$)/.test(clear ?? "")).toBe(secure);
    },
  );
});

/**
 * Feature: signed-out visitors are sent to the student sign-in from every student page
 */
describe("Feature: student pages are protected at the proxy", () => {
  it.each([
    "/student/dashboard",
    "/student/courses/c1",
    "/student/profile",
    "/student/results",
  ])(
    "sends a visit to %s without a session to the student sign-in",
    async (path) => {
      const response = await proxy(
        new NextRequest(`http://localhost:3000${path}`),
      );

      expect(response.status).toBe(307);
      expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
        "/student/login",
      );
    },
  );
});

/**
 * Feature: every page under /admin and /student needs a session except the two sign-in pages
 */
describe("Feature: the proxy guards every admin and student page except sign-in", () => {
  it.each([
    ["/admin/grading", "/admin/login"],
    ["/admin/pools/p1", "/admin/login"],
    ["/admin/no-school", "/admin/login"],
    ["/admin", "/admin/login"],
    ["/student/anything-else", "/student/login"],
    ["/student", "/student/login"],
  ])("sends a signed-out visit to %s to %s", async (path, login) => {
    const response = await proxy(
      new NextRequest(`http://localhost:3000${path}`),
    );

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
      login,
    );
  });

  it.each(["/admin/login", "/student/login"])(
    "lets a signed-out visit to %s through",
    async (path) => {
      const response = await proxy(
        new NextRequest(`http://localhost:3000${path}?next=/x`),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it("guards a page whose path only starts with a sign-in path, such as /admin/login-help", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:3000/admin/login-help"),
    );

    expect(response.status).toBe(307);
  });
});

/**
 * Feature: the page a visitor asked for survives the sign-in
 */
describe("Feature: the sign-in redirect carries the requested page", () => {
  it("sends a student's course link to the student sign-in with the link and its query as next", async () => {
    const response = await proxy(
      new NextRequest(
        "http://localhost:3000/student/courses/c1/tests/t1?from=home",
      ),
    );

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/student/login");
    expect(location.searchParams.get("next")).toBe(
      "/student/courses/c1/tests/t1?from=home",
    );
  });

  it("sends a teacher's admin link to the teacher sign-in with the link as next", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:3000/admin/courses/c1?tab=students"),
    );

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/admin/login");
    expect(location.searchParams.get("next")).toBe(
      "/admin/courses/c1?tab=students",
    );
  });

  it("hands the requested path to the page guard in a request header", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:3000/student/courses/c1?x=1", {
        headers: { cookie: "better-auth.session_token=abc" },
      }),
    );

    expect(response.headers.get("x-middleware-request-x-requested-path")).toBe(
      "/student/courses/c1?x=1",
    );
  });
});

/**
 * Feature: a save made after the login ended reaches the server action, which
 * answers on the same screen, instead of the whole page being redirected
 */
describe("Feature: server action requests pass the sign-in redirect", () => {
  it.each([
    "/student/courses/c1/tests/t1",
    "/student/profile",
    "/admin/courses",
  ])(
    "lets a %s request carrying Next-Action through without a session",
    async (path) => {
      // When a server action is posted to a protected page with no session
      const response = await proxy(
        new NextRequest(`http://localhost:3000${path}`, {
          method: "POST",
          headers: { "next-action": "abc123" },
        }),
      );

      // Then it reaches the action, which answers the missing session itself
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it("sends a plain POST without Next-Action to the sign-in", async () => {
    const response = await proxy(
      new NextRequest("http://localhost:3000/student/profile", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(307);
  });
});
