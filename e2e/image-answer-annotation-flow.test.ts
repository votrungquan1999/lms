/**
 * Feature: Image-answer questions + grader annotation (E2E)
 *
 * A student uploads a photo of handwritten work as their answer; a grader views
 * the photo, draws a stroke and types a text mark over it, and saves with Save & next; once the grade is revealed
 * the student sees the grader's annotation on their photo.
 *
 * Self-contained — creates its own student and course via the UI and seeds
 * the test with its image-answer question.
 *
 * NOTE on S3: the browser→S3 presigned PUT is intercepted with `page.route`
 * (returns 200) so uploads succeed without a live bucket. The server-side
 * presign still requires the `dev:e2e` server to have S3 credentials; skip this
 * spec in environments without them. The grader's freehand draw is simulated
 * with mouse down/move/up over the "Drawing surface" SVG.
 */
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { insertQuestion, insertTest, withDb } from "./seed";
import { submitWholeTest } from "./submit-whole-test";

const STUDENT_NAME = "Annotation Student";
const STUDENT_USERNAME = "annotation-student";
const STUDENT_PASSWORD = "annotation-student-password";
const COURSE_TITLE = "Annotation E2E Course";
const COURSE_TITLE_RE = /Annotation E2E Course/;
const TEST_TITLE = "Annotation E2E Test";
const TEST_TITLE_RE = /Annotation E2E Test/;

const authDir = path.join(__dirname, "../playwright/.auth");
const photoPath = path.join(__dirname, "fixtures", "test-answer.png");

/** Routes every S3 presigned PUT to a 200 so uploads succeed without a bucket. */
async function mockS3Put(page: import("@playwright/test").Page) {
  await page.route(
    (url) => url.href.includes("s3") || url.href.includes("amazonaws"),
    (route) =>
      route.request().method() === "PUT"
        ? route.fulfill({ status: 200, body: "" })
        : route.continue(),
  );
}

test.describe("Image-answer + annotation flow", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(() => {
    // A tiny 1x1 PNG so setInputFiles has a real image file to send.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64",
    );
    fs.mkdirSync(path.dirname(photoPath), { recursive: true });
    fs.writeFileSync(photoPath, png);
  });

  test("setup: admin creates student, course and enrollment, and an image-answer test is seeded", async ({
    page,
  }) => {
    await page.goto("/admin/students");
    await page.getByRole("button", { name: "Add Student" }).first().click();
    await page.getByLabel("Full Name").fill(STUDENT_NAME);
    await page.getByLabel("Username").fill(STUDENT_USERNAME);
    await page.getByLabel("Password").fill(STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Create Student" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });

    await page.goto("/admin/courses");
    await page.getByRole("button", { name: "New course" }).first().click();
    await page.getByLabel("Course Title").fill(COURSE_TITLE);
    await page.getByLabel("Description").fill("For annotation e2e");
    await page.getByRole("button", { name: "Create Course" }).click();
    await expect(page.getByText("created successfully")).toBeVisible({
      timeout: 10000,
    });

    await page.goto("/admin/courses");
    await page.getByText(COURSE_TITLE).click();
    await page
      .getByRole("navigation", { name: "Course sections" })
      .getByRole("link", { name: "Students" })
      .click();
    await page.getByRole("button", { name: "Add students" }).click();
    await page.getByText(`@${STUDENT_USERNAME}`).click();
    await page.getByRole("button", { name: "Add 1 student" }).click();
    await expect(page.getByText("Added 1 student.")).toBeVisible({
      timeout: 10000,
    });
    // The dialog stays open after adding (shows the success message inline) —
    // close it before continuing on the same page, or it blocks "New test".
    await page.getByRole("button", { name: "Close" }).click();

    // Seed the test with its image-answer question
    await withDb(async (db) => {
      const course = await db
        .collection("course")
        .findOne({ title: COURSE_TITLE });
      if (!course) throw new Error(`${COURSE_TITLE} was not created`);
      const testId = await insertTest(db, course.id, {
        title: TEST_TITLE,
        description: "For annotation e2e",
      });
      await insertQuestion(db, testId, {
        title: "Solve the integral",
        type: "image_answer",
        order: 1,
      });
    });
  });

  test("student uploads a photo answer", async ({ browser }) => {
    // storageState: undefined avoids inheriting the project's admin session
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();
    await mockS3Put(page);

    await page.goto("/student/login");
    await page.getByLabel("Username").fill(STUDENT_USERNAME);
    await page.getByLabel("Password").fill(STUDENT_PASSWORD);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/student/dashboard", { timeout: 10000 });
    fs.mkdirSync(authDir, { recursive: true });
    await context.storageState({
      path: path.join(authDir, "annotation-student.json"),
    });

    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByRole("link", { name: COURSE_TITLE_RE }).click();
    // The To do card repeats the test, so open it from All tests
    await page
      .getByRole("region", { name: /All tests/ })
      .getByRole("link", { name: TEST_TITLE_RE })
      .click();

    // The camera picker is for phone widths only and asks for the back camera.
    const takePhoto = page.locator("label", { hasText: "Take photo" });
    await expect(takePhoto).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(takePhoto).toBeVisible();
    await expect(takePhoto.locator("input")).toHaveAttribute(
      "capture",
      "environment",
    );
    await page.setViewportSize({ width: 1280, height: 720 });

    // Upload a photo and submit. On success `AnswerForm` flips straight to its
    // read-only view in the same render, so the transient success message
    // never actually mounts — assert the settled state instead ("Edit
    // Answer"), the same signal every other answer-submit test in this suite
    // uses.
    await page.getByLabel("Choose photo").setInputFiles(photoPath);
    await page.getByRole("button", { name: "Save answer" }).click();
    await expect(page.getByRole("button", { name: "Edit Answer" })).toBeVisible(
      { timeout: 10000 },
    );

    // Finalize the test itself — answering the question alone leaves the test
    // in a state where the grader can't reveal a grade to the student. Every
    // other flow in this suite does this same finalize step after answering.
    await submitWholeTest(page);
    await expect(
      page.getByRole("heading", { name: "Your test is submitted" }),
    ).toBeVisible({ timeout: 10000 });

    await context.close();
  });

  test("grader annotates the photo and releases the grade", async ({
    page,
  }) => {
    await mockS3Put(page);
    await page.goto("/admin/grading");
    await page
      .locator('[data-testid^="hub-test-card-"]', { hasText: TEST_TITLE_RE })
      .getByRole("link", { name: "Continue grading" })
      .click();

    // The student's submitted photo is shown in the grading pane
    await expect(page.getByLabel("Drawing surface").first()).toBeVisible({
      timeout: 10000,
    });

    // Draw a freehand stroke over the photo
    const surface = page.getByLabel("Drawing surface").first();
    const box = await surface.boundingBox();
    if (!box) throw new Error("drawing surface has no bounding box");
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6);
    await page.mouse.up();

    // Type a text mark on the photo with the Text tool
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.7);
    const textMark = page.getByRole("textbox", { name: "Text mark" });
    await textMark.fill("check this step");
    await textMark.press("Enter");

    // Marks save together with the grade: Save & next is the only save.
    await page.getByLabel("Score").first().fill("80");
    await page.getByRole("button", { name: /^Save & (next|finish)/ }).click();
    await expect(
      page.getByRole("link", { name: /^Q\d+ graded$/ }).first(),
    ).toBeVisible({ timeout: 10000 });
  });

  test("student sees the grader's annotation once revealed", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: path.join(authDir, "annotation-student.json"),
    });
    const page = await context.newPage();
    await mockS3Put(page);

    await page.goto("/student/dashboard");
    // Scoped to the "My courses" section — the To do rows repeat the course title,
    // which is otherwise a strict-mode violation.
    const myCourses = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "My courses" }) });
    await myCourses.getByRole("link", { name: COURSE_TITLE_RE }).click();
    await page.getByRole("link", { name: TEST_TITLE_RE }).click();

    // The graded view shows the student's photo with the grader's stroke over it
    await expect(page.locator("svg polyline").first()).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByText("check this step")).toBeVisible();

    // The marks sit at the fractions of the photo where the grader put them, whatever size it is shown at
    const measure = () =>
      page.evaluate(() => {
        const img = document.querySelector("img[alt='Your submitted work']");
        const stroke = img?.parentElement?.querySelector("polyline");
        const text = [...document.querySelectorAll("span")].find(
          (el) => el.textContent === "check this step",
        );
        if (!img || !stroke || !text) throw new Error("marks or photo missing");
        const photo = img.getBoundingClientRect();
        const strokeBox = stroke.getBoundingClientRect();
        const textBox = text.getBoundingClientRect();
        return {
          photoWidth: photo.width,
          strokeLeft: (strokeBox.left - photo.left) / photo.width,
          strokeWidth: strokeBox.width / photo.width,
          lineWidth:
            Number.parseFloat(getComputedStyle(stroke).strokeWidth) /
            photo.width,
          textLeft: (textBox.left - photo.left) / photo.width,
          textTop: (textBox.top - photo.top) / photo.height,
          textSize:
            Number.parseFloat(getComputedStyle(text).fontSize) / photo.width,
        };
      });
    const onDesktop = await measure();
    // On a phone the same photo shows much smaller, so a fixed-pixel line or text would change its share
    await page.setViewportSize({ width: 390, height: 844 });
    const onPhone = await measure();
    expect(onPhone.photoWidth).toBeLessThan(onDesktop.photoWidth * 0.8);
    for (const measured of [onDesktop, onPhone]) {
      expect(measured.strokeLeft).toBeCloseTo(0.2, 1);
      expect(measured.strokeWidth).toBeCloseTo(0.4, 1);
      expect(measured.lineWidth).toBeCloseTo(0.003, 3);
      expect(measured.textLeft).toBeCloseTo(0.3, 1);
      expect(measured.textTop).toBeCloseTo(0.7, 1);
      expect(measured.textSize).toBeCloseTo(0.03, 2);
    }
    expect(onPhone.lineWidth / onDesktop.lineWidth).toBeGreaterThan(0.9);
    expect(onPhone.lineWidth / onDesktop.lineWidth).toBeLessThan(1.1);

    await context.close();
  });
});
