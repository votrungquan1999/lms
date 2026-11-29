/**
 * Feature: Needs Redo Flow
 *
 * As an admin
 * I want to request a student to redo a test
 * So that the student sees a clear prompt to resubmit their answers
 *
 * Self-contained — creates its own course, test, and student.
 * Each step navigates fresh (same pattern as lms-flow.test.ts).
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { addWrittenQuestion } from "./add-question-dialog";
import { hydrated } from "./hydrated";

const STUDENT_USERNAME = "redo-student";
const STUDENT_PASSWORD = "redo-student-password";
const STUDENT_NAME = "Redo Student";
const COURSE_TITLE = "Redo Flow Course";
const TEST_TITLE = "Redo Flow Test";
// Regex for clicking the test card link (its accessible name includes summary text)
const TEST_TITLE_RE = /Redo Flow Test/;

const authDir = path.join(__dirname, "../playwright/.auth");

test.describe("Redo Flow", () => {
  test.describe.configure({ mode: "serial" });

  // ─── Setup ─────────────────────────────────────────────────────────────────

  test("setup: admin creates a student account", async ({ page }) => {
    await page.goto("/admin/students");
    await page.getByRole("button", { name: "Add Student" }).first().click();
    await page.getByLabel("Full Name").fill(STUDENT_NAME);
    await page.getByLabel("Username").fill(STUDENT_USERNAME);
    await page.getByLabel("Password").fill(STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Create Student" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });
  });

  test("setup: admin creates a course", async ({ page }) => {
    await page.goto("/admin/courses");
    await page.getByRole("button", { name: "New course" }).first().click();
    await page.getByLabel("Course Title").fill(COURSE_TITLE);
    await page.getByLabel("Description").fill("For redo flow testing");
    await page.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });
  });

  test("setup: admin enrolls the student in the course", async ({ page }) => {
    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await expect(
      page.getByRole("heading", { name: COURSE_TITLE }),
    ).toBeVisible();

    await page

      .getByRole("navigation", { name: "Course sections" })

      .getByRole("link", { name: "Students" })

      .click();

    await page.getByRole("button", { name: "Add students" }).click();
    await page.getByText(`@${STUDENT_USERNAME}`).click();
    await page.getByRole("button", { name: "Confirm Enrollments" }).click();
    await expect(page.getByText("updated")).toBeVisible({ timeout: 10000 });
  });

  test("setup: admin creates a test and adds a question", async ({ page }) => {
    // Create the test
    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await expect(
      page.getByRole("heading", { name: COURSE_TITLE }),
    ).toBeVisible();

    await page.getByRole("button", { name: "New test" }).click();
    await page.getByLabel("Test title").fill(TEST_TITLE);
    await page.getByLabel("Description").fill("Used for redo flow e2e");
    await page.getByRole("button", { name: "Create test" }).click();
    await expect(page).toHaveURL(/\/tests\/[^/]+$/, { timeout: 30_000 });

    // Navigate fresh into the test (clicking the card link by role to avoid strict-mode issues)
    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await expect(
      page.getByRole("heading", { name: COURSE_TITLE }),
    ).toBeVisible();
    await page
      .getByRole("region", { name: "All tests" })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(page.getByRole("heading", { name: TEST_TITLE })).toBeVisible({
      timeout: 10000,
    });

    // Add a free-text question
    await addWrittenQuestion(page, { title: "Describe recursion" });
  });

  test("setup: student authenticates and saves auth state", async ({
    browser,
  }) => {
    // storageState: undefined avoids inheriting the project's admin session
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    await page.goto("/student/login");
    await page.getByLabel("Username").fill(STUDENT_USERNAME);
    await page.getByLabel("Password").fill(STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/student/dashboard", { timeout: 10000 });

    fs.mkdirSync(authDir, { recursive: true });
    await context.storageState({
      path: path.join(authDir, "redo-student.json"),
    });

    await context.close();
  });

  test("setup: student answers and submits the test", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: path.join(authDir, "redo-student.json"),
    });
    const page = await context.newPage();

    await page.goto("/student/dashboard");
    // Card links on student dashboard include extra text — use regex to match.
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByRole("link", { name: /Redo Flow Course/ }).click();
    // The To do card repeats a test still to do, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(page.getByRole("heading", { name: TEST_TITLE })).toBeVisible({
      timeout: 10000,
    });

    await page
      .getByPlaceholder("Type your answer here...")
      .fill("A function that calls itself.");
    await page.getByRole("button", { name: "Submit Answer" }).click();
    await expect(page.getByRole("button", { name: "Edit Answer" })).toBeVisible(
      { timeout: 10000 },
    );

    await page.getByRole("button", { name: "Submit Test for Grading" }).click();
    await expect(
      page.getByRole("heading", { name: "Submit test for grading?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirm Submission" }).click();
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10000 });

    await context.close();
  });

  // ─── Scenario 1: Admin sees Request redo in More ───────────────────────────

  test("admin sees a 'Request redo…' item in More for the student on the grading page", async ({
    page,
  }) => {
    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await page
      .getByRole("region", { name: "All tests" })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(
      page.getByRole("navigation", { name: "Test sections" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /^Grade/ }).click();
    await expect(
      page.getByRole("heading", { name: `Grade: ${TEST_TITLE}` }),
    ).toBeVisible({ timeout: 10000 });

    const more = page.getByRole("button", { name: /^More/ });
    await hydrated(more);
    await more.click();
    await expect(
      page.getByRole("menuitem", { name: "Request redo…" }),
    ).toBeVisible();
  });

  // ─── Scenario 2: Admin confirms a redo request ────────────────────────────

  test("admin can request a redo after the confirm dialog — she is listed under Redo requested", async ({
    page,
  }) => {
    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await page
      .getByRole("region", { name: "All tests" })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(
      page.getByRole("navigation", { name: "Test sections" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /^Grade/ }).click();
    await expect(
      page.getByRole("heading", { name: `Grade: ${TEST_TITLE}` }),
    ).toBeVisible({ timeout: 10000 });

    const more = page.getByRole("button", { name: /^More/ });
    await hydrated(more);
    await more.click();
    await page.getByRole("menuitem", { name: "Request redo…" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Request redo" })
      .click();

    await page.getByRole("button", { name: "Student picker" }).click();
    await expect(page.getByText("Redo requested · 1")).toBeVisible({
      timeout: 10000,
    });
  });

  // ─── Scenario 3: Student sees the redo notice ────────────────────────

  test("student sees the redo notice after admin requested a redo", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: path.join(authDir, "redo-student.json"),
    });
    const page = await context.newPage();

    await page.goto("/student/dashboard");
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByRole("link", { name: /Redo Flow Course/ }).click();
    // The To do card repeats a test under a redo, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(page.getByRole("heading", { name: TEST_TITLE })).toBeVisible({
      timeout: 10000,
    });

    await expect(
      page.getByRole("heading", {
        name: "Your teacher asked you to redo this test",
      }),
    ).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Requested on \d{1,2} \w{3}\./)).toBeVisible();

    await context.close();
  });

  // ─── Scenario 4: Request persists after page reload ───────────────────────

  test("grading page still shows the redo as open after a page reload", async ({
    page,
  }) => {
    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await page
      .getByRole("region", { name: "All tests" })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(
      page.getByRole("navigation", { name: "Test sections" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /^Grade/ }).click();
    await expect(
      page.getByRole("heading", { name: `Grade: ${TEST_TITLE}` }),
    ).toBeVisible({ timeout: 10000 });

    await page.getByRole("button", { name: "Student picker" }).click();
    await expect(page.getByText("Redo requested · 1")).toBeVisible({
      timeout: 10000,
    });
  });

  // ─── Scenario 5: Student can re-answer and resubmit after redo ─────────────

  test("student can re-answer and resubmit the test after a redo request", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: path.join(authDir, "redo-student.json"),
    });
    const page = await context.newPage();

    await page.goto("/student/dashboard");
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByRole("link", { name: /Redo Flow Course/ }).click();
    // The To do card repeats a test under a redo, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();
    await expect(page.getByRole("heading", { name: TEST_TITLE })).toBeVisible({
      timeout: 10000,
    });

    // The redo notice should be visible
    await expect(
      page.getByRole("heading", {
        name: "Your teacher asked you to redo this test",
      }),
    ).toBeVisible({ timeout: 10000 });

    // Answer forms should be re-enabled despite previous submission
    // The form shows in read-only mode with "Edit Answer" — click it to unlock
    await page.getByRole("button", { name: "Edit Answer" }).click();
    await page
      .getByPlaceholder("Type your answer here...")
      .fill("Recursion is when a function calls itself with a base case.");
    await page.getByRole("button", { name: "Submit Answer" }).click();
    await expect(page.getByRole("button", { name: "Edit Answer" })).toBeVisible(
      { timeout: 10000 },
    );

    // Submit the test again
    await page.getByRole("button", { name: "Submit Test for Grading" }).click();
    await expect(
      page.getByRole("heading", { name: "Submit test for grading?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirm Submission" }).click();
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10000 });

    // After resubmission, the redo notice should be gone
    await expect(
      page.getByRole("heading", {
        name: "Your teacher asked you to redo this test",
      }),
    ).not.toBeVisible();

    await context.close();
  });
});
