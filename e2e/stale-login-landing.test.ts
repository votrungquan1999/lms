import { expect, test } from "@playwright/test";
import { SchoolService } from "../src/lib/school-service";
import { withDb } from "./seed";

const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? "3001"}`;
const SESSION_COOKIE = "better-auth.session_token";

test.describe("Landing from the home page", () => {
  test("a signed-in admin opening the home page reaches To grade", async ({
    page,
  }) => {
    // When the admin (stored session) opens the home page
    await page.goto("/");

    // Then they land on To grade
    await page.waitForURL("**/admin/grading");
    await expect(page.getByRole("heading", { name: "To grade" })).toBeVisible();
  });

  test("a signed-in student opening the home page reaches the student dashboard", async ({
    page,
    browser,
  }) => {
    // Given a student created by the admin (own username, not lms-flow's)
    const username = `e2e-landing-${Date.now()}`;
    const password = "e2e-landing-password";
    await page.goto("/admin/students");
    await page.getByRole("button", { name: "Add Student" }).first().click();
    await page.getByLabel("Full Name").fill("Landing Student");
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create Student" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });

    // And the student is signed in, in a fresh context
    const context = await browser.newContext({ storageState: undefined });
    const studentPage = await context.newPage();
    await studentPage.goto("/student/login");
    await studentPage.getByLabel("Username").fill(username);
    await studentPage.getByLabel("Password").fill(password);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/dashboard", { timeout: 10000 });

    // When they open the home page again
    await studentPage.goto("/");

    // Then they land on the student dashboard
    await studentPage.waitForURL("**/student/dashboard");
    await expect(
      studentPage.getByRole("heading", { name: "Hi Landing Student" }),
    ).toBeVisible();

    await context.close();
  });
});

test.describe("Short addresses", () => {
  test("a signed-in admin opening /admin reaches To grade", async ({
    page,
  }) => {
    await page.goto("/admin");

    await page.waitForURL("**/admin/grading");
    await expect(page.getByRole("heading", { name: "To grade" })).toBeVisible();
  });

  test("a signed-out visitor opening /admin or /student reaches a sign-in page", async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    await page.goto("/admin");
    await page.waitForURL("**/admin/login*");

    await page.goto("/student");
    await page.waitForURL("**/student/login*");

    await context.close();
  });
});

test.describe("Links through sign-in", () => {
  test("a student who opens a link signed out lands on it after signing in", async ({
    page,
    browser,
  }) => {
    // Given a student created by the admin
    const username = `e2e-next-${Date.now()}`;
    const password = "e2e-next-password";
    await page.goto("/admin/students");
    await page.getByRole("button", { name: "Add Student" }).first().click();
    await page.getByLabel("Full Name").fill("Link Student");
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create Student" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });

    // When they open a student link while signed out
    const context = await browser.newContext({ storageState: undefined });
    const studentPage = await context.newPage();
    await studentPage.goto("/student/results?from=home");

    // Then the sign-in says it opens the link
    await studentPage.waitForURL("**/student/login?next=*");
    await expect(
      studentPage.getByText("Sign in to open this link."),
    ).toBeVisible();

    // And after signing in they land on that link
    await studentPage.getByLabel("Username").fill(username);
    await studentPage.getByLabel("Password").fill(password);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/results?from=home", {
      timeout: 10000,
    });

    await context.close();
  });

  test("an off-site next on the student sign-in is ignored", async ({
    page: adminPage,
    browser,
  }) => {
    // Given a student created by the admin
    const username = `e2e-offsite-${Date.now()}`;
    const password = "e2e-offsite-password";
    await adminPage.goto("/admin/students");
    await adminPage
      .getByRole("button", { name: "Add Student" })
      .first()
      .click();
    await adminPage.getByLabel("Full Name").fill("Offsite Student");
    await adminPage.getByLabel("Username").fill(username);
    await adminPage.getByLabel("Password").fill(password);
    await adminPage.getByRole("button", { name: "Create Student" }).click();
    await expect(adminPage.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });

    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    // When the sign-in page is opened with an off-site next
    await page.goto("/student/login?next=%2F%2Fevil.com");

    // Then it claims no waiting link
    await expect(
      page.getByText("Sign in to see your courses and tests."),
    ).toBeVisible();

    // And signing in lands on the student dashboard
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/student/dashboard", { timeout: 10000 });
    await context.close();
  });

  test("an admin who signs in on the student form goes straight to grading without passing a student page", async ({
    browser,
  }) => {
    // Given an admin account whose login is a username on the internal domain
    const username = `e2e-staff-${Date.now()}`;
    const password = "e2e-staff-password";
    const context = await browser.newContext({ storageState: undefined });
    const signUp = await context.request.post(
      `${BASE_URL}/api/auth/sign-up/email`,
      {
        data: {
          email: `${username}@lms.internal`,
          password,
          name: "Staff Account",
        },
      },
    );
    expect(signUp.ok()).toBeTruthy();
    const { user } = await signUp.json();
    await withDb(async (db) => {
      await db
        .collection("user")
        .updateOne(
          { email: `${username}@lms.internal` },
          { $set: { role: "admin" } },
        );
      const schools = new SchoolService(db);
      const school = await schools.ensureSchoolBySlug({
        slug: "e2e",
        name: "E2E School",
        createdBy: "e2e-setup",
      });
      await schools.addMembership(school.id, user.id, "e2e-setup");
    });
    // (sign-up logged this context in; clear it so the form is shown)
    await context.clearCookies();
    const page = await context.newPage();
    await page.goto("/student/login");
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password").fill(password);

    // When they submit, watching every page request made from then on
    const requested: string[] = [];
    page.on("request", (request) => {
      if (
        request.resourceType() === "document" ||
        request.url().includes("_rsc")
      ) {
        requested.push(new URL(request.url()).pathname);
      }
    });
    await page.getByRole("button", { name: "Sign In" }).click();

    // Then they end on grading, never routed through a student page
    await page.waitForURL("**/admin/grading", { timeout: 10000 });
    expect(requested).not.toContain("/student/dashboard");
    expect(requested).not.toContain("/student/login");

    await context.close();
  });
});

test.describe("Landing with a stale login", () => {
  test("a visitor whose saved login has gone stale lands on the home page signed out", async ({
    browser,
  }) => {
    // Given an anonymous context holding a dead session cookie
    // (storageState: undefined, or the project's admin session leaks in)
    const context = await browser.newContext({ storageState: undefined });
    await context.addCookies([
      { name: SESSION_COOKIE, value: "dead-login", url: BASE_URL },
    ]);
    const page = await context.newPage();

    // When opening the home page
    await page.goto("/");

    // Then the home page shows, signed out, with no leftover login cookie
    await expect(
      page.getByRole("heading", { name: "STEM Venture" }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === SESSION_COOKIE)).toBeUndefined();

    await context.close();
  });

  test("a dead login under another accepted cookie name does not loop", async ({
    browser,
  }) => {
    // Given a dead login under a name better-auth's sign-out doesn't expire here
    const context = await browser.newContext({ storageState: undefined });
    await context.addCookies([
      { name: "better-auth-session_token", value: "dead-login", url: BASE_URL },
    ]);
    const page = await context.newPage();

    // When opening the home page
    await page.goto("/");

    // Then the home page shows (no ERR_TOO_MANY_REDIRECTS) and the cookie is gone
    await expect(
      page.getByRole("heading", { name: "STEM Venture" }),
    ).toBeVisible();
    const cookies = await context.cookies();
    expect(
      cookies.find((c) => c.name === "better-auth-session_token"),
    ).toBeUndefined();

    await context.close();
  });
});

test.describe("Login pages for a signed-in user with no role", () => {
  test("a signed-in user with no teacher or student record sees Account Not Set Up on both login pages", async ({
    browser,
  }) => {
    // Given a freshly signed-up user: valid session, no admin or student record
    const context = await browser.newContext({ storageState: undefined });
    const signUp = await context.request.post(
      `${BASE_URL}/api/auth/sign-up/email`,
      {
        data: {
          email: `e2e-no-role-${Date.now()}@example.com`,
          password: "e2e-no-role-password",
          name: "No Role",
        },
      },
    );
    expect(signUp.ok()).toBeTruthy();
    const page = await context.newPage();

    for (const loginPath of ["/student/login", "/admin/login"]) {
      // test.step names the failing page in the report
      await test.step(loginPath, async () => {
        // When they open a login page
        await page.goto(loginPath);

        // Then they see the not-set-up notice, not the sign-in form
        await expect(page.getByText("Account Not Set Up")).toBeVisible();
        expect(new URL(page.url()).pathname).toBe(loginPath);
      });
    }

    await context.close();
  });
});
