/**
 * Feature: teacher pages on a phone
 *
 * At 390 px a row of text and buttons drops its buttons under the text, so
 * long Vietnamese names stay readable and no page scrolls sideways.
 */
import path from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { ADMIN_EMAIL } from "./admin-account";
import { hydrated } from "./hydrated";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  enroll,
  expectNoPageOverflow,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertJoinRequest,
  insertPool,
  insertPoolQuestion,
  insertQuestion,
  insertStudent,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

const PHONE = { width: 390, height: 844 };
const TEST_TITLE =
  "Kiểm tra một tiết – Hàm số bậc hai và bất phương trình bậc hai";
const LONG_NAME = "Công Tằng Tôn Nữ Thị Phương Khánh Quỳnh";
const NAME = "Nguyễn Thị Phương Thảo";
/** Narrower than this and a Vietnamese name breaks after every word. */
const READABLE_WIDTH = 150;

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Element is not on screen");
  return box;
}

/** The control starts under the text, not beside it. */
async function expectBelow(control: Locator, text: Locator) {
  const textBox = await boxOf(text);
  expect((await boxOf(control)).y).toBeGreaterThanOrEqual(
    textBox.y + textBox.height,
  );
}

/** Nothing cuts the control off at the screen's right edge. */
async function expectOnScreen(control: Locator) {
  const box = await boxOf(control);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
}

test.describe("Teacher pages on a phone", () => {
  let own: OwnSchool;
  let page: Page;
  let ids: {
    courseId: string;
    testId: string;
    gradedTestId: string;
    studentId: string;
    poolId: string;
    poolName: string;
  };

  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "teacher-phone");
    const schoolId = own.schoolId;
    ids = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, {
        title: "Toán 10A1 – Học kỳ II (2026–2027)",
        schoolId,
      });
      const newTest = (title: string) =>
        insertTest(db, courseId, {
          title,
          schoolId,
          showGradeAfterSubmit: false,
        });
      const testId = await newTest(TEST_TITLE);
      const gradedTestId = await newTest("Kiểm tra 15 phút");
      const student = (name: string) =>
        insertStudent(db, { name, schoolIds: [schoolId] });

      const studentId = await student(NAME);
      const longId = await student(LONG_NAME);
      const questionIds: string[] = [];
      for (let order = 1; order <= 8; order++) {
        questionIds.push(await insertQuestion(db, testId, { order }));
      }
      for (const id of [studentId, longId]) {
        await enroll(db, { courseId, studentId: id });
        await insertAnswer(db, {
          testId,
          questionId: questionIds[0],
          studentId: id,
          answer: { type: "free_text", text: "x = 2" },
        });
        await insertSubmission(db, { testId, studentId: id });
      }

      const gradedQuestion = await insertQuestion(db, gradedTestId);
      const pair = {
        testId: gradedTestId,
        questionId: gradedQuestion,
        studentId,
      };
      await insertAnswer(db, {
        ...pair,
        answer: { type: "free_text", text: "x = 2" },
      });
      await insertSubmission(db, { testId: gradedTestId, studentId });
      await insertGrade(db, pair);

      await insertJoinRequest(db, {
        courseId,
        schoolId,
        studentId: await student("Phạm Thị Phương Quỳnh"),
      });

      const poolName = `Hình học toạ độ trong mặt phẳng Oxy ${crypto.randomUUID().slice(0, 8)}`;
      const poolId = await insertPool(db, { name: poolName, schoolId });
      await insertPoolQuestion(db, poolId, {
        title: "Tìm giá trị lớn nhất của hàm số",
        order: 1,
        schoolId,
      });
      return { courseId, testId, gradedTestId, studentId, poolId, poolName };
    });
    page = await own.context.newPage();
    await page.setViewportSize(PHONE);
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  test("To grade puts a test's buttons under its text", async () => {
    await page.goto("/admin/grading");
    const row = page.getByTestId(`hub-test-card-${ids.testId}`);
    await expectBelow(
      row.getByRole("link", { name: "Continue grading" }),
      row.getByText(/left to grade/),
    );
    await expectNoPageOverflow(page);
  });

  test("Students keeps every header button on the screen", async () => {
    await page.goto("/admin/students");
    await expectNoPageOverflow(page);
    for (const name of [
      "Import from file",
      "Add existing student",
      "Add student",
    ]) {
      await expectOnScreen(page.getByRole("button", { name }).first());
    }
  });

  test("Join requests puts Approve and Reject under the student, on its own page and in the course", async () => {
    for (const path of [
      "/admin/join-requests",
      `/admin/courses/${ids.courseId}/students`,
    ]) {
      await page.goto(path);
      const row = page.locator('[data-testid^="join-request-row-"]');
      await expectBelow(
        row.getByRole("button", { name: /^Approve/ }),
        row.getByText("Phạm Thị Phương Quỳnh"),
      );
    }
  });

  test("From question bank leaves room for a pool's name", async () => {
    await page.goto(
      `/admin/courses/${ids.courseId}/tests/${ids.testId}/from-bank`,
    );
    const row = page
      .getByTestId("compose-pool-row")
      .filter({ hasText: ids.poolName });
    const name = row.getByText(ids.poolName);
    expect((await boxOf(name)).width).toBeGreaterThan(READABLE_WIDTH);
    await expectBelow(row.getByText("1 question"), name);
    await expectOnScreen(row.getByRole("spinbutton"));
  });

  test("User roles puts the role and its button under the account", async () => {
    await page.goto("/admin/user-roles");
    const row = page
      .locator('[data-testid^="user-role-row-"]')
      .filter({ hasText: ADMIN_EMAIL });
    const button = row.getByRole("button", { name: /^Revoke admin/ });
    await expectBelow(button, row.getByText(ADMIN_EMAIL));
    await expectOnScreen(button);
    await expectOnScreen(row.getByText(/^Admin · /));
  });

  test("a school's page puts Remove under the admin's name", async () => {
    await page.goto(`/admin/schools/${own.schoolId}`);
    const row = page
      .locator('[data-testid^="school-admin-row-"]')
      .filter({ hasText: ADMIN_EMAIL });
    await expectBelow(
      row.getByRole("button", { name: "Remove from this school" }),
      row.getByText(ADMIN_EMAIL),
    );
  });

  test("a question bank pool puts a question's controls under its title", async () => {
    await page.goto(`/admin/pools/${ids.poolId}`);
    const title = page.getByText(/^Question 1: Tìm giá trị lớn nhất/);
    await expectBelow(
      page.getByRole("button", { name: "Edit" }).first(),
      title,
    );
  });

  test("a question bank pool's Add question form fits the screen", async () => {
    await page.goto(`/admin/pools/${ids.poolId}`);
    await page.getByRole("link", { name: "Add question" }).click();
    const card = page.locator("#add-q");
    const submit = card.getByRole("button", { name: "Add question" });
    await submit.scrollIntoViewIfNeeded();
    // The pinned question strip names the pool while the form is on screen
    await expect(page.getByRole("link", { name: "Back to top" })).toBeVisible();
    await expectNoPageOverflow(page);
    // The form's frame cuts off what sticks out, so the button must end inside the card's 16 px padding
    const cardBox = await boxOf(card);
    const submitBox = await boxOf(submit);
    expect(submitBox.x + submitBox.width).toBeLessThanOrEqual(
      cardBox.x + cardBox.width - 16,
    );
    expect(
      (await boxOf(card.getByLabel("Question title"))).width,
    ).toBeGreaterThan(READABLE_WIDTH);
  });

  test("Import with AI puts a drafted question's controls under its title", async () => {
    await page.goto(
      `/admin/courses/${ids.courseId}/tests/${ids.testId}/import-ai`,
    );
    const file = page.getByLabel(/document/i);
    await hydrated(file);
    await file.setInputFiles(path.join(__dirname, "fixtures", "pictures.docx"));
    const edit = page.getByRole("button", { name: "Edit" }).first();
    await expect(edit).toBeVisible({ timeout: 20_000 });
    await expectBelow(edit, page.getByText(/^Question \d+: /).first());
    await expectNoPageOverflow(page);
  });

  test("Submissions leaves room for the name beside Release and Review", async () => {
    await page.goto(
      `/admin/courses/${ids.courseId}/tests/${ids.gradedTestId}/submissions`,
    );
    const row = page.getByTestId(`submission-row-${ids.studentId}`);
    await expect(
      row.getByRole("button", { name: /^Release grade to/ }),
    ).toBeVisible();
    expect(
      (await boxOf(row.getByText(NAME, { exact: true }))).width,
    ).toBeGreaterThan(READABLE_WIDTH);
  });

  test("a scrolled Questions tab with a long test title does not scroll sideways", async () => {
    await page.goto(`/admin/courses/${ids.courseId}/tests/${ids.testId}`);
    const backToTop = page.getByRole("link", { name: "Back to top" });
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(backToTop).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expectOnScreen(backToTop);
    await expectNoPageOverflow(page);
  });

  test("with Feedback open while grading, the score box still shows three digits", async () => {
    await page.goto(`/admin/grading/${ids.testId}?studentId=${ids.studentId}`);
    const panel = page.getByTestId("grade-card");
    const feedback = panel.getByRole("button", { name: "Feedback" });
    await hydrated(feedback);
    await feedback.click();
    const score = panel.getByLabel("Score (0–100):");
    await expect(
      panel.getByRole("button", { name: "100", exact: true }),
    ).toBeVisible();
    expect((await boxOf(score)).width).toBeGreaterThanOrEqual(80);
    await expectOnScreen(
      panel.getByRole("button", { name: "100", exact: true }),
    );
  });

  test("the student picker shows the whole name and cuts the @username first", async () => {
    await page.goto(`/admin/grading/${ids.testId}?studentId=${ids.studentId}`);
    const picker = page.getByRole("button", { name: "Student picker" });
    await hydrated(picker);
    await picker.click();
    for (const name of [NAME, LONG_NAME]) {
      const shown = page
        .getByRole("menuitem", { name: new RegExp(name) })
        .getByText(name, { exact: true });
      await expect(shown).toBeVisible();
      expect(
        await shown.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }

    // The longest name stays inside the screen once its student is open
    await page.getByRole("menuitem", { name: new RegExp(LONG_NAME) }).click();
    const opened = picker.getByText(LONG_NAME, { exact: true });
    await expect(opened).toBeVisible();
    expect(
      await opened.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await expectNoPageOverflow(page);
  });

  test("the top bar names the school beside the menu button", async () => {
    await page.goto("/admin/courses");
    const bar = page.locator('[data-slot="sidebar-inset"] > header');
    await expect(bar.getByText(own.name)).toBeVisible();
    await expectNoPageOverflow(page);
  });
});
