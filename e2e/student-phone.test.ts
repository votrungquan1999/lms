import fs from "node:fs";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { SchoolService } from "../src/lib/school-service";
import type { StudentDocument } from "../src/lib/student-service";
import { TestStatus } from "../src/lib/test-status-service";
import { hydrated } from "./hydrated";
import {
  enroll,
  expectNoPageOverflow,
  expectNotClipped,
  expectWrapped,
  insertCourse,
  insertGrade,
  insertJoinRequest,
  insertQuestion,
  insertRedoRequest,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

const PASSWORD = "phone-student-password";
const authDir = path.join(__dirname, "../playwright/.auth");
const PHONE = { width: 390, height: 844 };

/** Creates a student through the admin UI and saves their signed-in state. */
async function createStudent(
  browser: Browser,
  username: string,
  name: string,
): Promise<string> {
  const adminCtx = await browser.newContext({
    storageState: path.join(authDir, "admin.json"),
  });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto("/admin/students");
  await adminPage.getByRole("button", { name: "Add Student" }).first().click();
  await adminPage.getByLabel("Full Name").fill(name);
  await adminPage.getByLabel("Username").fill(username);
  await adminPage.getByLabel("Password").fill(PASSWORD);
  await adminPage.getByRole("button", { name: "Create Student" }).click();
  await expect(adminPage.getByText("created successfully")).toBeVisible({
    timeout: 10_000,
  });
  await adminCtx.close();

  const studentCtx = await browser.newContext({ storageState: undefined });
  const studentPage = await studentCtx.newPage();
  await studentPage.goto("/student/login");
  await studentPage.getByLabel("Username").fill(username);
  await studentPage.getByLabel("Password").fill(PASSWORD);
  await studentPage.getByRole("button", { name: "Sign In" }).click();
  await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
  fs.mkdirSync(authDir, { recursive: true });
  const statePath = path.join(authDir, `${username}.json`);
  await studentCtx.storageState({ path: statePath });
  await studentCtx.close();
  return statePath;
}

test.describe("Student phone menu", () => {
  test.describe.configure({ mode: "serial" });

  let soloState = "";
  let pairState = "";
  const SOLO = { username: "phone-solo", name: "[phone] Solo Student" };
  const PAIR = { username: "phone-pair", name: "[phone] Pair Student" };

  test.beforeAll(async ({ browser }) => {
    soloState = await createStudent(browser, SOLO.username, SOLO.name);
    pairState = await createStudent(browser, PAIR.username, PAIR.name);
    // The pair student also belongs to a second school
    await withDb(async (db) => {
      const school = await new SchoolService(db).ensureSchoolBySlug({
        slug: "phone-second",
        name: "Zz phone second school",
        createdBy: "e2e-phone",
      });
      await db
        .collection<StudentDocument>("student")
        .updateOne(
          { username: PAIR.username },
          { $addToSet: { schoolIds: school.id } },
        );
    });
  });

  test("on a phone the top bar folds into a menu button whose sheet holds My courses, Your name and Sign out, and Sign out lands on the sign-in page", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: soloState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");

    // The bar is 56px with a 44px menu button; the desktop name button is gone
    const menuButton = page.getByRole("button", {
      name: `Menu, signed in as ${SOLO.name}`,
    });
    await expect(menuButton).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: /^\[phone\] Solo Student/,
      }),
    ).toHaveCount(0);
    const bar = page
      .getByRole("banner")
      .filter({ has: page.getByRole("link", { name: "STEM Venture" }) });
    expect((await bar.boundingBox())?.height).toBe(56);
    expect((await menuButton.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    // Opening it shows the sheet: who is signed in, and three items of at least 48px
    await hydrated(menuButton);
    await menuButton.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText(`@${SOLO.username}`);
    await expect(sheet.getByText("Switch school")).toHaveCount(0);
    for (const item of [
      sheet.getByRole("link", { name: "My courses" }),
      sheet.getByRole("link", { name: "Your name" }),
      sheet.getByRole("button", { name: "Sign out" }),
    ]) {
      await expect(item).toBeVisible();
      expect((await item.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }

    // Following a link closes the sheet
    await sheet.getByRole("link", { name: "Your name" }).click();
    await page.waitForURL("**/student/profile");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Sign out ends on the student sign-in page
    await hydrated(menuButton);
    await menuButton.click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Sign out" })
      .click();
    await page.waitForURL("**/student/login");

    await context.close();
  });

  test("a two-school student switches school from the sheet and lands on home with the sheet closed", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: pairState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    // Starts away from home so landing there proves the switch redirected
    await page.goto("/student/profile");
    const menuButton = page.getByRole("button", {
      name: `Menu, signed in as ${PAIR.name}`,
    });
    await hydrated(menuButton);
    await menuButton.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("Switch school")).toBeVisible();

    // The sheet lists both schools with the active one marked
    await expect(sheet.locator("[data-school-id]")).toHaveCount(2);
    const other = sheet.locator('[data-school-id][aria-current="false"]');
    const otherName = (await other.innerText()).trim();

    // When the student picks the other school
    await other.click();

    // Then home opens in that school with the sheet closed
    await page.waitForURL("**/student/dashboard");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await hydrated(menuButton);
    await menuButton.click();
    await expect(
      page.getByRole("dialog").locator('[data-school-id][aria-current="true"]'),
    ).toHaveText(otherName);

    await context.close();
  });

  test("a two-school student's sheet has Switch school rows at least 48px tall, stays within the screen, and closes after My courses", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: pairState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    // Starts away from home so landing there proves My courses was followed
    await page.goto("/student/profile");

    // The logo is a tap target a thumb can hit
    const logo = page.getByRole("banner").getByRole("link", {
      name: "STEM Venture",
    });
    expect((await logo.boundingBox())?.height).toBeGreaterThanOrEqual(44);

    const menuButton = page.getByRole("button", {
      name: `Menu, signed in as ${PAIR.name}`,
    });
    await hydrated(menuButton);
    await menuButton.click();
    const sheet = page.getByRole("dialog");

    // Every Switch school row is at least 48px tall
    const rows = sheet.locator("[data-school-id]");
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(48);
    }

    // The sheet never grows past 85% of the screen height
    expect((await sheet.boundingBox())?.height).toBeLessThanOrEqual(
      PHONE.height * 0.85 + 1,
    );

    // Following My courses closes the sheet
    await sheet.getByRole("link", { name: "My courses" }).click();
    await page.waitForURL("**/student/dashboard");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await context.close();
  });

  test("on a desktop the menu button is hidden and the name button shows", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: pairState,
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");

    await expect(
      page.getByRole("button", { name: /^Menu, signed in as/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("banner").getByRole("button", { name: PAIR.name }),
    ).toBeVisible();

    await context.close();
  });
});

/** Roles a finger taps; the top bar is checked with the menu sheet. */
const TARGET_ROLES = ["link", "button", "searchbox", "textbox"] as const;

/**
 * Every visible link, button and text box in the page body (not the top bar,
 * not the dev-tools overlay), with its accessible name and height.
 */
async function bodyTargets(page: Page) {
  const found: { name: string; height: number }[] = [];
  for (const role of TARGET_ROLES) {
    for (const target of await page.getByRole(role).all()) {
      if (!(await target.isVisible())) continue;
      const inBody = await target.evaluate(
        (el) =>
          !el.closest("header") && !(el.getRootNode() instanceof ShadowRoot),
      );
      if (!inBody) continue;
      const box = await target.boundingBox();
      const name =
        (await target.getAttribute("aria-label")) ??
        ((await target.innerText()) || role);
      found.push({ name: name.trim().slice(0, 40), height: box?.height ?? 0 });
    }
  }
  return found;
}

/** Fails naming every target shorter than 44px. */
async function expectTouchTargets(page: Page) {
  const targets = await bodyTargets(page);
  expect(targets.length).toBeGreaterThan(0);
  expect(targets.filter((t) => t.height < 44)).toEqual([]);
}

/**
 * No row, card or notice lets its text run past its own edges or get cut off;
 * text truncated on purpose (ending in "…") and hidden copies are skipped.
 */
async function expectTextInsideCards(page: Page) {
  const escaped = await page.evaluate(() => {
    const out: string[] = [];
    for (const card of document.querySelectorAll("li, output")) {
      const box = card.getBoundingClientRect();
      for (const el of card.querySelectorAll("*")) {
        if (!el.textContent?.trim() || el.children.length > 0) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const outside = r.right > box.right + 1 || r.left < box.left - 1;
        const cut =
          el.scrollWidth > el.clientWidth + 1 &&
          getComputedStyle(el).textOverflow !== "ellipsis";
        if (outside || cut) out.push(el.textContent.trim().slice(0, 40));
      }
    }
    return out;
  });
  expect(escaped).toEqual([]);
}

test.describe("Student phone layouts", () => {
  test.describe.configure({ mode: "serial" });

  const FULL = { username: "phone-full", name: "[phone] Full Student" };
  const EMPTY = { username: "phone-empty", name: "[phone] Empty Student" };
  const LONG_TITLE = `[phone] ${"averylongunbrokentesttitletoken".repeat(6)}`;
  const LONG_COURSE = `[phone] ${"averylongunbrokencoursetitletoken".repeat(6)}`;
  const LONG_RESULT =
    "[phone] Result 2 – Kiểm tra một tiết: Hàm số bậc hai và bất phương trình bậc hai";
  let fullState = "";
  let emptyState = "";
  let courseId = "";
  let emptyCourseId = "";

  test.beforeAll(async ({ browser }) => {
    fullState = await createStudent(browser, FULL.username, FULL.name);
    emptyState = await createStudent(browser, EMPTY.username, EMPTY.name);
    await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: FULL.username });
      if (!student) throw new Error("Student not found after UI creation");
      courseId = await insertCourse(db, {
        title: LONG_COURSE,
        materials: [
          {
            key: "materials/phone-worksheet.pdf",
            contentType: "application/pdf",
            fileName: "[phone] Worksheet.pdf",
            size: 1000,
            order: 0,
            uploadedAt: new Date(),
          },
        ],
      });
      const secondCourse = await insertCourse(db, { title: "[phone] Math" });
      emptyCourseId = secondCourse;
      await enroll(db, { courseId, studentId: student.id });
      await enroll(db, { courseId: secondCourse, studentId: student.id });
      const day = 24 * 60 * 60 * 1000;
      let age = 0;
      const newTest = async (
        title: string,
        overrides: Parameters<typeof insertTest>[2] = {},
      ) => {
        const testId = await insertTest(db, courseId, {
          title,
          createdAt: new Date(Date.now() - ++age * 60_000),
          ...overrides,
        });
        const questionId = await insertQuestion(db, testId);
        return { testId, questionId };
      };

      // Seven tests to do, one with a long unbroken title
      await newTest(LONG_TITLE);
      for (let i = 0; i < 6; i++) await newTest(`[phone] To do ${i}`);

      // Four released results, the newest under an open redo
      for (let i = 0; i < 4; i++) {
        const { testId, questionId } = await newTest(
          i === 2 ? LONG_RESULT : `[phone] Result ${i}`,
        );
        const submittedAt = new Date(Date.now() - (i + 2) * day);
        await insertSubmission(db, {
          testId,
          studentId: student.id,
          submittedAt,
        });
        await insertGrade(db, {
          testId,
          questionId,
          studentId: student.id,
          score: 1,
          gradedAt: new Date(Date.now() - (i + 1) * day),
        });
        // The first two results are under an open redo, so a compact row carries the amber word too
        if (i <= 1) {
          await insertRedoRequest(db, {
            testId,
            studentId: student.id,
            held: { submittedAt, status: TestStatus.Graded, score: 1 },
          });
        }
      }

      // Two handed in with grades held back
      for (let i = 0; i < 2; i++) {
        const { testId } = await newTest(`[phone] Waiting ${i}`, {
          showGradeAfterSubmit: false,
        });
        await insertSubmission(db, { testId, studentId: student.id });
      }

      // A pending request for a course the student is not in
      const otherCourse = await insertCourse(db, { title: "[phone] Robotics" });
      await insertJoinRequest(db, {
        courseId: otherCourse,
        studentId: student.id,
        schoolId: (await db.collection("course").findOne({ id: otherCourse }))
          ?.schoolId,
      });
    });
  });

  test("on a phone the home stacks into one column with every tap target at least 44px tall and nothing running past its card", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    await expect(
      page.getByRole("heading", { name: "Recent results" }),
    ).toBeVisible();
    await expect(page.getByRole("status")).toContainText("[phone] Robotics");

    await expectNoPageOverflow(page);
    await expectTextInsideCards(page);
    await expectTouchTargets(page);

    // Show all rows too, since the extra rows are targets as well
    await page.getByRole("button", { name: /^Show all/ }).click();
    await expectNoPageOverflow(page);
    await expectTouchTargets(page);

    await context.close();
  });

  test("on a phone Recent results shows the newest result large, the others as compact rows, and a full-width See all row below them", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    const section = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Recent results" }) });
    const results = section.getByRole("link").filter({ hasText: "/ 100" });
    await expect(results).toHaveCount(3);

    // The newest result ends in its own "See your result" bar
    await expect(results.first().getByText("See your result")).toBeVisible();

    // The others are compact rows: the score sits beside the title, not above or below it
    for (const index of [1, 2]) {
      const row = results.nth(index);
      const title = await row
        .getByText(`[phone] Result ${index}`)
        .boundingBox();
      const score = await row.getByText("/ 100").boundingBox();
      if (!title || !score) throw new Error("Result row text not laid out");
      expect(score.y).toBeLessThan(title.y + title.height);
      expect(title.y).toBeLessThan(score.y + score.height);
    }

    // A compact row under an open redo keeps its amber word inside the row
    const redoRow = results.nth(1);
    const word = await redoRow.getByText("Redo requested").boundingBox();
    const redoBox = await redoRow.boundingBox();
    if (!word || !redoBox) throw new Error("Redo row not laid out");
    expect(word.x).toBeGreaterThanOrEqual(redoBox.x - 1);
    expect(word.x + word.width).toBeLessThanOrEqual(
      redoBox.x + redoBox.width + 1,
    );
    expect(word.y + word.height).toBeLessThanOrEqual(
      redoBox.y + redoBox.height + 1,
    );
    await expectNoPageOverflow(page);

    // See all is a full-width 48px row under the last result
    const seeAll = section.getByRole("link", { name: "See all 4 results ›" });
    await expect(seeAll).toBeVisible();
    const last = await results.nth(2).boundingBox();
    const row = await seeAll.boundingBox();
    if (!last || !row) throw new Error("Recent results not laid out");
    expect(row.y).toBeGreaterThanOrEqual(last.y + last.height - 1);
    expect(row.height).toBeGreaterThanOrEqual(48);
    expect(row.width).toBeGreaterThanOrEqual(last.width - 1);

    await context.close();
  });

  test("on a phone each To do row shows its whole title beside its button, with the course and status under them", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    const toDo = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: /^To do/ }) });

    // An amber redo word and a long unbroken title both leave the title whole; a plain To do row has no status word
    for (const [title, action, status] of [
      ["[phone] Result 0", "Continue", "Redo requested"],
      [LONG_TITLE, "Start", null],
    ] as const) {
      const row = toDo
        .getByRole("listitem")
        .filter({ hasText: title })
        .filter({ has: page.getByRole("link", { name: action }) });
      const titleText = row.getByText(title, { exact: true });
      await expectNotClipped(titleText);
      const titleBox = await titleText.boundingBox();
      const button = await row
        .getByRole("link", { name: action })
        .boundingBox();
      const meta = await row.getByText(/ · 1 question$/).boundingBox();
      if (!titleBox || !button || !meta)
        throw new Error("To do row not laid out");
      // The button sits on the title's line; the course line and status run under both
      expect(button.y).toBeLessThan(titleBox.y + titleBox.height);
      expect(meta.y).toBeGreaterThanOrEqual(button.y + button.height - 1);
      if (status === null) {
        await expect(row.getByText("To do", { exact: true })).toHaveCount(0);
      } else {
        const word = await row.getByText(status, { exact: true }).boundingBox();
        if (!word) throw new Error("To do row status not laid out");
        expect(word.y).toBeGreaterThanOrEqual(meta.y + meta.height - 1);
      }
    }

    await context.close();
  });

  test("on a phone a waiting row shows its whole title over the course", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    const row = page.getByRole("link", { name: /\[phone\] Waiting 0/ });

    await expectNotClipped(row.getByText("[phone] Waiting 0", { exact: true }));

    await context.close();
  });

  test("on a phone Recent results shows a long test name whole", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    const title = page.getByText(LONG_RESULT, { exact: true });

    await expectNotClipped(title);
    await expectWrapped(title);

    await context.close();
  });

  test("on a phone All results gives each test name its own full line over its score", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/results");
    const row = page.getByRole("listitem").filter({ hasText: LONG_RESULT });
    const title = row.getByText(LONG_RESULT, { exact: true });

    await expectNotClipped(title);
    await expectWrapped(title);
    const titleBox = await title.boundingBox();
    const score = await row.getByText("/ 100").boundingBox();
    if (!titleBox || !score) throw new Error("Result row not laid out");
    expect(score.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
    await expectNoPageOverflow(page);
    await expectTextInsideCards(page);

    await context.close();
  });

  test("on a desktop the same home keeps result cards side by side and each To do row on one line, with no sideways scroll", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    await expect(
      page.getByRole("heading", { name: "Recent results" }),
    ).toBeVisible();

    await expectNoPageOverflow(page);
    await expectTextInsideCards(page);

    // Three result cards in one row, each holding its own "See result ›"
    const cards = page.getByRole("link").filter({ hasText: "See result ›" });
    await expect(cards).toHaveCount(3);
    const boxes = await Promise.all(
      [0, 1, 2].map((i) => cards.nth(i).boundingBox()),
    );
    for (const [i, card] of boxes.entries()) {
      if (!card) throw new Error("Result card not laid out");
      expect(card.y).toBeCloseTo(boxes[0]?.y ?? 0, 0);
      const link = await cards.nth(i).getByText("See result ›").boundingBox();
      if (!link) throw new Error("See result not laid out");
      expect(link.x + link.width).toBeLessThanOrEqual(card.x + card.width);
    }

    // A plain To do row reads title then button on one line, with no status word between them
    const row = page
      .getByRole("listitem")
      .filter({ hasText: "[phone] To do 0" })
      .filter({ has: page.getByRole("link", { name: "Start" }) });
    const title = await row.getByText("[phone] To do 0").boundingBox();
    const button = await row.getByRole("link", { name: "Start" }).boundingBox();
    if (!title || !button) throw new Error("To do row not laid out");
    await expect(row.getByText("To do", { exact: true })).toHaveCount(0);
    expect(title.x + title.width).toBeLessThanOrEqual(button.x);
    expect(button.y).toBeLessThan(title.y + title.height);

    await context.close();
  });

  test("on a phone the join notice fits on a home with no courses and a pending request", async ({
    browser,
  }) => {
    await withDb(async (db) => {
      const student = await db
        .collection<StudentDocument>("student")
        .findOne({ username: EMPTY.username });
      if (!student) throw new Error("Student not found after UI creation");
      const course = await insertCourse(db, { title: LONG_COURSE });
      await insertJoinRequest(db, {
        courseId: course,
        studentId: student.id,
        schoolId: (await db.collection("course").findOne({ id: course }))
          ?.schoolId,
      });
    });
    const context = await browser.newContext({
      storageState: emptyState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto("/student/dashboard");
    await expect(page.getByText(/^Join request pending/)).toBeVisible();
    await expect(page.getByText("You're not in any course yet")).toHaveCount(0);
    // The long course name presses on the notice, so the check below has teeth
    await expectWrapped(page.getByText(/^Join request pending/));

    await expectNoPageOverflow(page);
    await expectTextInsideCards(page);

    await context.close();
  });

  test("on a phone the course page has a My courses back link instead of the breadcrumb, and every tap target is at least 44px tall", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto(`/student/courses/${courseId}`);
    await expect(page.getByRole("region", { name: /All tests/ })).toBeVisible();

    const back = page.getByRole("link", { name: /My courses/ });
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute("href", "/student/dashboard");
    await expect(
      page.getByRole("navigation", { name: "breadcrumb" }),
    ).toBeHidden();

    // With no column header, a row with no score shows no bare dash
    const toDoRow = page
      .getByRole("region", { name: /All tests/ })
      .getByRole("listitem")
      .filter({ hasText: "[phone] To do 0" });
    await expect(toDoRow.getByRole("link", { name: "Start" })).toBeVisible();
    await expect(toDoRow.getByText("—", { exact: true })).toBeHidden();

    // Material downloads are tap targets too
    await expect(
      page.getByRole("link", { name: "[phone] Worksheet.pdf" }),
    ).toBeVisible();

    await expectNoPageOverflow(page);
    await expectTextInsideCards(page);
    await expectTouchTargets(page);

    await context.close();
  });

  test("on a phone a course with no tests offers a Back to My courses button a thumb can hit", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: fullState,
      viewport: PHONE,
    });
    const page = await context.newPage();
    await page.goto(`/student/courses/${emptyCourseId}`);
    await expect(page.getByText("No tests yet")).toBeVisible();

    const back = page.getByRole("link", { name: "Back to My courses" });
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute("href", "/student/dashboard");
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await expectNoPageOverflow(page);
    await expectTouchTargets(page);

    await context.close();
  });
});
