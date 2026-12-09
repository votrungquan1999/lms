import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import {
  enroll,
  expectNoPageOverflow,
  expectWrapped,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertRedoRequest,
  insertSubmission,
  insertTest,
  insertTestStart,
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
 * Seeds a released result: scores 100, 60 and 0 on the first three questions,
 * a fourth left blank and 100 on any further ones.
 * @param names - The test and course titles, so a spec can seed long ones.
 * @param questionCount - How many questions the test has.
 * @param content - The question text; the default is tall enough to scroll.
 * @returns The course and test ids to open.
 */
async function seedResult(
  names: { test: string; course: string },
  questionCount = 4,
  content = LONG_CONTENT,
) {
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
    const firstScores = [100, 60, 0, null];
    const scores = Array.from({ length: questionCount }, (_, i) =>
      i < firstScores.length ? firstScores[i] : 100,
    );
    for (const [i, score] of scores.entries()) {
      const order = i + 1;
      const questionId = await insertQuestion(db, testId, {
        order,
        title: `[result-bar] Q${order}`,
        content,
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
 * Seeds a hand-in whose grades are not out: three answered questions and a
 * fourth left blank, with no grade and no release.
 * @param names - The test and course titles.
 * @param content - The question text; the default is tall enough to scroll.
 * @returns The course and test ids to open.
 */
async function seedWaiting(
  names: { test: string; course: string },
  content = LONG_CONTENT,
) {
  return withDb(async (db) => {
    const student = await db
      .collection<StudentDocument>("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!student) throw new Error("Student not found after UI creation");

    const courseId = await insertCourse(db, { title: names.course });
    await enroll(db, { courseId, studentId: student.id });
    const testId = await insertTest(db, courseId, { title: names.test });
    for (const order of [1, 2, 3, 4]) {
      const questionId = await insertQuestion(db, testId, {
        order,
        title: `[result-bar] Q${order}`,
        content,
      });
      if (order === 4) continue;
      await insertAnswer(db, {
        testId,
        questionId,
        studentId: student.id,
        answer: { type: "free_text", text: `answer ${order}` },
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

  test("the bar's back link returns to All results when the result was opened from there", async ({
    browser,
  }) => {
    const ids = await seedResult({
      test: "[result-bar] From results",
      course: "[result-bar] From results course",
    });
    const context = await browser.newContext({
      storageState: STUDENT_AUTH,
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    await page.goto("/student/results");
    await page
      .locator(
        `a[href="/student/courses/${ids.courseId}/tests/${ids.testId}?from=results"]`,
      )
      .click();
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    await bar.getByRole("link", { name: "Back to All results" }).click();
    await expect(page).toHaveURL(/\/student\/results$/);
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

  test("at 320px a timed redo with a long name shows Redo requested once, in the bar, without covering the count or the timer or widening the page", async ({
    browser,
  }) => {
    const long = Array.from({ length: 12 }, () => "Unbreakable").join("");
    const name = `[result-bar] ${long}`;
    const ids = await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: STUDENT_USERNAME });
      if (!student) throw new Error("Student not found after UI creation");
      const courseId = await insertCourse(db, {
        title: "[result-bar] Redo course",
      });
      await enroll(db, { courseId, studentId: student.id });
      const testId = await insertTest(db, courseId, {
        title: name,
        timeLimitMinutes: 30,
      });
      const questionId = await insertQuestion(db, testId, {
        order: 1,
        title: "[result-bar] Q1",
      });
      await insertAnswer(db, {
        testId,
        questionId,
        studentId: student.id,
        answer: { type: "free_text", text: "answer 1" },
      });
      await insertSubmission(db, { testId, studentId: student.id });
      await insertRedoRequest(db, { testId, studentId: student.id });
      await insertTestStart(db, {
        testId,
        studentId: student.id,
        startedAt: new Date(),
      });
      return { courseId, testId };
    });

    const { context, page } = await openAsStudent(browser, ids, {
      width: 320,
      height: 640,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const badge = bar.getByText("Redo requested", { exact: true });
    await expect(badge).toBeInViewport();
    await expect(
      page
        .getByText("Redo requested", { exact: true })
        .filter({ visible: true }),
    ).toHaveCount(1);
    await expectWrapped(bar.getByText(name, { exact: true }));
    await expectNoPageOverflow(page);

    // The badge shares the title row; the count and timer sit on their own line below it.
    const badgeBox = await badge.boundingBox();
    if (!badgeBox) throw new Error("badge has no box");
    for (const other of [bar.getByRole("status"), bar.getByRole("timer")]) {
      const box = await other.boundingBox();
      if (!box) throw new Error("count or timer has no box");
      expect(box.y).toBeGreaterThanOrEqual(badgeBox.y + badgeBox.height);
    }

    await context.close();
  });

  test("on a phone the strip shows the score and every box, pins under the top bar and has no title row, legend or Back to course", async ({
    browser,
  }) => {
    const ids = await seedResult(
      { test: "[result-bar] Phone", course: "[result-bar] Phone course" },
      30,
    );
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    // The strip holds the score and all 30 boxes, with nothing else.
    await expect(bar.getByText("/ 100")).toBeVisible();
    const boxes = bar.getByRole("link", { name: /^Question \d/ });
    await expect(boxes).toHaveCount(30);
    await expect(boxes.last()).toBeVisible();
    await expect(
      bar.getByRole("link", { name: "Back to course" }),
    ).toBeHidden();
    await expect(bar.getByText("Full marks")).toBeHidden();
    await expect(bar.getByText("[result-bar] Phone course")).toBeHidden();

    // Scrolled far down it still sits right under the phone top bar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const topBar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    const topBarBox = await topBar.boundingBox();
    const pinned = await bar.boundingBox();
    if (!topBarBox || !pinned) throw new Error("bar has no box");
    expect(pinned.y).toBe(topBarBox.y + topBarBox.height);
    await expectNoPageOverflow(page);

    await context.close();
  });

  test("on a phone the score card sits above the strip, and the strip stays pinned down to the last question", async ({
    browser,
  }) => {
    const ids = await seedResult(
      { test: "[result-bar] Order", course: "[result-bar] Order course" },
      30,
    );
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const card = page.getByRole("region", { name: "Your score" });
    const firstQuestion = page.getByText("Question 1: [result-bar] Q1");

    // Before scrolling: header, then the card, then the strip, then the questions.
    const cardBox = await card.boundingBox();
    const barBox = await bar.boundingBox();
    const questionBox = await firstQuestion.boundingBox();
    if (!cardBox || !barBox || !questionBox) throw new Error("no box");
    expect(cardBox.y).toBeLessThan(barBox.y);
    expect(barBox.y).toBeLessThan(questionBox.y);

    // The strip is still pinned under the top bar at the last question.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const topBar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    const topBarBox = await topBar.boundingBox();
    const pinned = await bar.boundingBox();
    if (!topBarBox || !pinned) throw new Error("bar has no box");
    expect(pinned.y).toBe(topBarBox.y + topBarBox.height);

    await context.close();
  });

  test("on a small phone with 60 questions the strip is about 3 rows tall, scrolls inside, and keeps the current box in view", async ({
    browser,
  }) => {
    const ids = await seedResult(
      { test: "[result-bar] Many", course: "[result-bar] Many course" },
      60,
    );
    const { context, page } = await openAsStudent(browser, ids, {
      width: 320,
      height: 568,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const boxes = bar.getByRole("link", { name: /^Question \d/ });
    const area = boxes.first().locator("../..");

    // 3 rows of 28px boxes with 4px gaps is 92px, plus 3px padding each side for the ring; the area stops there and scrolls.
    const { clientHeight, scrollHeight } = await area.evaluate((node) => ({
      clientHeight: node.clientHeight,
      scrollHeight: node.scrollHeight,
    }));
    expect(clientHeight).toBeGreaterThanOrEqual(88);
    expect(clientHeight).toBeLessThanOrEqual(100);
    expect(scrollHeight).toBeGreaterThan(clientHeight);
    // A swipe scrolls only an auto or scroll overflow; a hidden one clips the boxes out of reach.
    const overflowY = await area.evaluate(
      (node) => getComputedStyle(node).overflowY,
    );
    expect(["auto", "scroll"]).toContain(overflowY);
    // The page scrolls first so the pinned strip is on screen.
    await page.evaluate(() => window.scrollTo(0, 300));
    // The area really scrolls: one that let the boxes spill out would keep scrollTop at 0.
    const scrolledTo = await area.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
      return node.scrollTop;
    });
    expect(scrolledTo).toBeGreaterThan(0);
    await expect(boxes.last()).toBeInViewport();
    await expectNoPageOverflow(page);

    // Back at the top of the strip, box 50 sits below the area's visible rows.
    await area.evaluate((node) => {
      node.scrollTop = 0;
    });
    const box50 = bar.getByRole("link", { name: /^Question 50: / });
    const topAreaBox = await area.boundingBox();
    const hiddenBox = await box50.boundingBox();
    if (!topAreaBox || !hiddenBox) throw new Error("no box");
    expect(hiddenBox.y).toBeGreaterThanOrEqual(
      topAreaBox.y + topAreaBox.height,
    );

    // Scrolling the page to question 50 moves the ring there and the strip scrolls itself to show that box.
    await page
      .getByText("Question 50: [result-bar] Q50")
      .scrollIntoViewIfNeeded();
    const current = bar.getByRole("link", {
      name: /^Question 50: .*, current$/,
    });
    await expect(current).toHaveAttribute("aria-current", "true");
    // The strip scrolls in an effect after the ring moves, so the check retries until it has.
    const currentInsideArea = async () => {
      const areaBox = await area.boundingBox();
      const currentBox = await current.boundingBox();
      if (!areaBox || !currentBox) return false;
      return (
        currentBox.y - 3 >= areaBox.y &&
        currentBox.y + currentBox.height + 3 <= areaBox.y + areaBox.height
      );
    };
    await expect.poll(currentInsideArea).toBe(true);

    await context.close();
  });

  for (const width of [390, 320]) {
    for (const kind of ["graded", "waiting"] as const) {
      test(`at ${width}px the ring on the current box of the ${kind} strip is not cut off by the strip's scroll area`, async ({
        browser,
      }) => {
        const names = {
          test: `[result-bar] Ring ${kind} ${width}`,
          course: `[result-bar] Ring ${kind} ${width} course`,
        };
        const ids =
          kind === "graded"
            ? await seedResult(names, 4)
            : await seedWaiting(names);
        const { context, page } = await openAsStudent(browser, ids, {
          width,
          height: 700,
        });
        const bar = page.getByRole("navigation", {
          name: "Question navigator",
        });
        const current = bar.locator('a[aria-current="true"]');
        await expect(current).toHaveCount(1);

        // The ring draws outside the box by its width plus offset; it must stay inside the area's visible padding box.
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
  }

  test("on a phone a box lands its graded question below the strip, also when tapped from the unpinned strip at the top", async ({
    browser,
  }) => {
    const ids = await seedResult(
      { test: "[result-bar] Jump", course: "[result-bar] Jump course" },
      30,
    );
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    const title = page.getByText("Question 26: [result-bar] Q26");

    // Tapped from the strip's place at the top of the page, before it is pinned.
    await bar.getByRole("link", { name: /^Question 26: / }).click();
    await expect(title).toBeInViewport();
    const barBox = await bar.boundingBox();
    const titleBox = await title.boundingBox();
    if (!barBox || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);
    await expect(
      bar.getByRole("link", { name: /^Question 26: .*, current$/ }),
    ).toHaveAttribute("aria-current", "true");

    // Tapped again from the pinned strip, further up the list.
    await bar.getByRole("link", { name: /^Question 5: / }).click();
    const earlier = page.getByText("Question 5: [result-bar] Q5");
    await expect(earlier).toBeInViewport();
    const pinned = await bar.boundingBox();
    const earlierBox = await earlier.boundingBox();
    if (!pinned || !earlierBox) throw new Error("bar or title has no box");
    expect(earlierBox.y).toBeGreaterThanOrEqual(pinned.y + pinned.height);

    await context.close();
  });

  test("on a computer the waiting bar pins under the top bar above the submitted message, and a box lands its answer card below it", async ({
    browser,
  }) => {
    const ids = await seedWaiting({
      test: "[result-bar] Waiting",
      course: "[result-bar] Waiting course",
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 1280,
      height: 720,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    // The bar holds grey boxes and Back to course, and no score.
    await expect(bar.getByText("Not graded yet")).toBeVisible();
    await expect(
      bar.getByRole("link", { name: "Back to course" }),
    ).toBeVisible();
    await expect(
      bar.getByRole("link", { name: "Question 4, left blank" }),
    ).toBeVisible();
    await expect(bar.getByText("/ 100")).toHaveCount(0);

    // It sits above the message, and stays right under the top bar at the bottom.
    const barBox = await bar.boundingBox();
    const messageBox = await page
      .getByRole("heading", { name: "Your test is submitted" })
      .boundingBox();
    if (!barBox || !messageBox) throw new Error("no box");
    expect(barBox.y).toBeLessThan(messageBox.y);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const topBar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    const topBarBox = await topBar.boundingBox();
    const pinned = await bar.boundingBox();
    if (!topBarBox || !pinned) throw new Error("bar has no box");
    expect(pinned.y).toBe(topBarBox.y + topBarBox.height);

    // A box lands its answer card's title below the bar.
    await bar
      .getByRole("link", { name: /^Question 3, answered, not graded yet/ })
      .click();
    const title = page.getByText("Question 3: [result-bar] Q3");
    await expect(title).toBeInViewport();
    const afterBar = await bar.boundingBox();
    const titleBox = await title.boundingBox();
    if (!afterBar || !titleBox) throw new Error("bar or title has no box");
    expect(titleBox.y).toBeGreaterThanOrEqual(afterBar.y + afterBar.height);

    await context.close();
  });

  test("on a phone the waiting strip is the legend and the grey boxes, pinned under the top bar, with no score", async ({
    browser,
  }) => {
    const ids = await seedWaiting({
      test: "[result-bar] Waiting phone",
      course: "[result-bar] Waiting phone course",
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    await expect(bar.getByText("Not graded yet")).toBeVisible();
    await expect(bar.getByRole("link", { name: /^Question \d/ })).toHaveCount(
      4,
    );
    await expect(
      bar.getByRole("link", { name: "Back to course" }),
    ).toBeHidden();
    await expect(page.getByText("/ 100")).toHaveCount(0);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const topBar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    const topBarBox = await topBar.boundingBox();
    const pinned = await bar.boundingBox();
    if (!topBarBox || !pinned) throw new Error("bar has no box");
    expect(pinned.y).toBe(topBarBox.y + topBarBox.height);
    await expectNoPageOverflow(page);

    await context.close();
  });

  test("on a phone the waiting strip's legend sits at the bar's top padding, with no empty row above it", async ({
    browser,
  }) => {
    const ids = await seedWaiting({
      test: "[result-bar] Waiting gap",
      course: "[result-bar] Waiting gap course",
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });
    const bar = page.getByRole("navigation", { name: "Question navigator" });

    const gap = await bar.evaluate((el) => {
      const style = getComputedStyle(el);
      const insetTop =
        Number.parseFloat(style.borderTopWidth) +
        Number.parseFloat(style.paddingTop);
      const legend = [...el.querySelectorAll("p")].find((p) =>
        p.textContent?.includes("Not graded yet"),
      );
      if (!legend) throw new Error("legend not found");
      return (
        legend.getBoundingClientRect().top -
        (el.getBoundingClientRect().top + insetTop)
      );
    });
    expect(gap).toBe(0);

    await context.close();
  });

  for (const kind of ["graded", "waiting"] as const) {
    test(`on a ${kind} page too short to scroll the ring starts on question 1`, async ({
      browser,
    }) => {
      const names = {
        test: `[result-bar] Short ${kind}`,
        course: `[result-bar] Short ${kind} course`,
      };
      const ids =
        kind === "graded"
          ? await seedResult(names, 3, "A short question.")
          : await seedWaiting(names, "A short question.");
      const { context, page } = await openAsStudent(browser, ids, {
        width: 1280,
        height: 2400,
      });
      const bar = page.getByRole("navigation", { name: "Question navigator" });

      // The page really cannot scroll; two frames and a beat let the observer deliver its first entries.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight <= window.innerHeight,
        ),
      ).toBe(true);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      await page.waitForTimeout(300);
      await expect(
        bar.getByRole("link", { name: /^Question 1\b/ }),
      ).toHaveAttribute("aria-current", "true");
      await expect(bar.locator('[aria-current="true"]')).toHaveCount(1);

      await context.close();
    });
  }

  test("the score card's result row draws a coloured swatch beside each count", async ({
    browser,
  }) => {
    const ids = await seedResult({
      test: "[result-bar] Swatches",
      course: "[result-bar] Swatches course",
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 1280,
      height: 900,
    });

    // A swatch with no colour class would stay transparent.
    const fills = await page
      .getByRole("region", { name: "Your score" })
      .locator("[aria-hidden]")
      .evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).backgroundColor),
      );
    expect(fills).toHaveLength(3);
    expect(new Set(fills).size).toBe(3);
    for (const fill of fills) expect(fill).not.toBe("rgba(0, 0, 0, 0)");

    await context.close();
  });

  test("the page heading leaves the page flow where the bar shows the test name, and returns on a phone strip", async ({
    browser,
  }) => {
    const graded = await seedResult({
      test: "[result-bar] Heading graded",
      course: "[result-bar] Heading graded course",
    });
    const waiting = await seedWaiting({
      test: "[result-bar] Heading waiting",
      course: "[result-bar] Heading waiting course",
    });

    for (const [ids, name] of [
      [graded, "[result-bar] Heading graded"],
      [waiting, "[result-bar] Heading waiting"],
    ] as const) {
      const { context, page } = await openAsStudent(browser, ids, {
        width: 1280,
        height: 720,
      });
      const heading = page.getByRole("heading", { name, level: 1 });

      // From 768px up the bar names the test, so the heading is only for screen readers.
      const wide = await heading.boundingBox();
      if (!wide) throw new Error("heading has no box");
      expect(wide.width).toBeLessThanOrEqual(1);
      await expect(
        page
          .getByRole("navigation", { name: "Question navigator" })
          .getByText(name, { exact: true }),
      ).toBeVisible();

      // The phone strip has no title row, so the heading shows.
      await page.setViewportSize({ width: 390, height: 844 });
      const narrow = await heading.boundingBox();
      if (!narrow) throw new Error("heading has no box");
      expect(narrow.width).toBeGreaterThan(100);

      await context.close();
    }
  });
});
