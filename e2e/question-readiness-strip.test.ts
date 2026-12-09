/**
 * Feature: Question readiness strip
 *
 * On the Questions tab a wrapping row of numbers marks questions with no
 * answer key (red) or no explanation (amber), a status line says what needs
 * fixing, a number jumps to its question, and the row stays pinned with the
 * test title and "Back to top" while the list scrolls.
 */
import { expect, test } from "@playwright/test";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  expectNoPageOverflow,
  insertCourse,
  insertQuestion,
  insertTest,
  withDb,
} from "./seed";

test.describe("Question readiness strip", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "question-readiness-strip");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("the number row marks what needs fixing, jumps to a question, and stays pinned with the title and Back to top while the list scrolls", async () => {
    test.setTimeout(180_000);

    // Given a 14-question test: 3 without an answer key, 1 without an explanation, 10 ready
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Readiness Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Readiness Quiz",
        schoolId,
      });
      const keyed = [
        { id: "a", text: "Yes", isCorrect: true },
        { id: "b", text: "No", isCorrect: false },
      ];
      const unkeyed = keyed.map((o) => ({ ...o, isCorrect: false }));
      await insertQuestion(db, testId, {
        title: "One option only",
        type: "single_select",
        order: 1,
        options: [keyed[0]],
        explanation: "Because.",
      });
      await insertQuestion(db, testId, {
        title: "No option marked",
        type: "single_select",
        order: 2,
        options: unkeyed,
        explanation: "Because.",
      });
      await insertQuestion(db, testId, {
        title: "No model answer",
        type: "free_text",
        order: 3,
        explanation: "Because.",
      });
      await insertQuestion(db, testId, {
        title: "No explanation",
        type: "single_select",
        order: 4,
        options: keyed,
      });
      await insertQuestion(db, testId, {
        title: "Photo",
        type: "image_answer",
        order: 5,
      });
      for (let order = 6; order <= 14; order++) {
        await insertQuestion(db, testId, {
          title: `Ready ${order}`,
          type: "single_select",
          order,
          options: keyed,
          explanation: "Because.",
        });
      }
      return { courseId, testId };
    });

    // When the teacher opens the Questions tab on a short window
    const page = await own.context.newPage();
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    const outline = page.getByRole("region", { name: "Question outline" });
    const boxes = outline.getByRole("navigation", { name: "Jump to question" });

    // Then the legend counts each state once
    await expect(outline).toContainText("No answer key or model answer 3");
    await expect(outline).toContainText("No explanation 1");
    await expect(outline).toContainText("Ready 10");

    // And each number says what it lacks, photo questions never flagged
    for (const name of [
      "Question 1, single choice, needs answer options",
      "Question 2, single choice, no answer key",
      "Question 3, written, no answer key",
      "Question 4, single choice, no explanation",
      "Question 5, photo",
    ]) {
      await expect(
        boxes.getByRole("link", { name: new RegExp(`^${name}`) }),
      ).toBeVisible();
    }

    // And the status line names the three problems, each linking to its first question
    const status = page.getByRole("status");
    await expect(
      status.getByRole("link", { name: "1 question needs answer options" }),
    ).toHaveAttribute("href", "#question-1");
    await expect(
      status.getByRole("link", { name: "1 question needs an answer key" }),
    ).toHaveAttribute("href", "#question-2");
    await expect(
      status.getByRole("link", {
        name: "1 written question has no answer key",
      }),
    ).toHaveAttribute("href", "#question-3");

    // And the row is not pinned yet, so it shows no title or Back to top
    await expect(
      outline.getByRole("link", { name: "Back to top" }),
    ).toHaveCount(0);
    await expectNoPageOverflow(page);

    // When they click number 12
    await boxes.getByRole("link", { name: /^Question 12,/ }).click();

    // Then that question's card scrolls into view and its box is the current one
    await expect(page.locator("#question-12")).toBeInViewport();
    await expect(
      boxes.getByRole("link", { name: /^Question 12, .*, in view$/ }),
    ).toHaveAttribute("aria-current", "location");

    // When they scroll back up a little, the header still out of view
    const scrollYAfterJump = await page.evaluate(() => window.scrollY);
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, -400);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeLessThan(scrollYAfterJump);

    // Then the row stays pinned at the top with the test title and Back to top
    await expect(outline).toBeInViewport({ ratio: 1 });
    expect((await outline.boundingBox())?.y).toBeCloseTo(0, 0);
    await expect(outline.getByText("Readiness Quiz")).toBeVisible();
    const backToTop = outline.getByRole("link", { name: "Back to top" });
    await expect(backToTop).toBeVisible();

    // When they click Back to top
    await backToTop.click();

    // Then the page header is back in view and the row no longer shows the title
    await expect(
      page.getByRole("heading", { level: 1, name: "Readiness Quiz" }),
    ).toBeInViewport();
    await expect(
      outline.getByRole("link", { name: "Back to top" }),
    ).toHaveCount(0);
    await page.close();
  });
});
