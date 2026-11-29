import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, test } from "@playwright/test";
import { SchoolService } from "../src/lib/school-service";
import type { StudentDocument } from "../src/lib/student-service";
import { hydrated } from "./hydrated";
import { withDb } from "./seed";

const PASSWORD = "phone-student-password";
const authDir = path.join(__dirname, "../playwright/.auth");
const PHONE = { width: 390, height: 844 };

/** Creates a student through the admin UI and saves their signed-in state. */
async function createStudent(
  browser: Browser,
  username: string,
  name: string,
): Promise<string> {
  const adminCtx = await browser.newContext({
    storageState: path.join(authDir, "admin.json"),
  });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto("/admin/students");
  await adminPage.getByRole("button", { name: "Add Student" }).first().click();
  await adminPage.getByLabel("Full Name").fill(name);
  await adminPage.getByLabel("Username").fill(username);
  await adminPage.getByLabel("Password").fill(PASSWORD);
  await adminPage.getByRole("button", { name: "Create Student" }).click();
  await expect(adminPage.getByText("created successfully")).toBeVisible({
    timeout: 10_000,
  });
  await adminCtx.close();

  const studentCtx = await browser.newContext({ storageState: undefined });
  const studentPage = await studentCtx.newPage();
  await studentPage.goto("/student/login");
  await studentPage.getByLabel("Username").fill(username);
  await studentPage.getByLabel("Password").fill(PASSWORD);
  await studentPage.getByRole("button", { name: "Sign In" }).click();
  await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
  fs.mkdirSync(authDir, { recursive: true });
  const statePath = path.join(authDir, `${username}.json`);
  await studentCtx.storageState({ path: statePath });
  await studentCtx.close();
  return statePath;
}

test.describe("Student phone menu", () => {
  test.describe.configure({ mode: "serial" });

  let soloState = "";
  let pairState = "";
  const SOLO = { username: "phone-solo", name: "[phone] Solo Student" };
  const PAIR = { username: "phone-pair", name: "[phone] Pair Student" };

  test.beforeAll(async ({ browser }) => {
    soloState = await createStudent(browser, SOLO.username, SOLO.name);
    pairState = await createStudent(browser, PAIR.username, PAIR.name);
    // The pair student also belongs to a second school
    await withDb(async (db) => {
      const school = await new SchoolService(db).ensureSchoolBySlug({
        slug: "phone-second",
        name: "Zz phone second school",
        createdBy: "e2e-phone",
      });
      await db
        .collection<StudentDocument>("student")
        .updateOne(
          { username: PAIR.username },
          { $addToSet: { schoolIds: school.id } },
        );
    });
  });

  test("on a phone the top bar folds into a menu button whose sheet holds My courses, Your name and Sign out, and Sign out lands on the sign-in page", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: soloState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");

    // The bar is 56px with a 44px menu button; the desktop name button is gone
    const menuButton = page.getByRole("button", {
      name: `Menu, signed in as ${SOLO.name}`,
    });
    await expect(menuButton).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: /^\[phone\] Solo Student/,
      }),
    ).toHaveCount(0);
    const bar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    expect((await bar.boundingBox())?.height).toBe(56);
    expect((await menuButton.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    // Opening it shows the sheet: who is signed in, and three items of at least 48px
    await hydrated(menuButton);
    await menuButton.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText(`@${SOLO.username}`);
    await expect(sheet.getByText("Switch school")).toHaveCount(0);
    for (const item of [
      sheet.getByRole("link", { name: "My courses" }),
      sheet.getByRole("link", { name: "Your name" }),
      sheet.getByRole("button", { name: "Sign out" }),
    ]) {
      await expect(item).toBeVisible();
      expect((await item.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }

    // Following a link closes the sheet
    await sheet.getByRole("link", { name: "Your name" }).click();
    await page.waitForURL("**/student/profile");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Sign out ends on the student sign-in page
    await hydrated(menuButton);
    await menuButton.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign out" })
      .click();
    await page.waitForURL("**/student/login");

    await context.close();
  });

  test("a two-school student switches school from the sheet and lands on home with the sheet closed", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: pairState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    // Starts away from home so landing there proves the switch redirected
    await page.goto("/student/profile");
    const menuButton = page.getByRole("button", {
      name: `Menu, signed in as ${PAIR.name}`,
    });
    await hydrated(menuButton);
    await menuButton.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Switch school")).toBeVisible();

    // The sheet lists both schools with the active one marked
    await expect(sheet.locator("[data-school-id]")).toHaveCount(2);
    const other = sheet.locator('[data-school-id][aria-current="false"]');
    const otherName = (await other.innerText()).trim();

    // When the student picks the other school
    await other.click();

    // Then home opens in that school with the sheet closed
    await page.waitForURL("**/student/dashboard");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await hydrated(menuButton);
    await menuButton.click();
    await expect(
      page.getByRole("dialog").locator('[data-school-id][aria-current="true"]'),
    ).toHaveText(otherName);

    await context.close();
  });

  test("a two-school student's sheet has Switch school rows at least 48px tall, stays within the screen, and closes after My courses", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: pairState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    // Starts away from home so landing there proves My courses was followed
    await page.goto("/student/profile");

    // The logo is a tap target a thumb can hit
    const logo = page.getByRole("banner").getByRole("link", {
      name: "STEM Venture",
    });
    expect((await logo.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    const menuButton = page.getByRole("button", {
      name: `Menu, signed in as ${PAIR.name}`,
    });
    await hydrated(menuButton);
    await menuButton.click();
    const sheet = page.getByRole("dialog");

    // Every Switch school row is at least 48px tall
    const rows = sheet.locator("[data-school-id]");
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }

    // The sheet never grows past 85% of the screen height
    expect((await sheet.boundingBox())?.height).toBeLessThanOrEqual(
      PHONE.height * 0.85 + 1,
    );

    // Following My courses closes the sheet
    await sheet.getByRole("link", { name: "My courses" }).click();
    await page.waitForURL("**/student/dashboard");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await context.close();
  });

  test("on a desktop the menu button is hidden and the name button shows", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: pairState,
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");

    await expect(
      page.getByRole("button", { name: /^Menu, signed in as/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("banner").getByRole("button", { name: PAIR.name }),
    ).toBeVisible();

    await context.close();
  });
});
