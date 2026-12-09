/**
 * Feature: Teacher sign-in with Google on /admin/login
 *
 * Google is faked: the sign-in POST returns a Google-looking address, and that
 * address is fulfilled with a redirect back to the login page.
 */
import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";

const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? "3001"}`;
const GOOGLE_ORIGIN = "https://accounts.google.com";

test.describe("Admin Google sign-in button", () => {
  test("a teacher is sent to Google's account picker and every error returns to the admin login", async ({
    browser,
  }) => {
    // Given a signed-out visitor (the project default is the admin session)
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    // And Google is faked: capture the callback URLs, hand back a Google address
    let postedBody: Record<string, unknown> = {};
    await page.route("**/api/auth/sign-in/social", async (route) => {
      postedBody = route.request().postDataJSON();
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          url: `${GOOGLE_ORIGIN}/o/oauth2/v2/auth?client_id=e2e`,
          redirect: false,
        }),
      });
    });
    const googleHop = new Promise<URL>((resolve) => {
      void page.route(`${GOOGLE_ORIGIN}/**`, async (route) => {
        resolve(new URL(route.request().url()));
        await route.fulfill({
          status: 302,
          headers: { location: `${BASE_URL}/admin/login` },
        });
      });
    });

    // When they press Sign in with Google
    await page.goto(`${BASE_URL}/admin/login`);
    const google = page.getByRole("button", { name: "Sign in with Google" });
    await hydrated(google);
    await google.click();
    const googleUrl = await googleHop;

    // Then Google asks which account, and a cancelled sign-in comes back to the admin login
    expect(googleUrl.searchParams.get("prompt")).toBe("select_account");
    expect(postedBody).toMatchObject({
      errorCallbackURL: "/admin/login?error=google",
    });

    await context.close();
  });

  test("a teacher is told Google sign-in didn't start when the sign-in call is refused, and can try again", async ({
    browser,
  }) => {
    // Given a signed-out visitor and a refused social sign-in call
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();
    await page.route("**/api/auth/sign-in/social", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ message: "Too many requests" }),
      }),
    );

    // When they press Sign in with Google
    await page.goto(`${BASE_URL}/admin/login`);
    const google = page.getByRole("button", { name: "Sign in with Google" });
    await hydrated(google);
    await google.click();

    // Then they see the message and the button is usable again
    await expect(
      page.getByText("Google sign-in didn't start. Try again."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with Google" }),
    ).toBeEnabled();

    await context.close();
  });

  test("a teacher sent back by Google with an error is told sign-in didn't finish", async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    await page.goto(`${BASE_URL}/admin/login?error=google`);

    await expect(
      page.getByText("Google sign-in didn't finish. Please try again."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with Google" }),
    ).toBeVisible();

    await context.close();
  });
});
