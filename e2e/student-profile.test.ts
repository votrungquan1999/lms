import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import { hydrated } from "./hydrated";
import { withDb } from "./seed";

const STUDENT_USERNAME = "profile-student";
const STUDENT_PASSWORD = "profile-student-password";
const STUDENT_NAME = "[profile] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "profile-student.json");

test.describe("Student Your name page", () => {
  test.describe.configure({ mode: "serial" });

  // A real, UI-created and logged-in student: the layout needs an actual
  // Better Auth session, which a raw Mongo insert cannot produce.
  test.beforeAll(async ({ browser }) => {
    const adminCtx = await browser.newContext({
      storageState: path.join(authDir, "admin.json"),
    });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto("/admin/students");
    await adminPage
      .getByRole("button", { name: "Add Student" })
      .first()
      .click();
    await adminPage.getByLabel("Full Name").fill(STUDENT_NAME);
    await adminPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await adminPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await adminPage.getByRole("button", { name: "Create Student" }).click();
    await expect(adminPage.getByText("created successfully")).toBeVisible({
      timeout: 10_000,
    });
    await adminCtx.close();

    // storageState: undefined avoids inheriting the project's admin session
    const studentCtx = await browser.newContext({ storageState: undefined });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto("/student/login");
    await studentPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await studentPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
    fs.mkdirSync(authDir, { recursive: true });
    await studentCtx.storageState({ path: STUDENT_AUTH });
    await studentCtx.close();
  });

  test("a student renames themselves from the name menu and the top bar shows the new name", async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: STUDENT_AUTH });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    const topBar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });

    // When they open the name menu and follow "Your name"
    const nameButton = topBar.getByRole("button", { name: STUDENT_NAME });
    await hydrated(nameButton);
    await nameButton.click();
    await page.getByRole("menuitem", { name: "Your name" }).click();

    // Then the field holds the name teachers see, with the username and sign-in way beside it
    const field = page.getByLabel("Your name (what teachers see)");
    await expect(field).toHaveValue(STUDENT_NAME);
    await expect(page.getByText(`@${STUDENT_USERNAME}`).first()).toBeVisible();
    await expect(
      page.getByRole("group", { name: "How you sign in" }),
    ).toContainText(`With your username ${STUDENT_USERNAME} and password`);

    // When they type a new name and save
    await hydrated(field);
    await field.fill("Profile Pal");
    await page.getByRole("button", { name: "Save" }).click();

    // Then "Saved" shows, the top bar carries the new name and the record holds it
    await expect(page.getByRole("status")).toContainText("Saved");
    await expect(
      topBar.getByRole("button", { name: /Profile Pal/ }),
    ).toBeVisible();
    await expect
      .poll(() =>
        withDb(async (db) => {
          const student = await db
            .collection<StudentDocument>("student")
            .findOne({ username: STUDENT_USERNAME });
          return student?.displayName;
        }),
      )
      .toBe("Profile Pal");

    // And an empty name is refused with the old one kept
    await field.fill("   ");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Enter your name")).toBeVisible();
    await expect(
      topBar.getByRole("button", { name: /Profile Pal/ }),
    ).toBeVisible();

    await context.close();
  });

  test("signing out from the name menu lands on the student sign-in page", async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: STUDENT_AUTH });
    const page = await context.newPage();
    await page.goto("/student/dashboard");

    const nameButton = page.getByRole("banner").getByRole("button", {
      name: /Profile Pal|\[profile\] Student/,
    });
    await hydrated(nameButton);
    await nameButton.click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();

    await page.waitForURL("**/student/login");
    await context.close();
  });
});
