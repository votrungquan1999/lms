import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, type Locator, test } from "@playwright/test";
import type { StudentDocument } from "../src/lib/student-service";
import {
  enroll,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

const STUDENT_USERNAME = "graded-phone-student";
const STUDENT_PASSWORD = "graded-phone-student-password";
const STUDENT_NAME = "[graded-phone] Student";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "graded-phone-student.json");

const LONG_LINE = `total = ${Array.from({ length: 40 }, (_, i) => `value_${i}`).join(" + ")}`;
const MODEL_ANSWER = "total = sum(values)";

interface SeedOptions {
  mode: "plain" | "diff";
  /** When false the correct answer and explanation stay hidden. */
  correctAnswersShown: boolean;
  /** Teacher feedback text; defaults to a short sentence. */
  feedback?: string;
}

/**
 * Seeds a graded, released written question with a long-line answer, the
 * teacher's feedback and an explanation.
 * @param options - The reveal style and whether correct answers are shown.
 * @returns The course and test ids to open.
 */
async function seedGradedTest({
  mode,
  correctAnswersShown,
  feedback = "Right idea, but use the built-in.",
}: SeedOptions) {
  return withDb(async (db) => {
    const student = await db
      .collection<StudentDocument>("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!student) throw new Error("Student not found after UI creation");

    const courseId = await insertCourse(db, { title: "[graded-phone] Course" });
    await enroll(db, { courseId, studentId: student.id });
    const testId = await insertTest(db, courseId, {
      title: "[graded-phone] Test",
      answerRevealMode: mode,
      showCorrectAnswerAfterSubmit: correctAnswersShown,
      gradesReleasedAt: new Date(),
      correctAnswersReleasedAt: correctAnswersShown ? new Date() : null,
    });
    const questionId = await insertQuestion(db, testId, {
      title: "[graded-phone] Q1",
      content: "Add the values.",
      referenceAnswer: MODEL_ANSWER,
      explanation: "sum() adds every item of the list.",
    });
    await insertAnswer(db, {
      testId,
      questionId,
      studentId: student.id,
      answer: { type: "free_text", text: LONG_LINE },
    });
    await insertSubmission(db, { testId, studentId: student.id });
    await insertGrade(db, {
      testId,
      questionId,
      studentId: student.id,
      score: 60,
      feedback,
    });
    return { courseId, testId };
  });
}

/**
 * Opens a test page as the graded-phone student at the given screen size.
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
  await expect(page.getByText("[graded-phone] Q1")).toBeVisible();
  return { context, page };
}

/**
 * The on-screen box of an element that must be laid out.
 * @param locator - The element.
 * @returns Its bounding box.
 */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("element has no box");
  return box;
}

test.describe("Graded card on a phone", () => {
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

  test("on a phone the answer, the teacher's feedback, the explanation and the correct answer stack in that order, with no sideways scroll", async ({
    browser,
  }) => {
    const ids = await seedGradedTest({
      mode: "plain",
      correctAnswersShown: true,
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });

    const answer = page.getByText("Your answer", { exact: true });
    const feedback = page.getByText("Teacher feedback", { exact: true });
    const explanation = page.getByText("Explanation", { exact: true });
    const correct = page.getByText("Correct answer", { exact: true });
    const ys = [
      (await boxOf(answer)).y,
      (await boxOf(feedback)).y,
      (await boxOf(explanation)).y,
      (await boxOf(correct)).y,
    ];
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(4);

    // The long answer line scrolls inside its own block, not the page.
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    // The feedback sits in a tinted note box on a phone.
    const noteBackground = await feedback
      .locator("xpath=..")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(noteBackground).not.toBe("rgba(0, 0, 0, 0)");

    await context.close();
  });

  test("on a phone a long unbroken link in the feedback wraps inside the card", async ({
    browser,
  }) => {
    const longLink = `https://example.com/${"a".repeat(200)}`;
    const ids = await seedGradedTest({
      mode: "plain",
      correctAnswersShown: true,
      feedback: `See ${longLink}`,
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });

    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    const feedbackText = page.getByText(longLink, { exact: false }).first();
    const textBox = await boxOf(feedbackText);
    const cardBox = await boxOf(
      feedbackText.locator(
        "xpath=ancestor::*[contains(@class,'overflow-hidden')][1]",
      ),
    );
    expect(textBox.x + textBox.width).toBeLessThanOrEqual(
      cardBox.x + cardBox.width + 1,
    );

    await context.close();
  });

  test("on a computer the answer and the correct answer share a row, with the feedback and explanation below", async ({
    browser,
  }) => {
    const ids = await seedGradedTest({
      mode: "plain",
      correctAnswersShown: true,
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 1280,
      height: 800,
    });

    const answer = await boxOf(page.getByText("Your answer", { exact: true }));
    const correct = await boxOf(
      page.getByText("Correct answer", { exact: true }),
    );
    const feedbackLabel = page.getByText("Teacher feedback", { exact: true });
    const feedback = await boxOf(feedbackLabel);
    const explanation = await boxOf(
      page.getByText("Explanation", { exact: true }),
    );
    expect(correct.y).toBe(answer.y);
    expect(correct.x).toBeGreaterThan(answer.x);
    expect(feedback.y).toBeGreaterThan(answer.y);
    expect(explanation.y).toBeGreaterThan(feedback.y);

    // On a computer the feedback is a plain row, not the phone's tinted box.
    const rowBackground = await feedbackLabel
      .locator("xpath=..")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(rowBackground).toBe("rgba(0, 0, 0, 0)");

    await context.close();
  });

  test("on a computer a card with no comparison keeps its answer as wide as the feedback row", async ({
    browser,
  }) => {
    const ids = await seedGradedTest({
      mode: "plain",
      correctAnswersShown: false,
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 1280,
      height: 800,
    });

    const answerBlock = page
      .getByText("Your answer", { exact: true })
      .locator("xpath=..");
    const feedbackBlock = page
      .getByText("Teacher feedback", { exact: true })
      .locator("xpath=..");
    const answerWidth = (await boxOf(answerBlock)).width;
    const feedbackWidth = (await boxOf(feedbackBlock)).width;
    expect(Math.abs(answerWidth - feedbackWidth)).toBeLessThanOrEqual(1);

    await context.close();
  });

  test("on a phone the diff style shows one column and the page does not scroll sideways", async ({
    browser,
  }) => {
    const ids = await seedGradedTest({
      mode: "diff",
      correctAnswersShown: true,
    });
    const { context, page } = await openAsStudent(browser, ids, {
      width: 390,
      height: 844,
    });

    // One column: the diff's right-hand title is not drawn.
    await expect(page.getByText("Your answer", { exact: true })).toBeVisible();
    await expect(page.getByText("Correct answer", { exact: true })).toHaveCount(
      0,
    );
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);

    await context.close();
  });
});
