import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { MongoClient } from "mongodb";
import { E2E_MONGODB_URI } from "./mongodb-uri";
import { insertQuestion, insertTest, withDb } from "./seed";
import { submitWholeTest } from "./submit-whole-test";

// ─── Shared constants ────────────────────────────────────────────────────────

// Must follow playwright.config.ts's E2E_PORT, or this spec would drive a
// different server than the one the suite started.
const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? "3001"}`;
// Seeds the database the suite's server reads; a fixed name wrote to another one under E2E_DB_NAME.
const MONGODB_URI = E2E_MONGODB_URI;
const authDir = path.join(__dirname, "../playwright/.auth");

// ─── Scenario A: Delayed grade reveal ────────────────────────────────────────
// Tests the full flow: teacher creates test with delayed release, student
// submits, sees "waiting", teacher releases grades, student sees score.

test.describe("MC Edge Cases — Delayed grade reveal", () => {
  test.describe.configure({ mode: "serial" });

  const STUDENT_NAME = "EC Delayed Student";
  const STUDENT_USERNAME = "ec-delayed-student";
  const STUDENT_PASSWORD = "ec-delayed-password";
  const EC_STUDENT_AUTH = path.join(authDir, "ec-delayed-student.json");

  // ── Step 0: Admin creates test with delayed grade release ─────────────────

  test("admin has a course with a test whose grades are held back", async ({
    page,
  }) => {
    // Given: admin creates a course for this scenario
    await page.goto("/admin/courses");
    await page.getByRole("button", { name: "New course" }).first().click();
    await page.getByLabel("Course Title").fill("EC Delayed Course");
    await page
      .getByLabel("Description")
      .fill("Edge case delayed release course");
    await page.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press("Escape");

    // And: a test whose grades are held back until the admin releases them
    await withDb(async (db) => {
      const course = await db
        .collection("course")
        .findOne({ title: "EC Delayed Course" });
      if (!course) throw new Error("EC Delayed Course was not created");
      const testId = await insertTest(db, course.id, {
        title: "EC Delayed Test",
        showGradeAfterSubmit: false,
      });
      await insertQuestion(db, testId, {
        title: "EC Q1: Capital of France",
        content: "What is the capital of France?",
        type: "single_select",
        order: 1,
        options: [
          { id: "ec-q1-berlin", text: "Berlin", isCorrect: false },
          { id: "ec-q1-paris", text: "Paris", isCorrect: true },
        ],
        mcGradingStrategy: "all_or_nothing",
      });
    });
  });

  // ── Setup: Admin creates the student for this scenario ───────────────────

  test("admin creates student for delayed reveal scenario", async ({
    page,
  }) => {
    await page.goto("/admin/students");
    await page.getByRole("button", { name: "Add Student" }).first().click();
    await page.getByLabel("Full Name").fill(STUDENT_NAME);
    await page.getByLabel("Username").fill(STUDENT_USERNAME);
    await page.getByLabel("Password").fill(STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Create Student" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press("Escape");
  });

  test("student authenticates for delayed reveal scenario", async ({
    browser,
  }) => {
    // storageState: undefined avoids inheriting the project's admin session
    const ctx = await browser.newContext({ storageState: undefined });
    const studentPage = await ctx.newPage();
    await studentPage.goto(`${BASE_URL}/student/login`);
    await studentPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await studentPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
    fs.mkdirSync(authDir, { recursive: true });
    await ctx.storageState({ path: EC_STUDENT_AUTH });
    await ctx.close();
  });

  test("admin enrolls student in EC delayed course", async ({ page }) => {
    await page.goto("/admin/courses");
    await page.getByText("EC Delayed Course").click();
    await page
      .getByRole("navigation", { name: "Course sections" })
      .getByRole("link", { name: "Students" })
      .click();
    await page.getByRole("button", { name: "Add students" }).click();
    await page.getByText(`@${STUDENT_USERNAME}`).click();
    await page.getByRole("button", { name: "Add 1 student" }).click();
    await expect(page.getByText("Added 1 student.")).toBeVisible({
      timeout: 10_000,
    });
  });

  test("student answers and submits EC Delayed Test", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: EC_STUDENT_AUTH });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/student/dashboard`);
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByText("EC Delayed Course").click();
    // The home lists the same test title, so wait for the course page first
    await expect(
      page.getByRole("heading", { name: "EC Delayed Course" }),
    ).toBeVisible();
    // The To do card repeats a test still to do, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: "EC Delayed Test" })
      .click();

    const q1Card = page
      .locator("div[data-slot='card']")
      .filter({ hasText: "EC Q1: Capital of France" });
    await q1Card.getByLabel("Paris").check();
    await q1Card.getByRole("button", { name: "Save answer" }).click();
    await expect(
      q1Card.getByRole("button", { name: "Edit Answer" }),
    ).toBeVisible({ timeout: 10_000 });

    await submitWholeTest(page);
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10_000 });
    await ctx.close();
  });

  // ── Step 2: Student still sees "waiting" (grades hidden) ─────────────────

  test("student sees 'waiting' message while grades are hidden", async ({
    browser,
  }) => {
    // Given: the test is submitted, showGradeAfterSubmit=false → grades hidden
    const ctx = await browser.newContext({ storageState: EC_STUDENT_AUTH });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/student/dashboard`);
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByText("EC Delayed Course").click();
    // The home lists the same test title, so wait for the course page first
    await expect(
      page.getByRole("heading", { name: "EC Delayed Course" }),
    ).toBeVisible();
    // The To do card repeats a test still to do, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: "EC Delayed Test" })
      .click();

    // Then: still sees "Your test is submitted" (no score visible)
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10_000 });
    await ctx.close();
  });

  // ── Step 1 + Step 2b: Admin releases grades, student sees score ──────────

  test("admin releases grades from Release ▾", async ({ page }) => {
    // Given: admin is on the grading page for EC Delayed Test
    await page.goto("/admin/courses");
    await page.getByText("EC Delayed Course").click();
    await page
      .getByRole("region", { name: "All tests" })
      .getByText("EC Delayed Test")
      .click();
    await expect(
      page.getByRole("navigation", { name: "Test sections" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /^Grade/ }).click();
    await expect(
      page.getByRole("heading", { name: "Grade: EC Delayed Test" }),
    ).toBeVisible();

    // When: admin opens Release ▾ and picks "Release grades…" and confirms (offered for delayed-release tests)
    await page.getByRole("button", { name: /^Release .+▾$/ }).click();
    await page.getByRole("menuitem", { name: /Release grades…/ }).click();
    await page
      .getByRole("dialog", { name: "Release grades · EC Delayed Test" })
      .getByRole("button", { name: "Release" })
      .click();

    // Then: the chip reads Grades released, which shows only once the release has landed and the page re-rendered.
    await expect(page.getByTestId("release-state")).toHaveText(
      "Grades released",
      {
        timeout: 10_000,
      },
    );
  });

  test("student sees score after admin releases grades", async ({
    browser,
  }) => {
    // Given: grades were just released
    const ctx = await browser.newContext({ storageState: EC_STUDENT_AUTH });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/student/dashboard`);
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByText("EC Delayed Course").click();
    // The home lists the same test title, so wait for the course page first
    await expect(
      page.getByRole("heading", { name: "EC Delayed Course" }),
    ).toBeVisible();
    // The To do card repeats a test still to do, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: "EC Delayed Test" })
      .click();

    // Then: student now sees the score (100 for correct MC answer)
    await expect(
      page
        .getByRole("navigation", { name: "Question navigator" })
        .getByText("100", { exact: true }),
    ).toBeVisible({
      timeout: 10_000,
    });
    await ctx.close();
  });
});

// ─── Scenario B: Partial correct multi-select ─────────────────────────────────
// Student selects 1 of 2 correct options on a partial-scoring multi-select.
// Expected score: 50/100 (1/2 correct, no wrong selections).

test.describe("MC Edge Cases — Partial correct multi-select", () => {
  const STUDENT_USERNAME = "ec-partial-student";
  const STUDENT_PASSWORD = "ec-partial-password";
  const EC_PARTIAL_AUTH = path.join(authDir, "ec-partial-student.json");

  // IDs we'll need to cross-reference between seed data and auth
  let courseId: string;
  let testId: string;
  let questionId: string;
  let optionAId: string; // correct
  let optionBId: string; // correct
  // optionCId is wrong — we won't select it

  test.beforeAll(async ({ browser }) => {
    const adminAuthPath = path.join(authDir, "admin.json");

    // ── 1. Create student via admin UI using admin auth state ─────────────────
    const adminCtx = await browser.newContext({ storageState: adminAuthPath });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${BASE_URL}/admin/students`);
    await adminPage
      .getByRole("button", { name: "Add Student" })
      .first()
      .click();
    await adminPage.getByLabel("Full Name").fill("EC Partial Student");
    await adminPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await adminPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await adminPage.getByRole("button", { name: "Create Student" }).click();
    await adminPage
      .getByText("created successfully")
      .waitFor({ timeout: 10_000 });
    await adminCtx.close();

    // ── 2. Save student auth state by logging in via the student login form ───
    // storageState: undefined avoids inheriting the project's admin session
    const studentCtx = await browser.newContext({ storageState: undefined });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto(`${BASE_URL}/student/login`);
    await studentPage.getByLabel("Username").fill(STUDENT_USERNAME);
    await studentPage.getByLabel("Password").fill(STUDENT_PASSWORD);
    await studentPage.getByRole("button", { name: "Sign In" }).click();
    await studentPage.waitForURL("**/student/dashboard", { timeout: 10_000 });
    fs.mkdirSync(authDir, { recursive: true });
    await studentCtx.storageState({ path: EC_PARTIAL_AUTH });
    await studentCtx.close();

    // ── 3. Seed course, enrollment, test, question, answer, submission via MongoDB
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    const db = client.db();

    // Get student id from DB
    const studentDoc = await db
      .collection("student")
      .findOne({ username: STUDENT_USERNAME });
    if (!studentDoc) throw new Error("Student not found after UI creation");
    const studentId = studentDoc.id as string;

    // Raw inserts below bypass CourseService/TestService, so the school
    // isn't stamped automatically — look it up by the e2e setup's slug.
    const school = await db.collection("school").findOne({ slug: "e2e" });
    if (!school) throw new Error('No "e2e" school — auth.setup.ts creates it.');
    const schoolId = school.id as string;

    courseId = crypto.randomUUID();
    testId = crypto.randomUUID();
    questionId = crypto.randomUUID();
    optionAId = crypto.randomUUID();
    optionBId = crypto.randomUUID();
    const optionCId = crypto.randomUUID();
    const now = new Date();

    await db.collection("course").insertOne({
      id: courseId,
      title: "EC Partial Course",
      description: "Partial score edge case course",
      createdAt: now,
      createdBy: "seed",
      updatedAt: null,
      updatedBy: null,
      schoolId,
    });

    await db.collection("enrollment").insertOne({
      id: crypto.randomUUID(),
      courseId,
      studentId,
      enrolledAt: now,
      enrolledBy: "seed",
    });

    await db.collection("test").insertOne({
      id: testId,
      courseId,
      title: "EC Partial Test",
      description: "Partial scoring test",
      showCorrectAnswerAfterSubmit: true,
      showGradeAfterSubmit: true,
      correctAnswersReleasedAt: null,
      gradesReleasedAt: null,
      createdAt: now,
      createdBy: "seed",
      updatedAt: null,
      updatedBy: null,
      schoolId,
    });

    // Multi-select question: optionA + optionB correct, optionC wrong
    // mcGradingStrategy: partial → score = (correct_selected/total_correct)*100 - (wrong/total_correct)*100
    await db.collection("question").insertOne({
      id: questionId,
      testId,
      title: "EC Q: Pick the planets",
      content: "Which are planets? Select all correct.",
      order: 1,
      type: "multi_select",
      options: [
        { id: optionAId, text: "Earth", isCorrect: true },
        { id: optionBId, text: "Mars", isCorrect: true },
        { id: optionCId, text: "Sun", isCorrect: false },
      ],
      mcGradingStrategy: "partial",
      weight: 1,
      createdAt: now,
      createdBy: "seed",
      updatedAt: null,
      updatedBy: null,
    });

    // Student selects only optionA (1 of 2 correct, no wrong) → 50/100
    await db.collection("answer").insertOne({
      id: crypto.randomUUID(),
      testId,
      questionId,
      studentId,
      answer: { type: "mc", selectedIds: [optionAId] },
      submittedAt: now,
    });

    // Mark test as submitted → triggers auto-grade in the domain, but since
    // we seed directly we also insert the grade and submission manually.
    await db.collection("test_submission").insertOne({
      id: crypto.randomUUID(),
      testId,
      studentId,
      submittedAt: now,
    });

    // Insert the auto-grade: 1 correct out of 2, no wrong → 50/100
    await db.collection("grade").insertOne({
      id: crypto.randomUUID(),
      testId,
      questionId,
      studentId,
      score: 50,
      feedback: "",
      solution: null,
      gradedAt: now,
      gradedBy: "system",
      updatedAt: null,
      updatedBy: null,
    });

    await client.close();
  });

  // ── Step 3: Student sees partial score ───────────────────────────────────

  test("student sees partial score for partially-correct multi-select answer", async ({
    browser,
  }) => {
    // Given: student is logged in and visits the seeded partially-answered test
    const ctx = await browser.newContext({ storageState: EC_PARTIAL_AUTH });
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/student/dashboard`);

    // When: student navigates to the partially-answered test.
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByText("EC Partial Course").click();
    // The home lists the same test title, so wait for the course page first
    await expect(
      page.getByRole("heading", { name: "EC Partial Course" }),
    ).toBeVisible();
    // The To do card repeats a test still to do, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: "EC Partial Test" })
      .click();

    // Then: sees their partial score — 50/100 (1 of 2 correct, no wrong selections)
    await expect(
      page
        .getByRole("navigation", { name: "Question navigator" })
        .getByText("50", { exact: true }),
    ).toBeVisible({
      timeout: 10_000,
    });

    // And the per-question grade also shows 50/100
    await expect(
      page.locator('[data-slot="badge"]').filter({ hasText: /^50 \/ 100$/ }),
    ).toBeVisible();

    await ctx.close();
  });
});
