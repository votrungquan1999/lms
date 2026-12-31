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

const STUDENT_USERNAME = "signedout-student";
const STUDENT_PASSWORD = "signedout-student-password";
const STUDENT_NAME = "[signedout] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "signedout-student.json");

/**
 * Seeds a course with the signedout student enrolled and a one-question test.
 * @returns The course and test ids to open.
 */
async function seedTest() {
  return withDb(async (db) => {
    const student = await db
      .collection<StudentDocument>("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!student) throw new Error("Student not found after UI creation");

    const courseId = await insertCourse(db, { title: "[signedout] Course" });
    await enroll(db, { courseId, studentId: student.id });
    const testId = await insertTest(db, courseId, {
      title: "[signedout] Test",
    });
    await insertQuestion(db, testId, {
      order: 1,
      title: "[signedout] Q1",
      content: "Answer it.",
    });
    return { courseId, testId };
  });
}

/**
 * Opens the test as the logged-in signedout student in a fresh browser context.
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

test.describe("Saving after sign-out or while offline", () => {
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

  test("a written answer stays in the box with a sign-in message when the login ended", async ({
    browser,
  }) => {
    // Given a student on a free-text question, with the answer typed
    const ids = await seedTest();
    const { context, page } = await openAsStudent(browser, ids);
    const box = page.getByPlaceholder("Type your answer here...");
    await hydrated(box);
    await box.fill("Paris");

    // When the login ends and they press Save answer
    await context.clearCookies();
    await page.getByRole("button", { name: "Save answer" }).click();

    // Then the message shows, the answer is still in the box, and Sign in opens a new tab
    await expect(
      page.getByText("You were signed out. Sign in again to save your answer."),
    ).toBeVisible();
    await expect(box).toHaveValue("Paris");
    const link = page.getByRole("link", { name: "Sign in" });
    await expect(link).toHaveAttribute("href", "/student/login");
    await expect(link).toHaveAttribute("target", "_blank");

    await context.close();
  });

  test("a written answer stays in the box when the internet drops, and saves once it is back", async ({
    browser,
  }) => {
    // Given a student on a free-text question, with the answer typed
    const ids = await seedTest();
    const { context, page } = await openAsStudent(browser, ids);
    const box = page.getByPlaceholder("Type your answer here...");
    await hydrated(box);
    await box.fill("Paris");

    // When the internet drops and they press Save answer
    await context.setOffline(true);
    await page.getByRole("button", { name: "Save answer" }).click();

    // Then the message shows and the answer is still in the box
    await expect(
      page.getByText("Not saved. Check your internet and try again."),
    ).toBeVisible();
    await expect(box).toHaveValue("Paris");

    // When the internet is back and they press Save answer again
    await context.setOffline(false);
    await page.getByRole("button", { name: "Save answer" }).click();

    // Then the saved answer shows
    await expect(
      page.getByRole("button", { name: "Edit answer" }),
    ).toBeVisible();
    await expect(page.getByText("Paris")).toBeVisible();

    await context.close();
  });
});
