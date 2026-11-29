import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import { hydrated } from "./hydrated";
import {
  enroll,
  insertAnswer,
  insertCourse,
  insertQuestion,
  insertTest,
  insertTestStart,
  withDb,
} from "./seed";
import { submitWholeTest } from "./submit-whole-test";

const STUDENT_USERNAME = "navigator-student";
const STUDENT_PASSWORD = "navigator-student-password";
const STUDENT_NAME = "[navigator] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "navigator-student.json");

// Tall enough that three questions push the last one well below the fold.
const LONG_CONTENT = Array.from(
  { length: 40 },
  (_, i) => `Line ${i + 1} of the question.`,
).join("\n\n");

interface SeedOptions {
  questionCount: number;
  answeredOrders: number[];
  timeLimitMinutes?: number;
}

/**
 * Seeds a course with the navigator student enrolled and one test.
 * @param options - How many questions, which ones have a saved answer, and an optional time limit.
 * @returns The course and test ids to open.
 */
async function seedTest({
  questionCount,
  answeredOrders,
  timeLimitMinutes,
}: SeedOptions) {
  return withDb(async (db) => {
    const student = await db
      .collection<StudentDocument>("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!student) throw new Error("Student not found after UI creation");

    const courseId = await insertCourse(db, { title: "[navigator] Course" });
    await enroll(db, { courseId, studentId: student.id });
    const testId = await insertTest(db, courseId, {
      title: "[navigator] Test",
      timeLimitMinutes: timeLimitMinutes ?? null,
    });
    for (let order = 1; order <= questionCount; order++) {
      const questionId = await insertQuestion(db, testId, {
        order,
        title: `[navigator] Q${order}`,
        content: LONG_CONTENT,
      });
      if (answeredOrders.includes(order)) {
        await insertAnswer(db, {
          testId,
          questionId,
          studentId: student.id,
          answer: { type: "free_text", text: `answer ${order}` },
        });
      }
    }
    return { courseId, testId };
  });
}

/**
 * Opens a test page as the logged-in navigator student.
 * @param browser - The Playwright browser.
 * @param ids - The course and test to open.
 * @param viewport - Screen size; the browser default (desktop) when omitted.
 * @returns The page and its context, for closing.
 */
async function openAsStudent(
  browser: Browser,
  ids: { courseId: string; testId: string },
  viewport?: { width: number; height: number },
) {
  const context = await browser.newContext({
    storageState: STUDENT_AUTH,
    ...(viewport && { viewport }),
  });
  const page = await context.newPage();
  await page.goto(`/student/courses/${ids.courseId}/tests/${ids.testId}`);
  return { context, page };
}

test.describe("Question navigator", () => {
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

  test("an untimed test shows a pinned bar with the answered count and one box per question, the saved one marked answered", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [2] });
    const { context, page } = await openAsStudent(browser, ids);

    const bar = page.getByRole("navigation", { name: "Question navigator" });
    await expect(bar).toContainText("1 / 3 answered");
    await expect(bar.getByRole("link")).toHaveText(["1", "2", "3"]);
    await expect(
      bar.getByRole("link", { name: "Question 2, answered" }),
    ).toBeVisible();
    await expect(
      bar.getByRole("link", { name: "Question 1, not answered" }),
    ).toBeVisible();
    await expect(
      bar.getByRole("link", { name: "Question 3, not answered" }),
    ).toBeVisible();

    // Still on screen after scrolling to the bottom of the test.
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await expect(page.getByText("[navigator] Q1")).not.toBeInViewport();
    await expect(bar).toBeInViewport();

    await context.close();
  });

  test("a box fills only once its answer is saved, not while the student is still typing", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 2, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const q1Card = page
      .locator("div[data-slot='card']")
      .filter({ hasText: "[navigator] Q1" });

    await q1Card.getByPlaceholder("Type your answer here...").fill("draft");
    await expect(bar).toContainText("0 / 2 answered");
    await expect(
      bar.getByRole("link", { name: "Question 1, not answered" }),
    ).toBeVisible();

    await q1Card.getByRole("button", { name: "Submit Answer" }).click();
    await expect(bar).toContainText("1 / 2 answered", { timeout: 10_000 });
    await expect(
      bar.getByRole("link", { name: "Question 1, answered" }),
    ).toBeVisible();

    await context.close();
  });

  test("clicking a question's box brings that question into view below the bar", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const q3Title = page.getByText("[navigator] Q3");
    await expect(q3Title).not.toBeInViewport();

    await bar.getByRole("link", { name: "Question 3, not answered" }).click();

    await expect(q3Title).toBeInViewport();
    // The pinned bar must not sit on top of the title it jumped to.
    const barBox = await bar.boundingBox();
    const titleBox = await q3Title.boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);

    await context.close();
  });

  for (const { label, questionCount, viewport } of [
    {
      label: "3 questions on a desktop",
      questionCount: 3,
      viewport: { width: 1280, height: 720 },
    },
    {
      label: "3 questions on a phone",
      questionCount: 3,
      viewport: { width: 390, height: 844 },
    },
    {
      label: "30 questions on a desktop",
      questionCount: 30,
      viewport: { width: 1280, height: 720 },
    },
  ]) {
    test(`the pinned navigator sits below the top bar and a jumped-to question starts below both: ${label}`, async ({
      browser,
    }) => {
      const ids = await seedTest({ questionCount, answeredOrders: [] });
      const { context, page } = await openAsStudent(browser, ids, viewport);
      const topBar = page
        .getByRole("banner")
        .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
      const bar = page.getByRole("navigation", { name: "Question navigator" });
      const lastTitle = page.getByText(`[navigator] Q${questionCount}`);

      // While scrolled down the navigator must not slide under the top bar.
      await page.evaluate(() => window.scrollTo(0, 600));
      const topBarBox = await topBar.boundingBox();
      const pinnedBox = await bar.boundingBox();
      if (!topBarBox || !pinnedBox) throw new Error("bar has no box");
      expect(pinnedBox.y).toBeGreaterThanOrEqual(
        topBarBox.y + topBarBox.height,
      );

      // A jumped-to question's title starts below the navigator, which sits below the top bar.
      if (viewport.width < 768) {
        await bar.getByRole("button", { name: "Questions" }).click();
      }
      await bar
        .getByRole("link", { name: `Question ${questionCount}, not answered` })
        .click();
      await expect(lastTitle).toBeInViewport();
      const jumpedBar = await bar.boundingBox();
      const titleBox = await lastTitle.boundingBox();
      if (!jumpedBar || !titleBox) throw new Error("bar or title has no box");
      expect(titleBox.y).toBeGreaterThanOrEqual(jumpedBar.y + jumpedBar.height);

      await context.close();
    });
  }

  test("a box in the submit check closes it and lands on that question below the bar, and the test still hands in with a gap", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [1] });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const q3Title = page.getByText("[navigator] Q3");
    await expect(q3Title).not.toBeInViewport();

    // The check lists the two unanswered questions.
    const submit = bar.getByRole("button", { name: "Submit test" });
    await hydrated(submit);
    await submit.click();
    const check = page.getByRole("alertdialog");
    await expect(check).toContainText("You answered 1 of 3 questions.");

    // A box closes the check and lands the question below the bar, focused.
    await check
      .getByRole("link", { name: "Go to question 3, not answered" })
      .click();
    await expect(check).toHaveCount(0);
    await expect(q3Title).toBeInViewport();
    const barBox = await bar.boundingBox();
    const titleBox = await q3Title.boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);
    await expect(page.locator("#question-3")).toBeFocused();

    // Submitting with the gaps still hands the test in.
    await submitWholeTest(page);
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10_000 });

    await context.close();
  });

  test("the box of the question on screen is marked current and the mark follows the student", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const box = (order: number) =>
      bar.getByRole("link", { name: new RegExp(`^Question ${order},`) });

    // The first question is current on arrival.
    await expect(box(1)).toHaveAttribute("aria-current", "true");
    await expect(box(1)).toHaveAccessibleName(/, current$/);
    await expect(box(3)).toHaveAttribute("aria-current", "false");

    // Jumping to question 3 moves the ring to its box.
    await box(3).click();
    await expect(box(3)).toHaveAttribute("aria-current", "true");
    await expect(box(1)).toHaveAttribute("aria-current", "false");

    // Jumping back moves it back.
    await box(1).click();
    await expect(box(1)).toHaveAttribute("aria-current", "true");
    await expect(box(3)).toHaveAttribute("aria-current", "false");

    await context.close();
  });

  test("on a 60-question test the boxes wrap inside the bar and a jump still lands the title below it", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 60, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const boxes = bar.getByRole("link");
    await expect(boxes).toHaveCount(60);

    // More than one row of boxes, all inside the bar's width.
    const barBox = await bar.boundingBox();
    const first = await boxes.first().boundingBox();
    const last = await boxes.last().boundingBox();
    if (!barBox || !first || !last) throw new Error("bar or box has no box");
    expect(last.y).toBeGreaterThan(first.y);
    expect(last.x + last.width).toBeLessThanOrEqual(barBox.x + barBox.width);

    // The title of a far question lands below the taller bar.
    const q60Title = page.getByText("[navigator] Q60");
    await boxes.last().click();
    await expect(q60Title).toBeInViewport();
    const afterJumpBar = await bar.boundingBox();
    const titleBox = await q60Title.boundingBox();
    if (!afterJumpBar || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(
      afterJumpBar.y + afterJumpBar.height,
    );

    await context.close();
  });

  test("on a timed test the time left sits in the pinned bar and stays on screen while scrolling", async ({
    browser,
  }) => {
    const ids = await seedTest({
      questionCount: 3,
      answeredOrders: [],
      timeLimitMinutes: 30,
    });
    const { context, page } = await openAsStudent(browser, ids);
    await page.getByRole("button", { name: "Start Test" }).click();

    const bar = page.getByRole("navigation", { name: "Question navigator" });
    await expect(bar).toContainText(/(30:00|29:\d\d) left/, {
      timeout: 10_000,
    });
    await expect(page.getByRole("timer")).toHaveCount(1);

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await expect(page.getByText("[navigator] Q1")).not.toBeInViewport();
    await expect(bar.getByRole("timer")).toBeInViewport();

    await context.close();
  });

  test("a submit check left open when the timer reaches 00:00 gives way to the handed-in page, with nothing left locked", async ({
    browser,
  }) => {
    const ids = await seedTest({
      questionCount: 2,
      answeredOrders: [],
      timeLimitMinutes: 1,
    });
    // Started 52 seconds ago, so the one-minute limit ends a few seconds after the page opens.
    await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: STUDENT_USERNAME });
      if (!student) throw new Error("Student not found after UI creation");
      await insertTestStart(db, {
        testId: ids.testId,
        studentId: student.id,
        startedAt: new Date(Date.now() - 52_000),
      });
    });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const submit = bar.getByRole("button", { name: "Submit test" });
    await hydrated(submit);
    await submit.click();
    await expect(page.getByRole("alertdialog")).toBeVisible();

    await expect(page.getByText("No answer — 0")).toHaveCount(2, {
      timeout: 30_000,
    });
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-scroll-locked",
      /.+/,
    );
    await expect(page.getByRole("link", { name: "My Courses" })).toBeEnabled();

    await context.close();
  });

  test("on a phone the boxes fold behind a Questions button while the count stays on screen", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [2] });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const toggle = bar.getByRole("button", { name: "Questions" });
    const q3Box = bar.getByRole("link", { name: "Question 3, not answered" });

    await expect(bar).toContainText("1 / 3 answered");
    await expect(q3Box).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(bar.getByRole("link")).toHaveText(["1", "2", "3"]);

    // Picking a question folds the boxes again so they don't cover it.
    await q3Box.click();
    await expect(page.getByText("[navigator] Q3")).toBeInViewport();
    await expect(q3Box).toBeHidden();
    await expect(bar).toContainText("1 / 3 answered");

    await context.close();
  });
});
