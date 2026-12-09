/**
 * Feature: Settings tab
 *
 * The Settings tab holds the test's settings in one form and a card that
 * deletes the test.
 */
import { expect, type Locator, test } from "@playwright/test";
import { hydrated } from "./hydrated";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  enroll,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertRedoRequest,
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
    await page.setViewportSize({ width: 1280, height: 720 });

    // When the teacher opens the Settings tab
    await page.goto(url);
    const form = page.getByRole("form", { name: "Test settings" });

    // Then Save settings is on screen without scrolling
    await expect(
      form.getByRole("button", { name: "Save settings" }),
    ).toBeInViewport();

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
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete test", exact: true })
      .click();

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

  test("the header alone opens the release dialog while grades can be released, Cancel writes nothing, a stale release keeps its date, and Release correct answers… asks first once only they are left", async () => {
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
    const header = page.locator("header#top");
    const card = page.getByRole("region", { name: "What students can see" });
    const grades = card.getByRole("listitem", { name: "Grades" });
    const answers = card.getByRole("listitem", { name: "Correct answers" });
    const button = (scope: Locator, name: string) =>
      scope.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog", { name: /Release grades · Quiz/ });

    // Then only the header has a Release… and the card and its rows have none
    await expect(badge).toHaveText("Not released");
    await expect(button(header, "Release…")).toHaveCount(1);
    await expect(button(card, "Release…")).toHaveCount(0);
    await expect(grades.getByRole("button")).toHaveCount(0);
    await expect(answers.getByRole("button")).toHaveCount(0);
    await expect(grades).toContainText("Not released");
    await expect(answers).toContainText("Not released");
    await expect(
      card.getByText(
        "Release the whole test or chosen students when grading is done.",
      ),
    ).toBeVisible();

    // When they open the dialog from the header and cancel
    await hydrated(button(header, "Release…"));
    await button(header, "Release…").click();
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("radio", { name: /Whole test/ }),
    ).toBeChecked();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    // Then nothing is released
    expect(await readDates()).toEqual({
      gradesReleasedAt: null,
      correctAnswersReleasedAt: null,
    });
    await expect(grades).toContainText("Not released");

    // When they open the header's dialog and another tab releases the grades meanwhile
    const earlier = new Date("2026-03-04T10:00:00Z");
    await button(header, "Release…").click();
    await expect(dialog).toBeVisible();
    await withDb((db) =>
      db
        .collection("test")
        .updateOne(
          { id: seeded.testId },
          { $set: { gradesReleasedAt: earlier } },
        ),
    );
    await dialog.getByRole("button", { name: "Release", exact: true }).click();

    // Then the earlier date is kept and the header and the Grades row follow without a reload
    await expect(dialog).toBeHidden();
    await expect(badge).toHaveText("Grades released");
    await expect(grades).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await expect(answers).toContainText("Not released");
    expect((await readDates())?.gradesReleasedAt).toEqual(earlier);

    // And only the correct answers are left to release
    await expect(button(header, "Release correct answers…")).toHaveCount(1);
    await expect(button(card, "Release correct answers…")).toHaveCount(0);
    await expect(
      button(page.locator("main"), "Release correct answers…"),
    ).toHaveCount(1);
    await expect(button(page.locator("main"), "Release…")).toHaveCount(0);
    await expect(
      card.getByText(
        "Grades are out. Correct answers stay hidden until you release them.",
      ),
    ).toBeVisible();

    // When they release the correct answers and confirm
    await button(header, "Release correct answers…").click();
    const confirm = page.getByRole("alertdialog", {
      name: "Release the correct answers?",
    });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Release", exact: true }).click();

    // Then that row shows its date, no release button or sentence is left, all without a reload
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await expect(page.getByRole("button", { name: /^Release/ })).toHaveCount(0);
    await expect(card.getByText(/stay hidden until you release/)).toHaveCount(
      0,
    );

    // And a reload keeps both dates and still offers no button
    await page.reload();
    await expect(badge).toHaveText("Grades released");
    await expect(page.getByRole("button", { name: /^Release/ })).toHaveCount(0);
    expect((await readDates())?.correctAnswersReleasedAt).toBeInstanceOf(Date);
    await page.close();
  });

  test("after releasing to chosen students the badge, the Grades row and the course Tests tab read Released to x of N, and the button follows Show grade after submit and a redo", async () => {
    test.setTimeout(240_000);

    // Given a test that shows nothing on submit: Ann graded with her grade hidden, Cy waiting on a grade, Eli not started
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
      const questionId = await insertQuestion(db, testId, { order: 1 });
      const student = async (name: string, username: string) => {
        const studentId = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId });
        return studentId;
      };
      const handIn = async (studentId: string) => {
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
        await insertSubmission(db, { testId, studentId });
      };
      const ann = await student("Ann Graded", "ann");
      await handIn(ann);
      await insertGrade(db, { testId, questionId, studentId: ann });
      const cy = await student("Cy Waiting", "cy");
      await handIn(cy);
      await student("Eli Notstarted", "eli");
      return { courseId, testId, questionId, ann, cy };
    });
    const base = `/admin/courses/${seeded.courseId}/tests/${seeded.testId}`;
    const page = await own.context.newPage();
    const badge = page.getByTestId("release-badge");
    const header = page.locator("header#top");
    const card = page.getByRole("region", { name: "What students can see" });
    const button = (scope: Locator, name: string) =>
      scope.getByRole("button", { name, exact: true });
    const dialog = page.getByRole("dialog", { name: /Release grades · Quiz/ });
    const pinned = page.getByTestId("submissions-pinned");

    // Then the Questions tab's header offers Release…
    await page.goto(base);
    await expect(button(header, "Release…")).toHaveCount(1);

    // When she ticks Ann and opens the header's Release…
    await page.goto(`${base}/submissions`);
    await hydrated(page.getByRole("checkbox", { name: "Select Ann Graded" }));
    await page.getByRole("checkbox", { name: "Select Ann Graded" }).click();
    await hydrated(button(header, "Release…"));
    await button(header, "Release…").click();

    // Then the dialog opens on Whole test and leaves the table's tick behind
    await expect(
      dialog.getByRole("radio", { name: /Whole test/ }),
    ).toBeChecked();
    await dialog.getByRole("radio", { name: /Only chosen students/ }).click();
    await expect(
      dialog.getByRole("checkbox", { name: /Ann Graded/ }),
    ).not.toBeChecked();

    // When she cancels
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    // Then the table still has Ann ticked, and releasing to her opens only her grade
    await expect(pinned.getByText("1 selected")).toBeVisible();
    await page.getByRole("button", { name: "Release to selected" }).click();
    await dialog.getByRole("button", { name: "Release to 1 student" }).click();
    await expect(dialog).toBeHidden();
    await expect(badge).toHaveText("Released to 1 of 1 graded student");
    await expect(page.getByText("2 of 3 submitted")).toBeVisible();
    await expect(button(header, "Release…")).toBeVisible();

    // And Settings and the Grades row say the same
    await page.goto(`${base}/settings`);
    await expect(card.getByRole("listitem", { name: "Grades" })).toContainText(
      "Released to 1 of 1 graded student",
    );

    // When Cy's answer gets graded
    await withDb((db) =>
      insertGrade(db, {
        testId: seeded.testId,
        questionId: seeded.questionId,
        studentId: seeded.cy,
      }),
    );
    await page.reload();

    // Then two students are graded and one can see her grade, and the course's Tests tab agrees
    await expect(badge).toHaveText("Released to 1 of 2 graded students");
    await page.goto(`/admin/courses/${seeded.courseId}`);
    await expect(
      page
        .getByRole("region", { name: "All tests" })
        .getByTestId(`test-row-${seeded.testId}`),
    ).toContainText("Released to 1 of 2 graded students");

    // When Show grade after submit is ticked and saved
    await page.goto(`${base}/settings`);
    const form = page.getByRole("form", { name: "Test settings" });
    const showGrade = form.getByRole("checkbox", {
      name: "Show grade after submit",
    });
    await hydrated(showGrade);
    await showGrade.check();
    await form.getByRole("button", { name: "Save settings" }).click();
    await expect(form.getByText("Settings saved")).toBeVisible();

    // Then grades read Grades shown on submit, only the correct answers are left to release and nobody can be ticked
    await expect(badge).toHaveText("Grades shown on submit");
    await expect(card.getByRole("listitem", { name: "Grades" })).toContainText(
      "Shown on submit",
    );
    await expect(button(header, "Release correct answers…")).toBeVisible();
    await expect(button(card, "Release correct answers…")).toHaveCount(0);
    await page.goto(`${base}/submissions`);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Release to selected" }),
    ).toHaveCount(0);

    // When the tick is removed and saved
    await page.goto(`${base}/settings`);
    await hydrated(showGrade);
    await showGrade.uncheck();
    await form.getByRole("button", { name: "Save settings" }).click();
    await expect(form.getByText("Settings saved")).toBeVisible();

    // Then the per-student state is back, Ann's box is disabled and Cy's can be ticked
    await expect(badge).toHaveText("Released to 1 of 2 graded students");
    await expect(button(header, "Release…")).toBeVisible();
    await page.goto(`${base}/submissions`);
    await expect(
      page.getByRole("checkbox", { name: "Select Ann Graded" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("checkbox", { name: "Select Cy Waiting" }),
    ).toBeEnabled();

    // When a redo is requested from Ann
    await withDb((db) =>
      insertRedoRequest(db, { testId: seeded.testId, studentId: seeded.ann }),
    );
    await page.reload();

    // Then nobody counts as released to and the header still offers Release…
    await expect(badge).toHaveText("Not released");
    await expect(button(header, "Release…")).toBeVisible();

    // When she releases the whole test from the header
    await hydrated(button(header, "Release…"));
    await button(header, "Release…").click();
    await dialog.getByRole("button", { name: "Release", exact: true }).click();
    await expect(dialog).toBeHidden();

    // Then the badge reads Grades released and the test carries a release date it did not have before
    await expect(badge).toHaveText("Grades released");
    const stampedAt = await withDb(async (db) => {
      const test = await db.collection("test").findOne({ id: seeded.testId });
      return test?.gradesReleasedAt ?? null;
    });
    expect(stampedAt).toBeInstanceOf(Date);
    await page.close();
  });

  test("a grade shown on submit reads Grades shown on submit with one Release correct answers… in the header only, which asks first and releases only the answers", async () => {
    test.setTimeout(120_000);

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
    const header = page.locator("header#top");
    const card = page.getByRole("region", { name: "What students can see" });
    const grades = card.getByRole("listitem", { name: "Grades" });
    const answers = card.getByRole("listitem", { name: "Correct answers" });
    const button = (scope: Locator, name: string) =>
      scope.getByRole("button", { name, exact: true });

    for (const testId of [seeded.fresh, seeded.both]) {
      // When the teacher opens the Settings tab
      await page.goto(
        `/admin/courses/${seeded.courseId}/tests/${testId}/settings`,
      );

      // Then Grades reads Grades shown on submit in the badge and Shown on submit in the row
      await expect(grades).toContainText("Shown on submit");
      await expect(page.getByTestId("release-badge")).toHaveText(
        "Grades shown on submit",
      );

      // And the header alone offers Release correct answers…, with the card's sentence saying the correct answers stay hidden until then
      await expect(button(header, "Release correct answers…")).toHaveCount(1);
      await expect(button(card, "Release correct answers…")).toHaveCount(0);
      await expect(button(page.locator("main"), "Release…")).toHaveCount(0);
      await expect(
        card.getByText(
          "Students already see their grade when they hand in. Correct answers stay hidden until you release them.",
        ),
      ).toBeVisible();
    }

    // When they open the confirm from the header and cancel
    const readAnswersDate = () =>
      withDb(async (db) => {
        const doc = await db
          .collection("test")
          .findOne(
            { id: seeded.both },
            { projection: { correctAnswersReleasedAt: 1 } },
          );
        return doc?.correctAnswersReleasedAt ?? null;
      });
    await hydrated(button(header, "Release correct answers…"));
    await button(header, "Release correct answers…").click();
    const confirm = page.getByRole("alertdialog", {
      name: "Release the correct answers?",
    });
    await confirm.getByRole("button", { name: "Cancel" }).click();

    // Then nothing is released
    await expect(confirm).toHaveCount(0);
    expect(await readAnswersDate()).toBeNull();

    // When they confirm
    await button(header, "Release correct answers…").click();
    await confirm.getByRole("button", { name: "Release", exact: true }).click();

    // Then the answers show their date and no release button or sentence is left
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await expect(page.getByRole("button", { name: /^Release/ })).toHaveCount(0);
    await expect(card.getByText(/stay hidden until you release/)).toHaveCount(
      0,
    );
    expect(await readAnswersDate()).toBeInstanceOf(Date);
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
    // The header offers one Release… and the card has none
    const header = page.locator("header#top");
    await expect(
      header.getByRole("button", { name: "Release…", exact: true }),
    ).toHaveCount(1);
    await expect(
      card.getByRole("button", { name: "Release…", exact: true }),
    ).toHaveCount(0);
    await expect(
      card.getByText(
        "Release the whole test or chosen students when grading is done.",
      ),
    ).toBeVisible();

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
    await expect(page.getByRole("button", { name: /^Release/ })).toHaveCount(0);
    await expect(card.getByText(/Release the whole test/)).toHaveCount(0);
    await page.close();
  });

  test("releasing the correct answers keeps unsaved form edits and the header badge, and saving settings leaves the release date alone", async () => {
    test.setTimeout(120_000);

    // Given a test that shows grades on submit and has not released its correct answers
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Quiz",
        schoolId,
        showGradeAfterSubmit: true,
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
    const answers = card.getByRole("listitem", { name: "Correct answers" });
    const showGrade = form.getByRole("checkbox", {
      name: "Show grade after submit",
    });

    // When they untick Show grade after submit without saving and release the correct answers from the header
    await hydrated(showGrade);
    await showGrade.uncheck();
    await page
      .locator("header#top")
      .getByRole("button", { name: "Release correct answers…", exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Release", exact: true })
      .click();
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);

    // Then the unsaved edit is still there and the grades badge has not moved
    await expect(showGrade).not.toBeChecked();
    await expect(page.getByTestId("release-badge")).toHaveText(
      "Grades shown on submit",
    );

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

    // Then the grades read Not released and the correct answers keep their date
    await expect(page.getByTestId("release-badge")).toHaveText("Not released");
    await expect(answers).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    expect(await readAnswersDate()).toEqual(stamped);
    await page.close();
  });
});
