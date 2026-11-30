/**
 * Feature: Re-marking students' answers after the answer key changes
 *
 * Changing a choice question's correct options after students answered asks
 * "Confirm your change", which offers an unticked "Re-mark students' answers
 * with the new key". Ticked, every handed-in answer is scored again from the
 * new key, hand-set scores included; unticked, the saved scores stay.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { GradeDocument } from "../src/lib/grade-service";
import type { StudentDocument } from "../src/lib/student-service";
import {
  enroll,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertStudent,
  insertSubmission,
  insertTest,
  insertTestStart,
  withDb,
} from "./seed";

const STUDENT_USERNAME = "remark-student";
const STUDENT_PASSWORD = "remark-student-password";
const authDir = path.join(__dirname, "../playwright/.auth");
const STUDENT_AUTH = path.join(authDir, "remark-student.json");

interface Seeded {
  courseId: string;
  testId: string;
  choiceId: string;
  writtenId: string;
  ann: string;
  bob: string;
  cara: string;
  dan: string;
}

test.describe("Re-mark after a changed answer key", () => {
  test.describe.configure({ mode: "serial" });

  // The student page needs a real session, which a raw Mongo insert cannot make.
  test.beforeAll(async ({ browser }) => {
    const adminCtx = await browser.newContext({
      storageState: path.join(authDir, "admin.json"),
    });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto("/admin/students");
    await adminPage
      .getByRole("button", { name: "Add Student" })
      .first()
      .click();
    await adminPage.getByLabel("Full Name").fill("Remark Bob");
    await adminPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await adminPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await adminPage.getByRole("button", { name: "Create Student" }).click();
    await expect(adminPage.getByText("created successfully")).toBeVisible({
      timeout: 10_000,
    });
    await adminCtx.close();

    const studentCtx = await browser.newContext({ storageState: undefined });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto("/student/login");
    await studentPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await studentPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
    fs.mkdirSync(authDir, { recursive: true });
    await studentCtx.storageState({ path: STUDENT_AUTH });
    await studentCtx.close();
  });

  let seeded: Seeded;

  /** One grade row, or null when the student has none for the question. */
  async function gradeOf(
    studentId: string,
    questionId: string,
  ): Promise<GradeDocument | null> {
    return withDb((db) =>
      db
        .collection<GradeDocument>("grade")
        .findOne({ testId: seeded.testId, questionId, studentId }),
    );
  }

  test("seed: a single choice question answered by three handed-in students and one still writing", async () => {
    seeded = await withDb(async (db) => {
      const bob = await db
        .collection<StudentDocument>("student")
        .findOne({ username: STUDENT_USERNAME });
      if (!bob) throw new Error("Student not found after UI creation");

      const courseId = await insertCourse(db, { title: "Remark Course" });
      const testId = await insertTest(db, courseId, {
        title: "Remark Quiz",
        showGradeAfterSubmit: true,
      });
      const choiceId = await insertQuestion(db, testId, {
        title: "Pick the letter",
        type: "single_select",
        order: 1,
        explanation: "The key says so.",
        options: [
          { id: "a", text: "A", isCorrect: true },
          { id: "b", text: "B", isCorrect: false },
          { id: "c", text: "C", isCorrect: false },
        ],
      });
      const writtenId = await insertQuestion(db, testId, {
        title: "Explain why",
        type: "free_text",
        order: 2,
        referenceAnswer: "Because.",
      });

      const ann = await insertStudent(db, { name: "Remark Ann" });
      const cara = await insertStudent(db, { name: "Remark Cara" });
      const dan = await insertStudent(db, { name: "Remark Dan" });
      for (const studentId of [ann, bob.id, cara, dan]) {
        await enroll(db, { courseId, studentId });
      }

      const pick = async (studentId: string, id: string): Promise<void> => {
        await insertAnswer(db, {
          testId,
          questionId: choiceId,
          studentId,
          answer: { type: "mc", selectedIds: [id] },
        });
      };

      // Ann: picked A, scored 100 by the system, also wrote an answer
      await insertSubmission(db, { testId, studentId: ann });
      await pick(ann, "a");
      await insertAnswer(db, {
        testId,
        questionId: writtenId,
        studentId: ann,
        answer: { type: "free_text", text: "Because it is." },
      });
      await insertGrade(db, {
        testId,
        questionId: choiceId,
        studentId: ann,
        score: 100,
        gradedBy: "system",
      });

      // Bob (logs in below): picked C, scored 0 by the system
      await insertSubmission(db, { testId, studentId: bob.id });
      await pick(bob.id, "c");
      await insertGrade(db, {
        testId,
        questionId: choiceId,
        studentId: bob.id,
        score: 0,
        gradedBy: "system",
      });

      // Cara: picked B, a teacher hand-set 100 with feedback
      await insertSubmission(db, { testId, studentId: cara });
      await pick(cara, "b");
      await insertGrade(db, {
        testId,
        questionId: choiceId,
        studentId: cara,
        score: 100,
        feedback: "Accepted B",
        gradedBy: "teacher-seed",
      });

      // Dan: picked C but has not handed in
      await insertTestStart(db, {
        testId,
        studentId: dan,
        startedAt: new Date(),
      });
      await pick(dan, "c");

      return {
        courseId,
        testId,
        choiceId,
        writtenId,
        ann,
        bob: bob.id,
        cara,
        dan,
      };
    });
  });

  test("saving a changed key without ticking the box leaves every saved score alone", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    // When the teacher moves the correct option to B and saves
    await page.goto(`/admin/courses/${seeded.courseId}/tests/${seeded.testId}`);
    await page
      .locator("#question-1")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Edit question" });
    await dialog.getByRole("radio", { name: "Mark option 2 correct" }).click();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    // Then "Confirm your change" offers the box unticked, with its warning
    const confirm = page.getByRole("alertdialog", {
      name: "Confirm your change",
    });
    await expect(
      confirm.getByRole("checkbox", {
        name: "Re-mark students' answers with the new key",
      }),
    ).not.toBeChecked();
    await expect(confirm).toContainText(
      "This replaces every student's score on this question.",
    );

    // When they save anyway without ticking it
    await confirm.getByRole("button", { name: "Save anyway" }).click();
    await expect(dialog).toBeHidden();

    // Then the question changed but all three saved scores did not
    await expect(
      page.locator("#question-1").getByText("Answer key: B"),
    ).toBeVisible();
    const ann = await gradeOf(seeded.ann, seeded.choiceId);
    const bob = await gradeOf(seeded.bob, seeded.choiceId);
    const cara = await gradeOf(seeded.cara, seeded.choiceId);
    expect([ann?.score, bob?.score, cara?.score]).toEqual([100, 0, 100]);
    expect(cara?.feedback).toBe("Accepted B");
    expect([ann?.updatedAt, bob?.updatedAt, cara?.updatedAt]).toEqual([
      null,
      null,
      null,
    ]);

    // And the student still sees the old score
    const studentCtx = await browser.newContext({ storageState: STUDENT_AUTH });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto(
      `/student/courses/${seeded.courseId}/tests/${seeded.testId}`,
    );
    await expect(
      studentPage
        .locator('[data-slot="badge"]')
        .filter({ hasText: /^0 \/ 100$/ }),
    ).toBeVisible();
    await studentCtx.close();
  });

  test("ticking the box re-scores every handed-in answer from the new key, overwriting the hand-set score, and the student sees it at once", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    // When the teacher moves the correct option to C and ticks the box
    await page.goto(`/admin/courses/${seeded.courseId}/tests/${seeded.testId}`);
    await page
      .locator("#question-1")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Edit question" });
    await dialog.getByRole("radio", { name: "Mark option 3 correct" }).click();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const confirm = page.getByRole("alertdialog", {
      name: "Confirm your change",
    });
    await confirm
      .getByRole("checkbox", {
        name: "Re-mark students' answers with the new key",
      })
      .check();
    await confirm.getByRole("button", { name: "Save anyway" }).click();
    await expect(dialog).toBeHidden();

    // Then each hand-in is scored from C: Ann 0, Bob 100, Cara 0 with her feedback kept
    await expect
      .poll(async () => (await gradeOf(seeded.bob, seeded.choiceId))?.score)
      .toBe(100);
    const ann = await gradeOf(seeded.ann, seeded.choiceId);
    const cara = await gradeOf(seeded.cara, seeded.choiceId);
    expect([ann?.score, cara?.score]).toEqual([0, 0]);
    expect(cara?.feedback).toBe("Accepted B");
    expect(cara?.updatedBy).toBe("system");

    // And the student still writing and the written question are left alone
    expect(await gradeOf(seeded.dan, seeded.choiceId)).toBeNull();
    expect(await gradeOf(seeded.ann, seeded.writtenId)).toBeNull();

    // And the student sees the new score with no release in between
    const studentCtx = await browser.newContext({ storageState: STUDENT_AUTH });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto(
      `/student/courses/${seeded.courseId}/tests/${seeded.testId}`,
    );
    await expect(
      studentPage
        .locator('[data-slot="badge"]')
        .filter({ hasText: /^100 \/ 100$/ }),
    ).toBeVisible();
    await studentCtx.close();
  });

  test("the box never shows for a title-only edit or for a written question", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto(`/admin/courses/${seeded.courseId}/tests/${seeded.testId}`);

    // When only the title of the choice question changes
    await page
      .locator("#question-1")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Edit question" });
    await dialog.getByLabel("Title", { exact: true }).fill("Pick a letter");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    // Then the confirm has no re-mark box
    const confirm = page.getByRole("alertdialog", {
      name: "Confirm your change",
    });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("checkbox")).toHaveCount(0);
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(dialog).toBeHidden();

    // When the written question's model answer changes
    await page
      .locator("#question-2")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    await dialog.getByLabel("Model answer").fill("Because of the key.");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();

    // Then it asks to confirm without the box either
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("checkbox")).toHaveCount(0);
  });
});
