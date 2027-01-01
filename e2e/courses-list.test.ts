/**
 * Feature: Courses list
 *
 * Each course is a row with its students, tests, a grading pill and one
 * action; the course with the most work waiting comes first.
 */
import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  enroll,
  expectNoPageOverflow,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertStudent,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

test.describe("Courses list", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "courses-list");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("shows each course as a row with its counts, most waiting first, then newest", async () => {
    test.setTimeout(120_000);

    // Given course A (2 students, 3 tests, one hand-in waiting on A1), course B
    // (one test graded but not released) and course C (empty), created in that order
    const schoolId = own.schoolId;
    const ago = (ms: number) => new Date(Date.now() - ms);
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const a = await insertCourse(db, {
        title: "Course A",
        description: "Alpha description",
        schoolId,
        createdAt: ago(3000),
      });
      const b = await insertCourse(db, {
        title: "Course B",
        schoolId,
        createdAt: ago(2000),
      });
      const c = await insertCourse(db, {
        title: "Course C",
        schoolId,
        createdAt: ago(1000),
      });

      /** A student of the school, enrolled in `courseId`. */
      const student = async (courseId: string) => {
        const studentId = await insertStudent(db, { schoolIds: [schoolId] });
        await enroll(db, { courseId, studentId });
        return studentId;
      };
      /** A hand-in with one written answer, graded or not. */
      const handIn = async (
        testId: string,
        studentId: string,
        graded: boolean,
      ) => {
        const questionId = await insertQuestion(db, testId, {
          type: "free_text",
        });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
        await insertSubmission(db, { testId, studentId });
        if (graded) await insertGrade(db, { testId, questionId, studentId });
      };

      const a1 = await insertTest(db, a, { title: "A1", schoolId });
      await insertTest(db, a, { title: "A2", schoolId });
      await insertTest(db, a, { title: "A3", schoolId });
      await handIn(a1, await student(a), false);
      await student(a);

      const b1 = await insertTest(db, b, {
        title: "B1",
        schoolId,
        showGradeAfterSubmit: false,
      });
      await handIn(b1, await student(b), true);
      return { a, b, c };
    });

    // When the teacher opens Courses
    const page = await own.context.newPage();
    await page.goto("/admin/courses");

    // Then the summary counts courses and waiting submissions
    await expect(
      page.getByText("3 courses · 1 submission waiting for a grade"),
    ).toBeVisible();

    // And the rows run A (waiting), C (newest), B
    const rows = page.getByTestId("course-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Course A");
    await expect(rows.nth(1)).toContainText("Course C");
    await expect(rows.nth(2)).toContainText("Course B");

    // And row A names its waiting test, counts students and tests, and offers Grade
    const rowA = rows.nth(0);
    await expect(rowA).toContainText("A1 has 1 submission waiting");
    await expect(rowA.getByTestId("course-students")).toHaveText("2");
    await expect(rowA.getByTestId("course-tests")).toHaveText("3");
    await expect(rowA).toContainText("1 waiting");
    await expect(rowA.getByRole("link", { name: "Grade" })).toHaveAttribute(
      "href",
      `/admin/courses/${ids.a}`,
    );

    // And row B names its test to release, and row C says it has no tests
    const rowB = rows.nth(2);
    await expect(rowB).toContainText("B1 graded, not released");
    await expect(rowB).toContainText("Nothing waiting");
    await expect(rowB.getByRole("link", { name: "Open" })).toBeVisible();
    const rowC = rows.nth(1);
    await expect(rowC).toContainText("No tests yet");
    await expect(rowC.getByRole("link", { name: "Open" })).toBeVisible();

    // And the list shows no course description
    await expect(page.getByText("Alpha description")).toHaveCount(0);

    // And on a phone each row still shows its grading pill without overflowing
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(
      rowA.getByText("1 waiting", { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(
      rowB
        .getByText("Nothing waiting", { exact: true })
        .filter({ visible: true }),
    ).toHaveCount(1);
    await expectNoPageOverflow(page);
    await page.close();
  });
  test("a school with no courses shows the first-run page, and New course creates the first one", async () => {
    test.setTimeout(120_000);

    // Given a school with no courses
    await withDb((db) => clearSchoolData(db, own.schoolId));

    // When the teacher opens Courses
    const page = await own.context.newPage();
    await page.goto("/admin/courses");

    // Then the first-run page explains what a course is and offers New course twice
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "No courses yet" }),
    ).toBeVisible();
    await expect(main.getByText("A course holds one class")).toBeVisible();
    const newCourse = main.getByRole("button", { name: "New course" });
    await expect(newCourse).toHaveCount(2);

    // And lists what a course offers, linking to Question bank and Students
    await expect(
      main.getByRole("heading", { name: "Inside a course you can" }),
    ).toBeVisible();
    for (const card of ["Add tests", "Bring in students", "Share materials"]) {
      await expect(main.getByText(card, { exact: true })).toBeVisible();
    }
    await expect(
      main.getByRole("link", { name: "question bank" }),
    ).toHaveAttribute("href", "/admin/pools");
    await expect(main.getByRole("link", { name: "Students" })).toHaveAttribute(
      "href",
      "/admin/students",
    );

    // When they open New course from the card, which goes away on create
    await hydrated(newCourse.last());
    await newCourse.last().click();

    // Then the dialog asks for a required title and an optional description
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "New course" }),
    ).toBeVisible();
    const title = dialog.getByLabel("Course title");
    await expect(title).toHaveAttribute("required", "");
    await expect(dialog.getByLabel("Description (optional)")).toBeVisible();

    // When they create a course
    await title.fill("First Course");
    await dialog.getByRole("button", { name: "Create course" }).click();

    // Then the new course opens
    await expect(page).toHaveURL(/\/admin\/courses\/[^/]+$/);
    await expect(
      page.getByRole("heading", { name: "First Course" }),
    ).toBeVisible();

    // And back on Courses, the first-run page gives way to the course's row
    await page.goto("/admin/courses");
    await expect(page.getByTestId("course-row")).toContainText("First Course");
    await expect(main.getByText("No courses yet")).toHaveCount(0);
    await page.close();
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`at ${viewport.width}px the New course dialog keeps its size when the signed-out reply shows`, async ({
      browser,
    }) => {
      // Given a teacher with the New course dialog open
      const context = await browser.newContext({
        storageState: await own.context.storageState(),
        viewport,
      });
      const page = await context.newPage();
      await page.goto("/admin/courses");
      const newCourse = page
        .getByRole("button", { name: "New course" })
        .first();
      await hydrated(newCourse);
      await newCourse.click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Course title").fill("Signed out course");
      // The dialog zooms in on open; measure once the animation has ended.
      await dialog.evaluate((node) =>
        Promise.all(node.getAnimations().map((a) => a.finished)),
      );
      const before = await dialog.boundingBox();

      // When their login ends and they press Create course
      await context.clearCookies();
      await dialog.getByRole("button", { name: "Create course" }).click();

      // Then the signed-out reply shows and the dialog has not changed size
      await expect(
        dialog.getByText(
          "You were signed out. Sign in again to create the course.",
        ),
      ).toBeVisible();
      expect(await dialog.boundingBox()).toEqual(before);

      await context.close();
    });
  }
});
