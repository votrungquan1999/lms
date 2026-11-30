import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import {
  enroll,
  expectNoPageOverflow,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

const STUDENT_USERNAME = "result-bar-student";
const STUDENT_PASSWORD = "result-bar-student-password";
const STUDENT_NAME = "[result-bar] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "result-bar-student.json");

// Tall enough that the questions push the later ones below the fold.
const LONG_CONTENT = Array.from(
  { length: 40 },
  (_, i) => `Line ${i + 1} of the question.`,
).join("\n\n");

/**
 * Seeds a released result: scores 100, 60 and 0 on the first three questions
 * and a fourth left blank.
 * @param names - The test and course titles, so a spec can seed long ones.
 * @returns The course and test ids to open.
 */
async function seedResult(names: { test: string; course: string }) {
  return withDb(async (db) => {
    const student = await db
      .collection<StudentDocument>("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!student) throw new Error("Student not found after UI creation");

    const courseId = await insertCourse(db, { title: names.course });
    await enroll(db, { courseId, studentId: student.id });
    const testId = await insertTest(db, courseId, {
      title: names.test,
      gradesReleasedAt: new Date(),
    });
    const scores = [100, 60, 0, null];
    for (const [i, score] of scores.entries()) {
      const order = i + 1;
      const questionId = await insertQuestion(db, testId, {
        order,
        title: `[result-bar] Q${order}`,
        content: LONG_CONTENT,
      });
      if (score === null) continue;
      await insertAnswer(db, {
        testId,
        questionId,
        studentId: student.id,
        answer: { type: "free_text", text: `answer ${order}` },
      });
      await insertGrade(db, {
        testId,
        questionId,
        studentId: student.id,
        score,
        feedback: "ok",
      });
    }
    await insertSubmission(db, { testId, studentId: student.id });
    return { courseId, testId };
  });
}

/**
 * Opens the result as the result-bar student at the given screen size.
 * @param browser - The Playwright browser.
 * @param ids - The course and test to open.
 * @param viewport - Screen size.
 * @returns The page and its context, for closing.
 */
async function openAsStudent(
  browser: Browser,
  ids: { courseId: string; testId: string },
  viewport: { width: number; height: number },
) {
  const context = await browser.newContext({
    storageState: STUDENT_AUTH,
    viewport,
  });
  const page = await context.newPage();
  await page.goto(`/student/courses/${ids.courseId}/tests/${ids.testId}`);
  await expect(
    page.getByRole("navigation", { name: "Question navigator" }),
  ).toBeVisible();
  return { context, page };
}

test.describe("Result bar", () => {
  test.describe.configure({ mode: "serial" });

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

  test("on a computer the bar stays pinned under the top bar down to the last question, a box lands its graded card below the bar, and the ring follows", async ({
    browser,
  }) => {
    const ids = await seedResult({
      test: "[result-bar] Test",
      course: "[result-bar] Course",
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 1280,
      height: 720,
    });
    const topBar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    // Scrolled to the very bottom the bar still sits right under the top bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const topBarBox = await topBar.boundingBox();
    const pinned = await bar.boundingBox();
    if (!topBarBox || !pinned) throw new Error("bar has no box");
    expect(pinned.y).toBe(topBarBox.y + topBarBox.height);

    // A box lands the graded card's title below the bar, and its box takes the ring.
    await bar
      .getByRole("link", { name: /^Question 3: 0 \/ 100, wrong/ })
      .click();
    const title = page.getByText("Question 3: [result-bar] Q3");
    await expect(title).toBeInViewport();
    const barBox = await bar.boundingBox();
    const titleBox = await title.boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);
    await expect(
      bar.getByRole("link", { name: /^Question 3: .*, current$/ }),
    ).toHaveAttribute("aria-current", "true");

    await context.close();
  });

  test("with a long test and course name the bar wraps instead of overflowing at 768 and 1280", async ({
    browser,
  }) => {
    const long = Array.from({ length: 12 }, () => "Unbreakable").join("");
    const ids = await seedResult({
      test: `[result-bar] ${long}`,
      course: `[result-bar] ${long}`,
    });
    for (const width of [768, 1280]) {
      const { context, page } = await openAsStudent(browser, ids, {
        width,
        height: 720,
      });
      await expectNoPageOverflow(page);
      const bar = page.getByRole("navigation", { name: "Question navigator" });
      const box = await bar.boundingBox();
      expect(box?.width).toBeLessThanOrEqual(width);
      await expect(
        bar.getByRole("link", { name: "Back to course" }),
      ).toBeInViewport();
      await context.close();
    }
  });
});
