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

  test("releasing grades and correct answers asks first, writes nothing on Cancel, stamps each date once and hides each button when done", async () => {
    test.setTimeout(180_000);

    // Given a test that shows nothing on submit and has no hand-ins at all
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Quiz",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      return { courseId, testId };
    });
    const readDates = () =>
      withDb((db) =>
        db.collection("test").findOne(
          { id: seeded.testId },
          {
            projection: {
              _id: 0,
              gradesReleasedAt: 1,
              correctAnswersReleasedAt: 1,
            },
          },
        ),
      );
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/settings`,
    );
    const badge = page.getByTestId("release-badge");
    const header = page.getByRole("banner").or(page.locator("header#top"));
    const card = page.getByRole("region", { name: "What students can see" });
    const grades = card.getByRole("listitem", { name: "Grades" });
    const answers = card.getByRole("listitem", { name: "Correct answers" });

    // Then the badge and both card rows say Not released and the card rows offer Release… although nobody submitted, while the header leaves Release… to the card
    await expect(badge).toHaveText("Not released");
    await expect(header.getByRole("button", { name: "Release…" })).toHaveCount(
      0,
    );
    await expect(
      grades.getByRole("button", { name: "Release…" }),
    ).toBeVisible();
    await expect(grades).toContainText("Not released");
    await expect(answers).toContainText("Not released");

    // When they start releasing grades from the card
    await hydrated(grades.getByRole("button", { name: "Release…" }));
    await grades.getByRole("button", { name: "Release…" }).click();

    // Then the confirm says who will see it, including students graded later
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("including students graded later?");

    // When they cancel
    await dialog.getByRole("button", { name: "Cancel" }).click();

    // Then nothing is released
    await expect(dialog).toHaveCount(0);
    expect(await readDates()).toEqual({
      gradesReleasedAt: null,
      correctAnswersReleasedAt: null,
    });

    // When they release grades and confirm
    await grades.getByRole("button", { name: "Release…" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Release" })
      .click();

    // Then the row shows the date with no button, and the header badge follows without a reload
    await expect(grades).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await expect(grades.getByRole("button")).toHaveCount(0);
    await expect(badge).toHaveText("Released");
    await expect(header.getByRole("button", { name: "Release…" })).toHaveCount(
      0,
    );

    // And the grades date is stamped while the correct answers stay hidden
    const afterGrades = await readDates();
    expect(afterGrades?.gradesReleasedAt).toBeInstanceOf(Date);
    expect(afterGrades?.correctAnswersReleasedAt).toBeNull();
    await expect(answers).toContainText("Not released");

    // When they release the correct answers
    await answers.getByRole("button", { name: "Release…" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Release" })
      .click();

    // Then that row shows its date with no button, and the grades date was not stamped again
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await expect(answers.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Release…" })).toHaveCount(0);
    const afterAnswers = await readDates();
    expect(afterAnswers?.correctAnswersReleasedAt).toBeInstanceOf(Date);
    expect(afterAnswers?.gradesReleasedAt).toEqual(
      afterGrades?.gradesReleasedAt,
    );

    // And a reload keeps both dates and still offers no button
    await page.reload();
    await expect(badge).toHaveText("Released");
    await expect(page.getByRole("button", { name: "Release…" })).toHaveCount(0);
    expect(await readDates()).toEqual(afterAnswers);
    await page.close();
  });

  test("a grade shown on submit reads Shown on submit with no Release… button even after a release date, while the correct answers keep theirs", async () => {
    // Given two tests that show grades on submit but not the correct answers: one never released, one with grades released earlier
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const fresh = await insertTest(db, courseId, {
        title: "Shown",
        schoolId,
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: false,
      });
      const both = await insertTest(db, courseId, {
        title: "Both",
        schoolId,
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: false,
        gradesReleasedAt: new Date("2026-03-04T10:00:00Z"),
      });
      return { courseId, fresh, both };
    });
    const page = await own.context.newPage();

    for (const testId of [seeded.fresh, seeded.both]) {
      // When the teacher opens the Settings tab
      await page.goto(
        `/admin/courses/${seeded.courseId}/tests/${testId}/settings`,
      );
      const card = page.getByRole("region", { name: "What students can see" });

      // Then Grades reads Shown on submit with no button, in the card and in the header
      await expect(
        card.getByRole("listitem", { name: "Grades" }),
      ).toContainText("Shown on submit");
      await expect(
        card.getByRole("listitem", { name: "Grades" }).getByRole("button"),
      ).toHaveCount(0);
      await expect(page.getByTestId("release-badge")).toHaveText(
        "Shown on submit",
      );

      // And the correct answers keep their button, the only Release… on the page
      await expect(
        card
          .getByRole("listitem", { name: "Correct answers" })
          .getByRole("button", { name: "Release…" }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Release…" })).toHaveCount(
        1,
      );
    }
    await page.close();
  });

  test("saving a test as practice swaps the release wording for the practice wording and leaves no Release… button anywhere", async () => {
    // Given a test whose grades and correct answers are not released
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Drill",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/settings`,
    );
    const form = page.getByRole("form", { name: "Test settings" });
    const card = page.getByRole("region", { name: "What students can see" });
    // The header leaves grades to the card, so only the two card rows offer one
    await expect(page.getByRole("button", { name: "Release…" })).toHaveCount(2);

    // When they tick Practice test and save
    await hydrated(form.getByRole("checkbox", { name: "Practice test" }));
    await form.getByRole("checkbox", { name: "Practice test" }).check();
    await form.getByRole("button", { name: "Save settings" }).click();
    await expect(form.getByText("Settings saved")).toBeVisible();

    // Then the header and both rows use the practice wording and no Release… button remains
    await expect(page.getByTestId("release-badge")).toHaveText("Practice test");
    await expect(card.getByRole("listitem", { name: "Grades" })).toContainText(
      "None on a practice test",
    );
    await expect(
      card.getByRole("listitem", { name: "Correct answers" }),
    ).toContainText("Shown as the student answers");
    await expect(page.getByRole("button", { name: "Release…" })).toHaveCount(0);
    await page.close();
  });

  test("releasing the correct answers keeps unsaved form edits and the header badge, and saving settings leaves the release date alone", async () => {
    test.setTimeout(120_000);

    // Given a test with nothing shown on submit and nothing released
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Quiz",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/settings`,
    );
    const form = page.getByRole("form", { name: "Test settings" });
    const answers = page
      .getByRole("region", { name: "What students can see" })
      .getByRole("listitem", { name: "Correct answers" });
    const showGrade = form.getByRole("checkbox", {
      name: "Show grade after submit",
    });

    // When they tick Show grade after submit without saving and release the correct answers
    await hydrated(showGrade);
    await showGrade.check();
    await answers.getByRole("button", { name: "Release…" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Release" })
      .click();
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);

    // Then the unsaved tick is still there and the grades badge has not moved
    await expect(showGrade).toBeChecked();
    await expect(page.getByTestId("release-badge")).toHaveText("Not released");
    await expect(
      page
        .getByRole("region", { name: "What students can see" })
        .getByRole("listitem", { name: "Grades" })
        .getByRole("button", { name: "Release…" }),
    ).toBeVisible();

    // When they save the settings
    const readAnswersDate = () =>
      withDb(async (db) => {
        const doc = await db
          .collection("test")
          .findOne(
            { id: seeded.testId },
            { projection: { correctAnswersReleasedAt: 1 } },
          );
        return doc?.correctAnswersReleasedAt as Date | null;
      });
    const stamped = await readAnswersDate();
    expect(stamped).toBeInstanceOf(Date);
    await form.getByRole("button", { name: "Save settings" }).click();
    await expect(form.getByText("Settings saved")).toBeVisible();

    // Then the grades now read Shown on submit and the correct answers keep their date
    await expect(page.getByTestId("release-badge")).toHaveText(
      "Shown on submit",
    );
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    expect(await readAnswersDate()).toEqual(stamped);
    await page.close();
  });
});
