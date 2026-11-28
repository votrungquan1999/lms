/**
 * Feature: Test page tabs
 *
 * A test page has the tabs Questions | Submissions | Settings as separate URLs
 * under one header that names the test, counts its questions by type, says how
 * many students submitted and offers "Grade · n waiting".
 */
import { expect, test } from "@playwright/test";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  enroll,
  insertAnswer,
  insertCourse,
  insertQuestion,
  insertStudent,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

test.describe("Test page tabs", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "test-page-tabs");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("a test opens on Questions with Submissions and Settings as their own pages under one header with counts and a Grade button", async () => {
    test.setTimeout(180_000);

    // Given a test with four questions (one per type), 5 enrolled students and 2 waiting hand-ins
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Tabbed Test Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Quarterly Quiz",
        schoolId,
      });
      const options = [
        { id: "a", text: "Yes", isCorrect: true },
        { id: "b", text: "No", isCorrect: false },
      ];
      await insertQuestion(db, testId, {
        title: "Pick one",
        type: "single_select",
        order: 1,
        options,
      });
      await insertQuestion(db, testId, {
        title: "Pick several",
        type: "multi_select",
        order: 2,
        options,
      });
      const writtenId = await insertQuestion(db, testId, {
        title: "Explain",
        type: "free_text",
        order: 3,
      });
      await insertQuestion(db, testId, {
        title: "Show your work",
        type: "image_answer",
        order: 4,
      });
      for (let i = 1; i <= 5; i++) {
        const studentId = await insertStudent(db, {
          name: `Student ${i}`,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId });
        if (i <= 2) {
          await insertAnswer(db, {
            testId,
            questionId: writtenId,
            studentId,
            answer: { type: "free_text", text: "my answer" },
          });
          await insertSubmission(db, { testId, studentId });
        }
      }
      return { courseId, testId };
    });
    const base = `/admin/courses/${ids.courseId}/tests/${ids.testId}`;

    // When the teacher opens the test
    const page = await own.context.newPage();
    await page.goto(base);
    const main = page.getByRole("main");
    const tabs = page.getByRole("navigation", { name: "Test sections" });
    const crumb = page.getByRole("navigation", { name: "breadcrumb" });

    // Then the header names the test and counts its questions and hand-ins
    await expect(
      main.getByRole("heading", { level: 1, name: "Quarterly Quiz" }),
    ).toBeVisible();
    await expect(
      main.getByText(
        "4 questions · 1 single choice · 1 multiple choice · 1 written · 1 photo · 2 of 5 submitted",
      ),
    ).toBeVisible();

    // And the Grade button says how many are waiting and opens grading
    await expect(
      main.getByRole("link", { name: "Grade · 2 waiting" }),
    ).toHaveAttribute("href", `${base}/grading`);

    // And Questions is the current tab, and the header has no Delete button
    await expect(tabs.getByRole("link", { name: "Questions" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      tabs.getByRole("link", { name: "Submissions" }),
    ).not.toHaveAttribute("aria-current", "page");
    await expect(
      main.getByRole("button", { name: /delete test/i }),
    ).toHaveCount(0);
    await expect(main.getByText("Time limit")).toHaveCount(0);

    // When they open Submissions
    await tabs.getByRole("link", { name: "Submissions" }).click();

    // Then it is its own page under the same header
    await expect(page).toHaveURL(`${base}/submissions`);
    await expect(
      tabs.getByRole("link", { name: "Submissions" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      main.getByRole("heading", { level: 1, name: "Quarterly Quiz" }),
    ).toBeVisible();

    // When they open Settings
    await tabs.getByRole("link", { name: "Settings" }).click();

    // Then the settings panel lives there, under the same header
    await expect(page).toHaveURL(`${base}/settings`);
    await expect(tabs.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(main.getByText("Time limit").first()).toBeVisible();
    await expect(
      main.getByRole("heading", { level: 1, name: "Quarterly Quiz" }),
    ).toBeVisible();

    // And each tab opened directly shows the course and test in the crumb
    for (const path of ["", "/submissions", "/settings"]) {
      await page.goto(`${base}${path}`);
      await expect(crumb).toContainText("Courses");
      await expect(crumb).toContainText("Tabbed Test Course");
      await expect(crumb.locator('[aria-current="page"]')).toHaveText(
        "Quarterly Quiz",
      );
    }
    await page.close();
  });

  test("a test with no questions says so in the header and offers the four ways to add as cards", async () => {
    test.setTimeout(180_000);

    // Given a test with no questions
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Empty Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Empty Quiz",
        schoolId,
      });
      return { courseId, testId };
    });
    const base = `/admin/courses/${ids.courseId}/tests/${ids.testId}`;

    // When the teacher opens it
    const page = await own.context.newPage();
    await page.goto(base);
    const main = page.getByRole("main");

    // Then the header carries a "No questions yet" tag
    await expect(
      main.locator("header").getByText("No questions yet"),
    ).toBeVisible();

    // And the empty card explains and offers the four ways to add
    await expect(
      main.getByRole("heading", { name: "No questions yet" }),
    ).toBeVisible();
    await expect(
      main.getByText(
        "Add questions in any of these ways. You can mix them in one test.",
      ),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: /^Import with AI/ }),
    ).toHaveAttribute("href", `${base}/import-ai`);
    await expect(
      main.getByRole("link", { name: /^From question bank/ }),
    ).toHaveAttribute("href", `${base}/from-bank`);
    await expect(
      main.getByRole("button", { name: /^Write a question/ }),
    ).toBeVisible();
    await expect(
      main.getByRole("button", { name: /^Import from a JSON file/ }),
    ).toBeVisible();

    // And there is no number row, status line or view toggle
    await expect(
      main.getByRole("region", { name: "Question outline" }),
    ).toHaveCount(0);
    await expect(main.getByRole("status")).toHaveCount(0);
    await expect(
      main.getByRole("button", { name: "Student view" }),
    ).toHaveCount(0);

    // When the teacher picks Write a question
    await main.getByRole("button", { name: /^Write a question/ }).click();

    // Then the New question dialog opens
    const dialog = page.getByRole("dialog", { name: "New question" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // When the teacher picks Import from a JSON file
    await main
      .getByRole("button", { name: /^Import from a JSON file/ })
      .click();

    // Then the JSON dialog opens
    await expect(
      page.getByRole("dialog", { name: "Import a JSON file" }),
    ).toBeVisible();
    await page.close();
  });

  test("deleting the last question brings the empty card back", async () => {
    test.setTimeout(180_000);

    // Given a test with one question
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Last Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Last Quiz",
        schoolId,
      });
      await insertQuestion(db, testId, { title: "Only one", order: 1 });
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "No questions yet" }),
    ).toHaveCount(0);

    // When the teacher deletes it and confirms
    await main.getByRole("button", { name: "Delete question" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete", exact: true })
      .click();

    // Then the empty card and the header tag appear
    await expect(
      main.getByRole("heading", { name: "No questions yet" }),
    ).toBeVisible();
    await expect(
      main.locator("header").getByText("No questions yet"),
    ).toBeVisible();
    await page.close();
  });

  test("a test of another school is not found on any tab", async () => {
    test.setTimeout(120_000);

    // Given a test that belongs to the shared e2e school, not this one
    const ids = await withDb(async (db) => {
      const courseId = await insertCourse(db, { title: "Foreign Course" });
      const testId = await insertTest(db, courseId, {
        title: "Foreign Quiz",
      });
      return { courseId, testId };
    });

    // When the teacher opens each tab of it
    const page = await own.context.newPage();
    for (const path of ["", "/submissions", "/settings"]) {
      await page.goto(
        `/admin/courses/${ids.courseId}/tests/${ids.testId}${path}`,
      );

      // Then the tab is not found and the foreign title shows nowhere
      await expect(
        page.getByText("This page could not be found."),
      ).toBeVisible();
      await expect(page.getByText("Foreign Quiz")).toHaveCount(0);
    }
    await page.close();
  });
});
