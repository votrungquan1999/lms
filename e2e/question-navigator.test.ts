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

  test("coming back to a test with a saved answer opens at the first question still left, and a first visit opens at the top", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [1] });
    const { context, page } = await openAsStudent(browser, ids);
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    await expect(page.locator("#question-2")).toBeFocused();
    await expect(page.getByText("[navigator] Q2")).toBeInViewport();
    const barBox = await bar.boundingBox();
    const titleBox = await page.getByText("[navigator] Q2").boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);

    const fresh = await seedTest({ questionCount: 3, answeredOrders: [] });
    await page.goto(`/student/courses/${fresh.courseId}/tests/${fresh.testId}`);
    await expect(page.getByText("[navigator] Q1")).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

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

    await q1Card.getByRole("button", { name: "Save answer" }).click();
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

      // The window must be the scroller: sticky bars break under any scrolling ancestor.
      const scroll = await bar.evaluate((el) => {
        let scrollingAncestors = 0;
        for (let node = el.parentElement; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (style.overflowX !== "visible" || style.overflowY !== "visible") {
            scrollingAncestors += 1;
          }
        }
        return {
          windowScrollTop: document.scrollingElement?.scrollTop ?? 0,
          scrollingAncestors,
          pinnedTop: Number.parseFloat(getComputedStyle(el).top),
        };
      });
      expect(scroll.windowScrollTop).toBeGreaterThan(0);
      expect(scroll.scrollingAncestors).toBe(0);
      // The declared height variable the bar pins to equals the top bar's real height.
      expect(scroll.pinnedTop).toBe(topBarBox.height);

      // A jumped-to question's title starts below the navigator, which sits below the top bar.
      // On a phone the boxes live in the Questions sheet.
      let picker = bar;
      if (viewport.width < 768) {
        const toggle = bar.getByRole("button", { name: "Questions" });
        await hydrated(toggle);
        await toggle.click();
        picker = page.getByRole("dialog", { name: "Questions" });
      }
      await picker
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
    await expect(check).toContainText(
      "You can't change your answers after you submit.",
    );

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
    await expect(
      page
        .getByRole("navigation", { name: "Main" })
        .getByRole("link", { name: "My courses" }),
    ).toBeEnabled();

    await context.close();
  });

  test("on a phone the Questions button opens a bottom sheet of 44px boxes, six to a row, and a pick closes it and lands on the question", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 60, answeredOrders: [2] });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const toggle = bar.getByRole("button", { name: "Questions" });
    await hydrated(toggle);

    // The bar holds the count and the button; no legend, boxes or Submit test.
    await expect(bar).toContainText("1 / 60 answered");
    await expect(
      bar.getByRole("link", { name: "Question 3, not answered" }),
    ).toBeHidden();
    await expect(bar.getByRole("button", { name: "Submit test" })).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    const sheet = page.getByRole("dialog", { name: "Questions" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("1 of 60 answered");
    const boxes = sheet
      .getByRole("navigation", { name: "All questions" })
      .getByRole("link");
    await expect(boxes).toHaveCount(60);

    // The sheet slides up as it opens, so wait for it to rest on the screen's bottom edge.
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox();
        return Math.round((box?.y ?? 0) + (box?.height ?? 0));
      })
      .toBe(844);

    // Six boxes of 44px share the first row; the seventh starts the next.
    // One snapshot of all seven, so a late frame of the slide cannot split the row.
    const rects = await boxes.evaluateAll((links) =>
      links.slice(0, 7).map((link) => {
        const { y, width, height } = link.getBoundingClientRect();
        return { y, width, height };
      }),
    );
    expect(rects).toHaveLength(7);
    for (const rect of rects) {
      expect(rect.width).toBe(44);
      expect(rect.height).toBe(44);
    }
    expect(new Set(rects.slice(0, 6).map((r) => r.y)).size).toBe(1);
    expect(rects[6].y).toBeGreaterThan(rects[0].y);

    // Sixty questions: the sheet stays within 85% of the screen and Submit test stays in view.
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox?.height).toBeLessThanOrEqual(844 * 0.85 + 1);
    await expect(
      sheet.getByRole("button", { name: "Submit test" }),
    ).toBeInViewport();

    // Picking a box closes the sheet and lands the title below the bar.
    await boxes.nth(2).click();
    await expect(sheet).toHaveCount(0);
    const title = page.getByText("Question 3: [navigator] Q3");
    await expect(title).toBeInViewport();
    const barBox = await bar.boundingBox();
    const titleBox = await title.boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);
    await expect(page.locator("#question-3")).toBeFocused();

    // Escape closes the sheet too.
    await toggle.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);

    await context.close();
  });

  test("on a phone the submit check is a bottom sheet with 44px boxes, Keep working leaves the page usable, and Submit test hands in", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [1] });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const toggle = bar.getByRole("button", { name: "Questions" });
    await hydrated(toggle);
    const check = page.getByRole("alertdialog");
    const openCheck = async () => {
      await toggle.click();
      await page
        .getByRole("dialog", { name: "Questions" })
        .getByRole("button", { name: "Submit test" })
        .click();
      await expect(check).toBeVisible();
    };

    // Submit test in the Questions sheet closes it and opens the check at the bottom of the screen.
    await openCheck();
    await expect(page.getByRole("dialog", { name: "Questions" })).toHaveCount(
      0,
    );
    await expect(check).toContainText("You've answered 1 out of 3 questions.");
    await expect(check).toContainText("2 questions unanswered.");
    await expect(check.getByText("Not answered · 2")).toBeVisible();
    // The sheet's open animation scales it, so wait for it to settle on the screen's bottom edge.
    await expect
      .poll(async () => {
        const box = await check.boundingBox();
        return Math.round((box?.y ?? 0) + (box?.height ?? 0));
      })
      .toBe(844);
    // The zoom ends a frame or two after the edge rounds to 844, so wait for the box's full size.
    const box3 = check.getByRole("link", {
      name: "Go to question 3, not answered",
    });
    await expect
      .poll(async () => {
        const box = await box3.boundingBox();
        return [box?.width, box?.height];
      })
      .toEqual([44, 44]);

    // Keep working closes it without handing in, and the page stays clickable and scrollable.
    await check.getByRole("button", { name: "Keep working" }).click();
    await expect(check).toHaveCount(0);
    await toggle.click();
    await expect(page.getByRole("dialog", { name: "Questions" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Questions" })).toHaveCount(
      0,
    );
    await page.mouse.wheel(0, 300);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);

    // A box closes the check and lands the question below the bar.
    await page.evaluate(() => window.scrollTo(0, 0));
    await openCheck();
    await check
      .getByRole("link", { name: "Go to question 3, not answered" })
      .click();
    await expect(check).toHaveCount(0);
    const title = page.getByText("[navigator] Q3");
    await expect(title).toBeInViewport();
    const barBox = await bar.boundingBox();
    const titleBox = await title.boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);

    // Submit test in the check hands the test in with the gaps.
    await openCheck();
    await check.getByRole("button", { name: "Submit test" }).click();
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10_000 });

    await context.close();
  });

  test("on a 700px phone the submit check spans the screen's width, and it stays open and switches form when the screen grows past 768px", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 3, answeredOrders: [1] });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 700,
      height: 900,
    });
    const toggle = page
      .getByRole("navigation", { name: "Question navigator" })
      .getByRole("button", { name: "Questions" });
    await hydrated(toggle);
    await toggle.click();
    await page
      .getByRole("dialog", { name: "Questions" })
      .getByRole("button", { name: "Submit test" })
      .click();
    const check = page.getByRole("alertdialog");
    await expect(check).toContainText("You've answered 1 out of 3 questions.");
    // The open animation scales the sheet, so wait for it to settle.
    await expect
      .poll(async () => {
        const box = await check.boundingBox();
        return [Math.round(box?.x ?? -1), Math.round(box?.width ?? 0)];
      })
      .toEqual([0, 700]);

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(check).toContainText(
      "You can't change your answers after you submit.",
    );
    await expect(check.getByRole("button", { name: "Cancel" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toHaveCount(0);

    await context.close();
  });

  test("the phone bar keeps its two rows at any number of questions, with the Questions button on screen at the bottom of the page", async ({
    browser,
  }) => {
    const small = await seedTest({ questionCount: 3, answeredOrders: [] });
    const large = await seedTest({ questionCount: 60, answeredOrders: [] });
    const phone = { width: 390, height: 844 };
    const heights: number[] = [];
    for (const ids of [small, large]) {
      const { context, page } = await openAsStudent(browser, ids, phone);
      const bar = page.getByRole("navigation", { name: "Question navigator" });
      heights.push((await bar.boundingBox())?.height ?? 0);
      if (ids === large) {
        await page.keyboard.press("End");
        await expect(
          bar.getByRole("button", { name: "Questions" }),
        ).toBeInViewport();
      }
      await context.close();
    }
    expect(heights[0]).toBeGreaterThan(0);
    expect(heights[1]).toBe(heights[0]);
  });

  for (const width of [390, 320]) {
    test(`at ${width}px the ring on the current box in the Questions sheet is not cut off by the sheet's scroll area`, async ({
      browser,
    }) => {
      const ids = await seedTest({ questionCount: 30, answeredOrders: [] });
      const { context, page } = await openAsStudent(browser, ids, {
        width,
        height: 700,
      });
      const toggle = page
        .getByRole("navigation", { name: "Question navigator" })
        .getByRole("button", { name: "Questions" });
      await hydrated(toggle);
      await toggle.click();
      const sheet = page.getByRole("dialog", { name: "Questions" });
      const current = sheet.locator('a[aria-current="true"]');
      await expect(current).toHaveCount(1);

      // The sheet slides up as it opens, so wait for it to rest before measuring.
      await expect
        .poll(async () => {
          const box = await sheet.boundingBox();
          return Math.round((box?.y ?? 0) + (box?.height ?? 0));
        })
        .toBe(700);

      // The ring draws outside the box by its width plus offset; it must stay inside the scroll area's visible padding box.
      const gap = await current.evaluate((box) => {
        const style = getComputedStyle(box);
        const reach =
          Number.parseFloat(style.outlineWidth) +
          Number.parseFloat(style.outlineOffset);
        const areaEl = box.parentElement?.parentElement;
        if (!areaEl) throw new Error("no scroll area");
        const a = areaEl.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        const left = a.left + areaEl.clientLeft;
        const top = a.top + areaEl.clientTop;
        return {
          reach,
          left: b.left - reach - left,
          top: b.top - reach - top,
          right: left + areaEl.clientWidth - (b.right + reach),
          bottom: top + areaEl.clientHeight - (b.bottom + reach),
        };
      });
      expect(gap.reach).toBeGreaterThan(0);
      expect(gap.left).toBeGreaterThanOrEqual(0);
      expect(gap.top).toBeGreaterThanOrEqual(0);
      expect(gap.right).toBeGreaterThanOrEqual(0);
      expect(gap.bottom).toBeGreaterThanOrEqual(0);

      await context.close();
    });
  }

  test("on a 320px phone the sheet's boxes stay 44px and wrap to fewer per row, and a resize past 768px closes the sheet", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 30, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 320,
      height: 640,
    });
    const toggle = page
      .getByRole("navigation", { name: "Question navigator" })
      .getByRole("button", { name: "Questions" });
    await hydrated(toggle);
    await toggle.click();
    const sheet = page.getByRole("dialog", { name: "Questions" });
    const boxes = sheet.getByRole("link");

    const first = await boxes.nth(0).boundingBox();
    expect(first?.width).toBe(44);
    let perRow = 0;
    for (let i = 0; i < 12; i++) {
      const rect = await boxes.nth(i).boundingBox();
      if (rect?.y === first?.y) perRow++;
    }
    expect(perRow).toBeLessThan(6);
    const overflow = await sheet.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 900, height: 700 });
    await expect(sheet).toHaveCount(0);

    await context.close();
  });

  test("a written answer types into a monospace code box that scrolls long lines sideways and keeps its indentation", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 1, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const box = page.getByPlaceholder("Type your answer here...");
    await hydrated(box);

    // The box asks for the code font and keeps spaces, tabs and long lines as typed.
    const style = await box.evaluate((el) => {
      const computed = getComputedStyle(el);
      return {
        fontFamily: computed.fontFamily,
        whiteSpace: computed.whiteSpace,
        tabSize: computed.tabSize,
        ligatures: computed.fontVariantLigatures,
        height: el.getBoundingClientRect().height,
      };
    });
    expect(style.fontFamily).toContain("JetBrains Mono");
    expect(style.whiteSpace).toBe("pre");
    expect(style.tabSize).toBe("4");
    expect(style.ligatures).toBe("none");
    expect(style.height).toBeGreaterThanOrEqual(236);

    // A long line scrolls inside the box; the page never scrolls sideways.
    await box.fill(`first line\n${"x".repeat(300)}`);
    const overflow = await box.evaluate((el) => ({
      boxScrolls: el.scrollWidth > el.clientWidth,
      pageScrolls:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    }));
    expect(overflow).toEqual({ boxScrolls: true, pageScrolls: false });

    // An indented second line survives the save and a reload (only outer blanks are trimmed).
    await box.fill("def f():\n    return 1");
    await page.getByRole("button", { name: "Save answer" }).click();
    await expect(
      page.getByRole("button", { name: "Edit answer" }),
    ).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Edit answer" }).click();
    await expect(page.getByPlaceholder("Type your answer here...")).toHaveValue(
      "def f():\n    return 1",
    );

    await context.close();
  });

  test("Tab indents in the answer box, Ctrl+Z undoes the indent, and Escape then Tab moves on to Save answer", async ({
    browser,
  }) => {
    const ids = await seedTest({ questionCount: 1, answeredOrders: [] });
    const { context, page } = await openAsStudent(browser, ids);
    const box = page.getByPlaceholder("Type your answer here...");
    await hydrated(box);

    await box.click();
    await page.keyboard.type("a");
    await page.keyboard.press("Tab");
    await expect(box).toHaveValue("a    ");
    await expect(box).toBeFocused();

    await page.keyboard.press("ControlOrMeta+z");
    await expect(box).toHaveValue("a");

    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    await expect(box).toHaveValue("a");
    await expect(
      page.getByRole("button", { name: "Save answer" }),
    ).toBeFocused();

    await context.close();
  });
});
