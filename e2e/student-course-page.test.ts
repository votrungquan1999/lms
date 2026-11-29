import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import {
  enroll,
  insertCourse,
  insertQuestion,
  insertTest,
  withDb,
} from "./seed";

const STUDENT_USERNAME = "coursepage-student";
const STUDENT_PASSWORD = "coursepage-student-password";
const STUDENT_NAME = "[coursepage] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "coursepage-student.json");

test.describe("Student course page", () => {
  test.describe.configure({ mode: "serial" });

  // A real signed-in student: the page needs a Better Auth session a raw insert cannot make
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

  test("only the column header stays pinned under the top bar on desktop, and nothing is pinned on a phone", async ({
    browser,
  }) => {
    // Given a course with 30 tests the student has not started
    const courseId = await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: STUDENT_USERNAME });
      if (!student) throw new Error("Student not found after UI creation");
      const id = await insertCourse(db, { title: "[coursepage] Long course" });
      await enroll(db, { courseId: id, studentId: student.id });
      for (let i = 0; i < 30; i++) {
        const testId = await insertTest(db, id, {
          title: `Test number ${i}`,
          createdAt: new Date(Date.now() - i * 60_000),
        });
        await insertQuestion(db, testId);
      }
      return id;
    });
    const context = await browser.newContext({ storageState: STUDENT_AUTH });
    const page = await context.newPage();
    const header = page.getByTestId("all-tests-header");
    const chips = page.getByRole("group", { name: "Filter tests" });

    // When a short desktop window scrolls down the list
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.goto(`/student/courses/${courseId}`);
    await expect(header).toBeVisible();
    await page.mouse.move(640, 300);
    // Far enough to pass the 30-row To do card and reach the All tests header
    await page.mouse.wheel(0, 6000);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(800);

    // Then the column header sits exactly under the top bar, and the chips have scrolled away
    const topBar = await page.getByRole("banner").first().boundingBox();
    const pinned = await header.boundingBox();
    expect(topBar).not.toBeNull();
    expect(pinned?.y).toBeCloseTo((topBar?.y ?? 0) + (topBar?.height ?? 0), 0);
    await expect(chips).not.toBeInViewport();

    // When the window is a phone
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto(`/student/courses/${courseId}`);
    await expect(page.getByRole("region", { name: /All tests/ })).toBeVisible();
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 2500);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(800);

    // Then there is no column header, and the chips and search have scrolled away
    await expect(header).toBeHidden();
    await expect(chips).not.toBeInViewport();
    await expect(
      page.getByRole("searchbox", { name: "Search tests" }),
    ).not.toBeInViewport();

    await context.close();
  });

  test("on a phone the filter chips and the search box are at least 44px tall", async ({
    browser,
  }) => {
    const courseId = await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: STUDENT_USERNAME });
      if (!student) throw new Error("Student not found after UI creation");
      const id = await insertCourse(db, { title: "[coursepage] Short course" });
      await enroll(db, { courseId: id, studentId: student.id });
      const testId = await insertTest(db, id, { title: "Only test" });
      await insertQuestion(db, testId);
      return id;
    });
    const context = await browser.newContext({ storageState: STUDENT_AUTH });
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/student/courses/${courseId}`);

    const chips = page
      .getByRole("group", { name: "Filter tests" })
      .getByRole("button");
    await expect(chips).toHaveCount(5);
    for (const chip of await chips.all()) {
      expect((await chip.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    const search = page.getByRole("searchbox", { name: "Search tests" });
    expect((await search.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    await context.close();
  });
});
