/**
 * Feature: when a timed test's clock runs out after the student's login has
 * ended, the sign-in message appears without covering the question bar,
 * whether or not the page is scrolled.
 */
import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";
import {
  enroll,
  insertCourse,
  insertQuestion,
  insertStudent,
  insertTest,
  insertTestStart,
  withDb,
} from "./seed";

const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? "3001"}`;
const TIME_LIMIT_MINUTES = 30;
const SECONDS_LEFT_AT_OPEN = 38;

const cases = [
  { width: 1280, height: 800, scrolled: true },
  { width: 390, height: 844, scrolled: true },
  { width: 1280, height: 800, scrolled: false },
  { width: 390, height: 844, scrolled: false },
];

for (const { scrolled, ...viewport } of cases) {
  test(`at ${viewport.width}px the hand-in sign-in message does not cover the question bar when the page is ${scrolled ? "scrolled" : "not scrolled"}`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    // Given a student on a timed test with a few seconds left and a long page
    const username = `hand-in-signed-out-${viewport.width}-${scrolled}-${Date.now()}`;
    const context = await browser.newContext({
      storageState: undefined,
      viewport,
    });
    const signUp = await context.request.post(
      `${BASE_URL}/api/auth/sign-up/email`,
      {
        data: {
          email: `${username}@lms.internal`,
          password: "e2e-hand-in-signed-out-password",
          name: "Hand In Signed Out",
        },
      },
    );
    expect(signUp.ok()).toBeTruthy();
    const { user } = await signUp.json();
    const { courseId, testId } = await withDb(async (db) => {
      const studentId = await insertStudent(db, {
        authUserId: user.id,
        username,
        name: "Hand In Signed Out",
      });
      const courseId = await insertCourse(db, {
        title: "[hand-in signed out] Course",
      });
      await enroll(db, { courseId, studentId });
      const testId = await insertTest(db, courseId, {
        title: "[hand-in signed out] Test",
        timeLimitMinutes: TIME_LIMIT_MINUTES,
      });
      for (let order = 1; order <= 12; order++) {
        await insertQuestion(db, testId, {
          order,
          title: `[hand-in signed out] Q${order}`,
          content: "Answer it.",
        });
      }
      await insertTestStart(db, {
        testId,
        studentId,
        startedAt: new Date(
          Date.now() -
            TIME_LIMIT_MINUTES * 60_000 +
            SECONDS_LEFT_AT_OPEN * 1000,
        ),
      });
      return { courseId, testId };
    });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/student/courses/${courseId}/tests/${testId}`);
    const bar = page.getByRole("navigation", { name: "Question navigator" });
    await hydrated(bar);

    // When their login ends and the clock runs out (page scrolled or not)
    if (scrolled) {
      await page.mouse.wheel(0, 1200);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(600);
    }
    await context.clearCookies();
    const message = page.getByText("You were signed out. Sign in again", {
      exact: false,
    });
    await expect(message).toBeVisible({ timeout: 60_000 });

    // Then the message and the question bar do not overlap
    const messageBox = await page
      .getByRole("alert")
      .filter({ has: message })
      .boundingBox();
    const barBox = await bar.boundingBox();
    if (!messageBox || !barBox) throw new Error("Boxes not found");
    const overlapHeight =
      Math.min(messageBox.y + messageBox.height, barBox.y + barBox.height) -
      Math.max(messageBox.y, barBox.y);
    expect(overlapHeight).toBeLessThanOrEqual(0);

    await context.close();
  });
}
