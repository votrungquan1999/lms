import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import { hydrated } from "./hydrated";
import {
  enroll,
  insertCourse,
  insertQuestion,
  insertTest,
  withDb,
} from "./seed";

const STUDENT_USERNAME = "flagger-student";
const STUDENT_PASSWORD = "flagger-student-password";
const STUDENT_NAME = "[flagger] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "flagger-student.json");

/**
 * Seeds a course with the flagger student enrolled and a two-question test.
 * @returns The course and test ids to open.
 */
async function seedTest() {
  return withDb(async (db) => {
    const student = await db
      .collection<StudentDocument>("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!student) throw new Error("Student not found after UI creation");

    const courseId = await insertCourse(db, { title: "[flagger] Course" });
    await enroll(db, { courseId, studentId: student.id });
    const testId = await insertTest(db, courseId, { title: "[flagger] Test" });
    for (const order of [1, 2]) {
      await insertQuestion(db, testId, {
        order,
        title: `[flagger] Q${order}`,
        content: "Answer it.",
      });
    }
    return { courseId, testId };
  });
}

/**
 * Opens the test as the logged-in flagger student in a fresh browser context.
 * @param browser - The Playwright browser.
 * @param ids - The course and test to open.
 * @returns The page and its context, for closing.
 */
async function openAsStudent(
  browser: Browser,
  ids: { courseId: string; testId: string },
) {
  const context = await browser.newContext({ storageState: STUDENT_AUTH });
  const page = await context.newPage();
  await page.goto(`/student/courses/${ids.courseId}/tests/${ids.testId}`);
  return { context, page };
}

test.describe("Flag for review", () => {
  test.describe.configure({ mode: "serial" });

  // A real, UI-created and logged-in student: the test page needs an actual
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

  test("a flagged question stays flagged after a reload", async ({
    browser,
  }) => {
    const ids = await seedTest();
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    const flag = page.getByRole("button", { name: "Flag for review" }).nth(1);
    await hydrated(flag);
    await flag.click();
    const flaggedBox = bar.getByRole("link", {
      name: /^Question 2, .*flagged/,
    });
    await expect(flaggedBox).toBeVisible();

    // The amber corner is the box's only visible sign of the flag; its label carries it for screen readers.
    const corner = (box: typeof flaggedBox) =>
      box.locator('[aria-hidden="true"]');
    await expect(corner(flaggedBox)).toBeVisible();
    expect((await corner(flaggedBox).boundingBox())?.width).toBe(9);
    await expect(
      corner(bar.getByRole("link", { name: /^Question 1, / })),
    ).toHaveCount(0);

    await page.reload();

    await expect(
      bar.getByRole("link", { name: /^Question 2, .*flagged/ }),
    ).toBeVisible();
    await expect(
      bar.getByRole("link", { name: /^Question 1, not answered/ }),
    ).not.toContainText("flagged");
    await expect(page.getByRole("button", { name: "Flagged" })).toHaveCount(1);

    await context.close();
  });

  test("handing the test in clears the flags saved on this device", async ({
    browser,
  }) => {
    const ids = await seedTest();
    const { context, page } = await openAsStudent(browser, ids);

    const flag = page.getByRole("button", { name: "Flag for review" }).first();
    await hydrated(flag);
    await flag.click();
    await expect(page.getByRole("button", { name: "Flagged" })).toBeVisible();
    const savedFlagKeys = () =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith("lms.flags.")),
      );
    expect(await savedFlagKeys()).toHaveLength(1);

    await page.getByRole("button", { name: "Submit Test for Grading" }).click();
    await page.getByRole("button", { name: "Confirm Submission" }).click();
    // Handed in with nothing answered: the cards turn into the graded view.
    await expect(page.getByText("No answer — 0")).toHaveCount(2, {
      timeout: 10000,
    });

    await expect.poll(savedFlagKeys).toHaveLength(0);

    await context.close();
  });
});
