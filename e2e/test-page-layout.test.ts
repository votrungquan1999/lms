import { expect, test } from "@playwright/test";
import {
  expectNoPageOverflow,
  expectWrapped,
  insertCourse,
  insertPool,
  insertPoolQuestion,
  insertTest,
  withDb,
} from "./seed";

test.describe("Test page layout", () => {
  test("an unbroken test title never pushes the Delete Test button off the test page", async ({
    page,
  }) => {
    // No hyphens: browsers treat "-" as a soft break point even without a
    // wrap utility, so a hyphenated string would not reproduce the overflow.
    const unbrokenTitle =
      "[layout] averylongunbrokentesttitlethatshouldwrapinsteadofoverflowing1234567890";
    const { courseId, testId } = await withDb(async (db) => {
      const courseId = await insertCourse(db);
      const testId = await insertTest(db, courseId, { title: unbrokenTitle });
      return { courseId, testId };
    });

    await page.goto(`/admin/courses/${courseId}/tests/${testId}`);
    await expect(
      page.getByRole("heading", { name: unbrokenTitle }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete Test" }),
    ).toBeInViewport({ ratio: 1 });
  });

  test("the pool grid and summary fill the full available width of the From question bank page", async ({
    page,
  }) => {
    const { courseId, testId } = await withDb(async (db) => {
      const courseId = await insertCourse(db);
      const testId = await insertTest(db, courseId);
      // With no pool the page shows a "No question pools exist yet" note and no form.
      await insertPool(db);
      return { courseId, testId };
    });

    await page.goto(`/admin/courses/${courseId}/tests/${testId}/from-bank`);
    await expect(
      page.getByRole("heading", { name: "Add from question bank" }),
    ).toBeVisible();
    const { formWidth, availableWidth } = await page.evaluate(() => {
      const form = document.querySelector("main form") as HTMLElement;
      // The page's root content div — unconstrained by the section's own cap.
      const outer = document.querySelector("main > div") as HTMLElement;
      const outerStyle = getComputedStyle(outer);
      const paddingX =
        Number.parseFloat(outerStyle.paddingLeft) +
        Number.parseFloat(outerStyle.paddingRight);
      return {
        formWidth: form.getBoundingClientRect().width,
        availableWidth: outer.getBoundingClientRect().width - paddingX,
      };
    });

    expect(Math.abs(formWidth - availableWidth)).toBeLessThanOrEqual(1);
  });

  test("an unbroken pool name never crushes its row on the From question bank page", async ({
    page,
  }) => {
    // ~2x the widest container, so a later widening can't silently hollow
    // this; the pool list is global, so a random tag keeps re-runs distinct.
    const tag = crypto.randomUUID().slice(0, 8);
    const unbrokenName = `[layout] averylongunbrokenpoolname${tag}${"thatshouldwrapinsteadofcrushingtherow".repeat(5)}`;
    const { courseId, testId } = await withDb(async (db) => {
      const courseId = await insertCourse(db);
      const testId = await insertTest(db, courseId);
      await insertPool(db, { name: unbrokenName });
      return { courseId, testId };
    });

    await page.goto(`/admin/courses/${courseId}/tests/${testId}/from-bank`);
    const row = page.getByTestId("compose-pool-row").filter({
      hasText: unbrokenName,
    });

    // The unbroken name wraps inside the row instead of crushing it...
    await expectWrapped(row.getByText(unbrokenName));
    await expectNoPageOverflow(page);

    // ...while the availability text stays on one line.
    const { availableHeight, availableLineHeight } = await row
      .getByText("No questions", { exact: true })
      .evaluate((el) => ({
        availableHeight: el.getBoundingClientRect().height,
        availableLineHeight: Number.parseFloat(getComputedStyle(el).lineHeight),
      }));
    expect(availableHeight).toBeLessThanOrEqual(availableLineHeight * 1.2);
  });

  test("only a pool with no questions is muted on the From question bank page", async ({
    page,
  }) => {
    // The pool list is global, so a random tag keeps re-runs distinct.
    const tag = crypto.randomUUID().slice(0, 8);
    const filledName = `[layout] ${tag} Filled pool`;
    const emptyName = `[layout] ${tag} Empty pool`;
    const { courseId, testId } = await withDb(async (db) => {
      const courseId = await insertCourse(db);
      const testId = await insertTest(db, courseId);
      const filledPoolId = await insertPool(db, { name: filledName });
      await insertPoolQuestion(db, filledPoolId);
      await insertPool(db, { name: emptyName });
      return { courseId, testId };
    });

    await page.goto(`/admin/courses/${courseId}/tests/${testId}/from-bank`);
    const opacityOf = (name: string) =>
      page
        .getByTestId("compose-pool-row")
        .filter({ hasText: name })
        .evaluate((el) => getComputedStyle(el).opacity);

    // An unticked pool that has questions reads at full strength...
    expect(await opacityOf(filledName)).toBe("1");
    // ...and only the empty one is muted.
    expect(await opacityOf(emptyName)).toBe("0.55");
  });
});
