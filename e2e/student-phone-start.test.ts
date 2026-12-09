import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import { hydrated } from "./hydrated";
import {
  enroll,
  expectNoPageOverflow,
  insertCourse,
  insertQuestion,
  insertRedoRequest,
  insertTest,
  withDb,
} from "./seed";

const USERNAME = "phone-start";
const PASSWORD = "phone-start-password";
const NAME = "[phone-start] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STATE = path.join(authDir, `${USERNAME}.json`);
const PHONE = { width: 390, height: 844 };
const DESCRIPTION =
  "Loops, strings and reading files. Write code answers in Python or C++.";

test.describe("Student timed start page on a phone", () => {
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
    await adminPage.getByLabel("Full Name").fill(NAME);
    await adminPage.getByLabel("Username").fill(USERNAME);
    await adminPage.getByLabel("Password").fill(PASSWORD);
    await adminPage.getByRole("button", { name: "Create Student" }).click();
    await expect(adminPage.getByText("created successfully")).toBeVisible({
      timeout: 10_000,
    });
    await adminCtx.close();

    const studentCtx = await browser.newContext({ storageState: undefined });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto("/student/login");
    await studentPage.getByLabel("Username").fill(USERNAME);
    await studentPage.getByLabel("Password").fill(PASSWORD);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
    fs.mkdirSync(authDir, { recursive: true });
    await studentCtx.storageState({ path: STATE });
    await studentCtx.close();
  });

  test("fits one 390x844 screen with Start test pinned to the bottom and a back link a thumb can hit", async ({
    browser,
  }) => {
    // Given a 45-minute test of 30 questions (20 single choice, 10 written) the student has not started
    const { courseId, testId } = await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: USERNAME });
      if (!student) throw new Error("Student not found after UI creation");
      const courseId = await insertCourse(db, {
        title: "[phone-start] Stem T-coding",
      });
      await enroll(db, { courseId, studentId: student.id });
      const testId = await insertTest(db, courseId, {
        title: "[phone-start] Oct 25 Test",
        description: DESCRIPTION,
        timeLimitMinutes: 45,
      });
      for (let order = 1; order <= 30; order++) {
        const choice = order <= 20;
        await insertQuestion(db, testId, {
          title: `[phone-start] Question ${order}`,
          order,
          type: choice ? "single_select" : "free_text",
          options: choice
            ? [
                { id: crypto.randomUUID(), text: "Yes", isCorrect: true },
                { id: crypto.randomUUID(), text: "No", isCorrect: false },
              ]
            : null,
        });
      }
      return { courseId, testId };
    });

    // When the student opens it on a phone
    const context = await browser.newContext({
      storageState: STATE,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto(`/student/courses/${courseId}/tests/${testId}`);
    const start = page.getByRole("button", { name: "Start test" });
    await hydrated(start);

    // Then the page does not scroll
    const heights = await page.evaluate(() => ({
      content: document.scrollingElement?.scrollHeight ?? 0,
      window: window.innerHeight,
    }));
    expect(heights.content).toBeLessThanOrEqual(heights.window);
    await expectNoPageOverflow(page);

    // And Start test is fixed to the bottom, fully in view, and one tap high enough
    expect(await start.evaluate((el) => getComputedStyle(el).position)).toBe(
      "fixed",
    );
    const box = await start.boundingBox();
    if (!box) throw new Error("Start test has no box");
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
    expect(box.y + box.height).toBeGreaterThanOrEqual(PHONE.height - 80);
    expect(box.height).toBeGreaterThanOrEqual(52);
    expect(box.width).toBeGreaterThanOrEqual(PHONE.width - 40);

    // And the back link is at least 44px tall and the breadcrumb is gone
    const back = page.getByRole("link", { name: "‹ My courses" });
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expect(back).toHaveAttribute("href", "/student/dashboard");
    await expect(
      page.getByRole("navigation", { name: "breadcrumb" }),
    ).toBeHidden();

    // And the phone facts show once, with the desktop rules box and Not now out of the way
    const facts = page.getByLabel("About this test");
    await expect(facts).toContainText(DESCRIPTION);
    await expect(facts).toContainText("30 · 20 single choice · 10 written");
    await expect(facts).toContainText("45 minutes");
    await expect(page.getByRole("note")).toContainText("Timed test");
    await expect(page.getByLabel("While you work")).toContainText(
      "All 30 questions are on one page. Tap Questions to jump to any of them.",
    );
    await expect(
      page.getByText("The timer starts when you press Start test."),
    ).toBeHidden();
    await expect(page.getByRole("link", { name: "Not now" })).toBeHidden();

    await context.close();
  });

  test("with an open redo the notice shows, the page may scroll, and Start test stays pinned", async ({
    browser,
  }) => {
    // Given a timed test with many questions and a redo request, never handed in
    const { courseId, testId } = await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: USERNAME });
      if (!student) throw new Error("Student not found after UI creation");
      const courseId = await insertCourse(db, {
        title: "[phone-start] Redo course",
      });
      await enroll(db, { courseId, studentId: student.id });
      const testId = await insertTest(db, courseId, {
        title: "[phone-start] Redo Test",
        description: DESCRIPTION.repeat(6),
        timeLimitMinutes: 45,
      });
      for (let order = 1; order <= 30; order++) {
        await insertQuestion(db, testId, {
          title: `[phone-start] Redo question ${order}`,
          order,
        });
      }
      await insertRedoRequest(db, { testId, studentId: student.id });
      return { courseId, testId };
    });

    // When the student opens it on a phone
    const context = await browser.newContext({
      storageState: STATE,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto(`/student/courses/${courseId}/tests/${testId}`);
    const start = page.getByRole("button", { name: "Start test" });
    await hydrated(start);

    // Then the notice shows without the full-time sentence, since they never started
    const notice = page.getByRole("status", {
      name: "Your teacher asked you to redo this test",
    });
    await expect(notice).toContainText("Requested on");
    await expect(notice).not.toContainText("full time limit");
    await expectNoPageOverflow(page);

    // And Start test is pinned at the bottom both before and after scrolling to the end
    const before = await start.boundingBox();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const after = await start.boundingBox();
    if (!before || !after) throw new Error("Start test has no box");
    expect(await start.evaluate((el) => getComputedStyle(el).position)).toBe(
      "fixed",
    );
    expect(after.y).toBeCloseTo(before.y, 0);
    expect(after.y + after.height).toBeLessThanOrEqual(PHONE.height);
    expect(after.y + after.height).toBeGreaterThanOrEqual(PHONE.height - 80);

    await context.close();
  });
});
