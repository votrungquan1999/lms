/**
 * Feature: One "Add question" menu
 *
 * The Questions tab has a single "Add question" menu with the four ways to add
 * questions; the separate cards and links they replace are gone.
 */
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  insertCourse,
  insertQuestion,
  insertTest,
  withDb,
} from "./seed";

const QUESTIONS_FILE = path.join(__dirname, "fixtures", "questions.json");
const PICTURE_FILE = path.join(__dirname, "fixtures", "test-answer.png");

test.describe("Add question menu", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "add-question-menu");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("on an empty test the menu offers four ways to add and the old cards are gone", async () => {
    test.setTimeout(180_000);

    // Given a test with no questions
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Menu Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Menu Quiz",
        schoolId,
      });
      return { courseId, testId };
    });
    const base = `/admin/courses/${ids.courseId}/tests/${ids.testId}`;
    const page = await own.context.newPage();
    await page.goto(base);
    const main = page.getByRole("main");
    const trigger = main.getByRole("button", { name: "Add question" });
    await expect(trigger).toBeVisible();

    // Then the old separate blocks are not on the page
    await expect(main.getByText("Import Questions from JSON")).toHaveCount(0);
    await expect(
      main.getByRole("link", { name: /Import Questions with AI/ }),
    ).toHaveCount(0);
    await expect(main.getByText("Add from Pools")).toHaveCount(0);

    // When the teacher opens the menu
    await trigger.click();
    const menu = page.getByRole("menu");

    // Then it offers the four ways with a sub-line each
    await expect(
      menu.getByRole("menuitem", {
        name: /^Write one\s*Type the question and its answer$/,
      }),
    ).toBeVisible();
    await expect(
      menu.getByRole("menuitem", {
        name: /^Import with AI\s*Turn a worksheet into questions$/,
      }),
    ).toBeVisible();
    await expect(
      menu.getByRole("menuitem", {
        name: /^From question bank\s*Pick questions from your pools$/,
      }),
    ).toBeVisible();
    await expect(
      menu.getByRole("menuitem", {
        name: /^Import a questions file\s*Questions saved from another test$/,
      }),
    ).toBeVisible();

    // And Import with AI and From question bank lead to their own pages
    await expect(
      menu.getByRole("menuitem", { name: /^Import with AI/ }),
    ).toHaveAttribute("href", `${base}/import-ai`);
    await expect(
      menu.getByRole("menuitem", { name: /^From question bank/ }),
    ).toHaveAttribute("href", `${base}/from-bank`);

    // When the teacher picks Write one
    await menu.getByRole("menuitem", { name: /^Write one/ }).click();
    const dialog = page.getByRole("dialog", { name: "New question" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Title", { exact: true }).fill("Draft title");

    // Then Escape still asks before discarding, so focus and pointer events survived the menu closing
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("alertdialog", { name: "Discard your changes?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(dialog).toBeHidden();

    // When the teacher picks Import a questions file and chooses a file of two questions
    await trigger.click();
    await page
      .getByRole("menu")
      .getByRole("menuitem", { name: /^Import a questions file/ })
      .click();
    const jsonDialog = page.getByRole("dialog", {
      name: "Import a questions file",
    });
    await expect(jsonDialog).toBeVisible();
    await jsonDialog
      .getByLabel("Questions file", { exact: true })
      .setInputFiles(QUESTIONS_FILE);
    await jsonDialog.getByRole("button", { name: "Import Questions" }).click();

    // Then the dialog closes and the page says how many came in and shows both cards
    await expect(jsonDialog).toBeHidden({ timeout: 15_000 });
    await expect(
      main.getByText("Successfully imported 2 questions"),
    ).toBeVisible();
    await expect(main.getByText("Question 1: Imported first")).toBeVisible();
    await expect(main.getByText("Question 2: Imported second")).toBeVisible();

    // And a picture is refused inside the dialog, which stays open
    await trigger.click();
    await page
      .getByRole("menu")
      .getByRole("menuitem", { name: /^Import a questions file/ })
      .click();
    const secondDialog = page.getByRole("dialog", {
      name: "Import a questions file",
    });
    await secondDialog
      .getByLabel("Questions file", { exact: true })
      .setInputFiles(PICTURE_FILE);
    await secondDialog
      .getByRole("button", { name: "Import Questions" })
      .click();
    await expect(secondDialog.getByRole("alert")).toHaveText(
      "This is not a questions file, or it is damaged. Choose another file.",
    );
    await expect(secondDialog).toBeVisible();
  });

  test("on a test that already has a question the JSON import adds to the list and reports the count", async () => {
    test.setTimeout(180_000);

    // Given a test with one question
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Menu Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Menu Quiz",
        schoolId,
      });
      await insertQuestion(db, testId, { title: "Existing", order: 1 });
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    const main = page.getByRole("main");

    // When the teacher imports a JSON file of two questions from the menu
    await main.getByRole("button", { name: "Add question" }).click();
    await page
      .getByRole("menu")
      .getByRole("menuitem", { name: /^Import a questions file/ })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Import a questions file",
    });
    await dialog
      .getByLabel("Questions file", { exact: true })
      .setInputFiles(QUESTIONS_FILE);
    await dialog.getByRole("button", { name: "Import Questions" }).click();

    // Then the dialog closes, the result line shows and the list holds three questions
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(
      main.getByText("Successfully imported 2 questions"),
    ).toBeVisible();
    await expect(main.getByText("Question 3: Imported second")).toBeVisible();
    await expect(
      main.getByRole("heading", { name: "Questions (3)" }),
    ).toBeVisible();
  });
});
