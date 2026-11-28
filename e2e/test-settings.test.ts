/**
 * Feature: Settings tab
 *
 * The Settings tab holds the test's settings in one form and a card that
 * deletes the test.
 */
import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";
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

test.describe("Settings tab", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "test-settings");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("the form saves practice, a plain answer display and the other settings, and a reload shows them kept", async () => {
    test.setTimeout(120_000);

    // Given a timed test that shows grades on submit and reveals answers side by side
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Quiz",
        schoolId,
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: false,
        answerRevealMode: "diff",
        timeLimitMinutes: 30,
      });
      return { courseId, testId };
    });
    const url = `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/settings`;
    const page = await own.context.newPage();

    // When the teacher opens the Settings tab
    await page.goto(url);
    const form = page.getByRole("form", { name: "Test settings" });

    // Then the settings sit in four sections of one form
    for (const heading of [
      "After a student submits",
      "Practice",
      "How students see their answer",
      "Time limit",
    ]) {
      await expect(form.getByText(heading, { exact: true })).toBeVisible();
    }
    await expect(
      form.getByRole("checkbox", { name: "Show grade after submit" }),
    ).toBeChecked();
    await expect(
      form.getByRole("radio", { name: "Side-by-side comparison" }),
    ).toBeChecked();
    await expect(form.getByLabel("Time limit in minutes")).toHaveValue("30");

    // When they tick Practice test
    await hydrated(form.getByRole("checkbox", { name: "Practice test" }));
    await form.getByRole("checkbox", { name: "Practice test" }).check();

    // Then the time limit is disabled; the helper text under it says practice tests can't be timed
    await expect(form.getByLabel("Time limit in minutes")).toBeDisabled();
    await expect(
      form.getByText("Practice tests can't be timed."),
    ).toBeVisible();

    // When they switch the answer display to plain and save
    await form
      .getByRole("radio", { name: "Correct answer written out plainly" })
      .click();
    await form.getByRole("button", { name: "Save settings" }).click();

    // Then the page says so and the test stores the choices
    await expect(form.getByText("Settings saved")).toBeVisible();
    await expect
      .poll(() =>
        withDb((db) =>
          db.collection("test").findOne(
            { id: seeded.testId },
            {
              projection: {
                _id: 0,
                isPractice: 1,
                answerRevealMode: 1,
                timeLimitMinutes: 1,
              },
            },
          ),
        ),
      )
      .toEqual({
        isPractice: true,
        answerRevealMode: "plain",
        timeLimitMinutes: null,
      });

    // When the page is reloaded
    await page.reload();

    // Then the form shows the saved values
    await expect(
      form.getByRole("checkbox", { name: "Practice test" }),
    ).toBeChecked();
    await expect(
      form.getByRole("radio", { name: "Correct answer written out plainly" }),
    ).toBeChecked();
    await expect(form.getByLabel("Time limit in minutes")).toBeDisabled();
    await page.close();
  });

  test("Delete test asks to confirm, then removes the test from the course and lands on the course page with its records kept", async () => {
    test.setTimeout(120_000);

    // Given two tests in a course, the first with a hand-in
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const doomed = await insertTest(db, courseId, {
        title: "Doomed quiz",
        schoolId,
      });
      await insertTest(db, courseId, { title: "Kept quiz", schoolId });
      const questionId = await insertQuestion(db, doomed, { order: 1 });
      const studentId = await insertStudent(db, {
        name: "Sam",
        username: "sam",
        schoolIds: [schoolId],
      });
      await enroll(db, { courseId, studentId });
      await insertAnswer(db, {
        testId: doomed,
        questionId,
        studentId,
        answer: { type: "free_text", text: "x" },
      });
      await insertSubmission(db, { testId: doomed, studentId });
      return { courseId, doomed };
    });
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.doomed}/settings`,
    );

    // Then the card explains what deleting does and the header has no Delete button
    const card = page.getByRole("region", { name: "Delete test" });
    await expect(
      card.getByText(
        "Students can no longer see or submit it. Its records are kept.",
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete test…" }),
    ).toHaveCount(1);

    // When they start and cancel
    const trigger = card.getByRole("button", { name: "Delete test…" });
    await hydrated(trigger);
    await trigger.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Cancel" })
      .click();

    // Then nothing is deleted
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(
      await withDb((db) =>
        db.collection("test").findOne({ id: seeded.doomed }),
      ),
    ).toMatchObject({ deletedAt: null });

    // When they delete and confirm
    await trigger.click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Then they land on the course page, which no longer lists the test
    await expect(page).toHaveURL(
      new RegExp(`/admin/courses/${seeded.courseId}$`),
    );
    await expect(page.getByText("Kept quiz")).toBeVisible();
    await expect(page.getByText("Doomed quiz")).toHaveCount(0);

    // And the test is soft-deleted with its hand-in and answers still stored
    const kept = await withDb(async (db) => ({
      test: await db.collection("test").findOne({ id: seeded.doomed }),
      submissions: await db
        .collection("test_submission")
        .countDocuments({ testId: seeded.doomed }),
      answers: await db
        .collection("answer")
        .countDocuments({ testId: seeded.doomed }),
    }));
    expect(kept.test).toMatchObject({ deletedAt: expect.any(Date) });
    expect(kept.submissions).toBe(1);
    expect(kept.answers).toBe(1);
    await page.close();
  });
});
