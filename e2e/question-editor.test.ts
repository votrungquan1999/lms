/**
 * Feature: Editing a question in the restyled dialog
 *
 * The Edit dialog lays its fields out in the order a teacher writes a
 * question, tells them when students have answered, and still asks before a
 * save that changes an answered question and before throwing away edits.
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
});
