/**
 * Feature: From question bank
 *
 * "From question bank" is its own page: the teacher ticks pools, says how
 * many questions to take from each, sees what will be added, and adds them.
 */
import { expect, test } from "@playwright/test";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  insertCourse,
  insertPool,
  insertPoolQuestion,
  insertQuestion,
  insertTest,
  withDb,
} from "./seed";

test.describe("From question bank", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "from-bank");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("a teacher ticks a pool, takes its questions and lands them after the test's last question", async () => {
    test.setTimeout(180_000);

    // Given a full pool and an empty pool, and a test whose last live question is number 2
    // (pools outlive clearSchoolData, so names carry a per-run tag)
    const schoolId = own.schoolId;
    const tag = crypto.randomUUID().slice(0, 8);
    const fullName = `Loops ${tag}`;
    const emptyName = `Warm-ups ${tag}`;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Bank Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Bank Quiz",
        schoolId,
      });
      await insertQuestion(db, testId, {
        title: "Removed one",
        order: 1,
        deletedAt: new Date(),
        deletedBy: "seed",
      });
      await insertQuestion(db, testId, { title: "Kept one", order: 2 });
      const fullPoolId = await insertPool(db, {
        name: fullName,
        description: "for and while",
        schoolId,
      });
      await insertPoolQuestion(db, fullPoolId, {
        title: `Bank A ${tag}`,
        order: 1,
        schoolId,
      });
      await insertPoolQuestion(db, fullPoolId, {
        title: `Bank B ${tag}`,
        order: 2,
        schoolId,
      });
      await insertPool(db, { name: emptyName, schoolId });
      return { courseId, testId };
    });
    const testUrl = `/admin/courses/${ids.courseId}/tests/${ids.testId}`;

    // When the teacher opens the From question bank page
    const page = await own.context.newPage();
    await page.goto(`${testUrl}/from-bank`);

    // Then it has its own heading, a breadcrumb that ends there and a link to the bank
    await expect(
      page.getByRole("heading", { level: 1, name: "Add from question bank" }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "breadcrumb" }),
    ).toContainText("From question bank");
    await expect(
      page.getByRole("link", { name: "Open question bank" }),
    ).toHaveAttribute("href", "/admin/pools");

    // And an empty pool cannot be ticked, with the reason given
    await expect(
      page.getByRole("checkbox", { name: `Use pool ${emptyName}` }),
    ).toBeDisabled();
    await expect(
      page.getByText("A pool with no questions can't be ticked."),
    ).toBeVisible();

    // And nothing can be added before a pool is ticked
    const add = page.getByRole("button", { name: /^Add \d+ questions?$/ });
    await expect(add).toBeDisabled();

    // When they tick the full pool and take both of its questions
    await page.getByRole("checkbox", { name: `Use pool ${fullName}` }).check();
    await page.getByLabel(`How many from ${fullName}`).fill("2");

    // Then the summary says what will be added and where it lands
    const summary = page.getByRole("complementary", {
      name: "What will be added",
    });
    await expect(summary).toContainText("2 questions");
    await expect(summary).toContainText("2 of 2");
    await expect(summary).toContainText("after Question 2");
    await expect(summary).toContainText("Bank Quiz");

    // When they add them
    await page.getByRole("button", { name: "Add 2 questions" }).click();

    // Then the result line says so and offers the test
    await expect(page.getByRole("status")).toContainText(
      "Added 2 questions from the question bank.",
    );
    await page.getByRole("link", { name: "See the test" }).click();

    // And the Questions tab lists both after the existing question, numbered 3 and 4
    await expect(page).toHaveURL(new RegExp(`${testUrl}$`));
    await expect(page.locator("#question-3")).toContainText(
      /Bank [AB] [0-9a-f]{8}/,
    );
    await expect(page.locator("#question-4")).toContainText(
      /Bank [AB] [0-9a-f]{8}/,
    );
    await expect(page.locator("#question-5")).toHaveCount(0);
  });
});
