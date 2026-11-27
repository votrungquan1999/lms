/**
 * Feature: Writing and editing questions in the restyled dialog
 *
 * The Edit dialog lays its fields out in the order a teacher writes a
 * question, tells them when students have answered, and still asks before a
 * save that changes an answered question and before throwing away edits. The
 * same dialog, opened from "Add question", writes a new question of any type.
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
  insertTest,
  withDb,
} from "./seed";

test.describe("Question editor", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "question-editor");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("the dialog shows its fields in writing order and an answered question still asks before saving and before discarding", async () => {
    test.setTimeout(180_000);

    // Given a multiple choice question that two students have answered
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Editor Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Editor Quiz",
        schoolId,
      });
      const questionId = await insertQuestion(db, testId, {
        title: "Valid names",
        content: "Which are valid Python names?",
        type: "multi_select",
        order: 1,
        mcGradingStrategy: "partial",
        explanation: "Names cannot start with a digit.",
        options: [
          { id: "a", text: "my_var", isCorrect: true },
          { id: "b", text: "2nd_value", isCorrect: false },
          { id: "c", text: "_count", isCorrect: true },
          { id: "d", text: "total-sum", isCorrect: false },
        ],
      });
      for (const name of ["Ann", "Bob"]) {
        const studentId = await insertStudent(db, { name });
        await enroll(db, { courseId, studentId });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "mc", selectedIds: ["a"] },
        });
      }
      return { courseId, testId };
    });

    // When the teacher opens the question's Edit dialog
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Edit question" });

    // Then it says students answered and that saving asks first
    await expect(dialog).toContainText(
      "2 students have answered this question. Saving a change asks you to confirm first.",
    );

    // And the fields follow the order a question is written
    const title = dialog.getByLabel("Title", { exact: true });
    const type = dialog.getByRole("radiogroup", { name: "Question type" });
    const text = dialog.getByLabel("Question text (Markdown)");
    const pictures = dialog.getByLabel("Pictures and video (up to 3)");
    const option1 = dialog.getByLabel("Option 1", { exact: true });
    const grading = dialog.getByRole("group", { name: "Grading" });
    const explanation = dialog.getByLabel("Explanation (optional)");
    const tops: number[] = [];
    for (const field of [
      title,
      type,
      text,
      pictures,
      option1,
      grading,
      explanation,
    ]) {
      const box = await field.boundingBox();
      if (!box) throw new Error("a field of the editor is not on screen");
      tops.push(box.y);
    }
    expect(tops).toEqual([...tops].sort((a, b) => a - b));

    // And the choice controls carry their numbers and the grading rules their plain names
    await expect(type.getByRole("radio")).toHaveCount(4);
    await expect(
      dialog.getByRole("checkbox", { name: "Mark option 1 correct" }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("button", { name: "Remove option 4" }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "+ Add option" }),
    ).toBeVisible();
    await expect(
      grading.getByRole("radio", { name: "All or nothing" }),
    ).not.toBeChecked();
    await expect(
      grading.getByRole("radio", { name: "Partial credit" }),
    ).toBeChecked();

    // When they edit an option and save, the confirm appears and Cancel keeps the edit
    await option1.fill("my_variable");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const confirm = page.getByRole("alertdialog", {
      name: "Confirm your change",
    });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();
    await expect(option1).toHaveValue("my_variable");

    // And saving anyway closes the dialog and the card shows the new text
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await confirm.getByRole("button", { name: "Save anyway" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("my_variable", { exact: true })).toBeVisible();

    // When they change only the explanation, the confirm still appears
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await dialog
      .getByLabel("Explanation (optional)")
      .fill("A name cannot start with a digit.");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(confirm).toContainText("the explanation");
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();

    // And closing with that unsaved edit asks before discarding
    await page.keyboard.press("Escape");
    const discard = page.getByRole("alertdialog", {
      name: "Discard your changes?",
    });
    await expect(discard).toBeVisible();
    await discard.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog.getByLabel("Explanation (optional)")).toHaveValue(
      "A name cannot start with a digit.",
    );

    // And Discard leaves the stored explanation untouched
    await page.keyboard.press("Escape");
    await discard.getByRole("button", { name: "Discard" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.locator("p", { hasText: "Names cannot start with a digit." }),
    ).toBeVisible();
  });

  test("a teacher writes a multiple choice question in the dialog and the list scrolls to it", async () => {
    test.setTimeout(180_000);

    // Given a test with six ready questions, tall enough that the next one starts below the fold;
    // number 6 was deleted, so the next question is numbered 8 (after the highest live one), not 7
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Writer Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Writer Quiz",
        schoolId,
      });
      for (const order of [1, 2, 3, 4, 5, 7]) {
        await insertQuestion(db, testId, {
          title: `Seeded ${order}`,
          content: Array.from({ length: 12 }, (_, i) => `Line ${i}`).join(
            "\n\n",
          ),
          type: "single_select",
          order,
          explanation: "Because.",
          options: [
            { id: "a", text: "Yes", isCorrect: true },
            { id: "b", text: "No", isCorrect: false },
          ],
        });
      }
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    const meta = page.getByText(/^\d+ questions? · /);
    await expect(meta).toContainText("6 questions");

    // When the teacher opens Add question and writes a multiple choice question
    await page.getByRole("button", { name: "Add question" }).click();
    const dialog = page.getByRole("dialog", { name: "New question" });
    await dialog.getByRole("radio", { name: "Multiple choice" }).click();
    await dialog.getByLabel("Title", { exact: true }).fill("Prime numbers");
    await dialog
      .getByLabel("Question text (Markdown)")
      .fill("Which of these are prime?");
    await dialog.getByLabel("Option 1", { exact: true }).fill("2");
    await dialog.getByLabel("Option 2", { exact: true }).fill("4");
    await dialog
      .getByRole("checkbox", { name: "Mark option 1 correct" })
      .check();
    await dialog.getByRole("radio", { name: "Partial credit" }).click();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    // Then the dialog closes and the list is scrolled to the new question, numbered 8
    await expect(dialog).toBeHidden();
    await expect(page.locator("#question-8")).toContainText(
      "Question 8: Prime numbers",
    );
    await expect(page.locator("#question-8")).toBeInViewport();

    // And the header, the number row and the legend already count it
    await expect(meta).toContainText("7 questions");
    await expect(meta).toContainText("1 multiple choice");
    const outline = page.getByRole("region", { name: "Question outline" });
    await expect(
      outline.getByRole("link", { name: /^Question 8, multiple choice/ }),
    ).toBeVisible();
    await expect(outline).toContainText("No explanation 1");
    await expect(outline).toContainText("Ready 6");
  });

  test("saving a new question from Student view returns to Teacher view scrolled to it", async () => {
    test.setTimeout(180_000);

    // Given a test with one question, viewed as a student would see it
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Landing Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Landing Quiz",
        schoolId,
      });
      await insertQuestion(db, testId, { title: "First", order: 1 });
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    await page.getByRole("button", { name: "Student view" }).click();
    await expect(
      page.getByRole("button", { name: "Student view" }),
    ).toHaveAttribute("aria-pressed", "true");

    // When the teacher adds a written question
    await page.getByRole("button", { name: "Add question" }).click();
    const dialog = page.getByRole("dialog", { name: "New question" });
    await dialog.getByLabel("Title", { exact: true }).fill("Second");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    // Then the page is back in Teacher view with the new card in view
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Teacher view" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#question-2")).toContainText(
      "Question 2: Second",
    );
    await expect(page.locator("#question-2")).toBeInViewport();
    await expect(
      page.getByRole("heading", { name: "Questions (2)" }),
    ).toBeVisible();
  });

  test("a new question starts as a written answer, asks before discarding typed text and not after it is erased, and the first one saved replaces the empty state", async () => {
    test.setTimeout(180_000);

    // Given an empty test
    const schoolId = own.schoolId;
    const ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Blank Course",
        schoolId,
      });
      const testId = await insertTest(db, courseId, {
        title: "Blank Quiz",
        schoolId,
      });
      return { courseId, testId };
    });
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    await expect(
      page.getByRole("heading", { name: "Questions (0)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Student view" }),
    ).toHaveCount(0);

    // When the teacher opens the dialog, it starts as a written answer using the test's setting
    await page.getByRole("button", { name: "Add question" }).click();
    const dialog = page.getByRole("dialog", { name: "New question" });
    await expect(
      dialog.getByRole("radio", { name: "Written answer" }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("radio", { name: "Use test setting" }),
    ).toBeChecked();

    // And picking Multiple choice gives two empty option rows with All or nothing chosen
    await dialog.getByRole("radio", { name: "Multiple choice" }).click();
    await expect(dialog.getByLabel(/^Option \d$/)).toHaveCount(2);
    await expect(
      dialog.getByRole("radio", { name: "All or nothing" }),
    ).toBeChecked();
    await dialog.getByRole("radio", { name: "Written answer" }).click();

    // When they type a title and press Escape, it asks before discarding
    const title = dialog.getByLabel("Title", { exact: true });
    await title.fill("Draft");
    await page.keyboard.press("Escape");
    const discard = page.getByRole("alertdialog", {
      name: "Discard your changes?",
    });
    await expect(discard).toBeVisible();
    await discard.getByRole("button", { name: "Keep editing" }).click();
    await expect(title).toHaveValue("Draft");

    // When they erase the title, closing needs no prompt
    await title.fill("");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(discard).toBeHidden();

    // When they open the dialog again and save a first question
    await page.getByRole("button", { name: "Add question" }).click();
    await dialog.getByLabel("Title", { exact: true }).fill("First one");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    // Then, without a reload, the empty state gives way to the list, its number row and the view switch
    await expect(dialog).toBeHidden();
    await expect(page.locator("#question-1")).toContainText(
      "Question 1: First one",
    );
    await expect(
      page.getByRole("heading", { name: "Questions (1)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Student view" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Question outline" }),
    ).toBeVisible();
    await expect(page.getByText("No questions yet")).toHaveCount(0);
  });
});
