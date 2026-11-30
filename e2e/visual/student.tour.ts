/**
 * Visual-QA tour: the student side — dashboard, course detail, and the whole
 * test-taking screen from first open through submission.
 *
 * Two rules shape the ordering:
 *   1. Submitting is one-way, so `seed-test-visible` is never written to. Every
 *      "before you submit" state is captured there with client-only input
 *      (typing, ticking a radio, opening the confirm dialog) — nothing reaches
 *      the database, so the state is identical on the first run and the tenth.
 *   2. The states that need real writes (saved answer, all-answered confirm,
 *      submitted) run against a scratch test this tour creates and deletes on
 *      every run, so they are reproducible too.
 *
 * `seed-test-hidden` is the one seeded row this tour mutates: submitting it is
 * idempotent — once submitted it stays submitted and re-renders identically.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { chooseAddQuestionItem } from "../add-question-dialog";
import {
  enroll,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertSubmission,
  insertTest,
  withDb,
} from "../seed";
import {
  isPhone,
  openSubmitCheck,
  submitEntryPoint,
  submitWholeTest,
} from "../submit-whole-test";
import { prepareVisualPage, snap } from "./snap";

const ADMIN_STATE = "playwright/.auth/admin.json";
const STUDENT_STATE = "playwright/.auth/student.json";

const COURSE_ID = "seed-course-fundamentals";
const VISIBLE_TEST_ID = "seed-test-visible";
const HIDDEN_TEST_ID = "seed-test-hidden";
const VISIBLE_TEST_TITLE = "Sandbox: All visibility ON";
const HIDDEN_TEST_TITLE = "Sandbox: All visibility OFF";
const ADMIN_COURSE_URL = `/admin/courses/${COURSE_ID}`;

const DRILL_TITLE = "[student] Timed drill";
const DRILL_DESCRIPTION =
  "Scratch timed test owned by the student visual tour — safe to delete.";
/**
 * Long enough that the deadline (server clock + this) still lands past the
 * frozen browser clock (today's date at the configured time of day), so the
 * countdown renders a live value instead of a flat 00:00. The number it shows is
 * (deadline − frozen clock), not a real remaining time — see states/student.md.
 */
const DRILL_MINUTES = 1500;

/** Long name with spaces — wraps, so it stresses line-height and box growth. */
const LONG_ANSWER =
  "Độ phức tạp O(n) có nghĩa là thời gian chạy của thuật toán tăng tuyến tính theo kích thước dữ liệu đầu vào. " +
  "Nếu dữ liệu tăng gấp đôi thì thời gian chạy cũng tăng xấp xỉ gấp đôi, bởi vì thuật toán phải duyệt qua từng phần tử đúng một lần. " +
  "Ví dụ điển hình là việc tìm giá trị lớn nhất trong một mảng chưa sắp xếp: ta phải so sánh lần lượt tất cả các phần tử. " +
  "Ngược lại, O(1) nghĩa là thời gian chạy không phụ thuộc vào kích thước dữ liệu, còn O(log n) thì mỗi bước loại bỏ được một nửa không gian tìm kiếm.";
/**
 * Pasted address: one unbroken token, the classic layout breaker. No hyphen and
 * no slash anywhere in it — those give the browser a break opportunity, which
 * is exactly what this input must not offer.
 */
const UNBROKEN =
  "nguyenthiphuongthao.khoahoccoban2026.decuongchitiethocphan.baitapchuong1va2va3.tailieuthamkhaonangcao@student.university.education.vietnam.edu.vn";
/** What the scratch test gets saved and submitted with: long prose + the unbroken token. */
const DRILL_ANSWER = `${LONG_ANSWER}\n\nTài liệu tham khảo: ${UNBROKEN}`;

const SHELL_SOURCES = [
  "src/app/student/(dashboard)/layout.tsx",
  "src/app/student/(dashboard)/student-top-bar.tsx",
  "src/app/student/(dashboard)/student-top-bar.ui.tsx",
  "src/app/student/(dashboard)/_ui/page-header.ui.tsx",
];
const DASHBOARD_SOURCES = [
  "src/app/student/(dashboard)/dashboard/page.tsx",
  "src/app/student/(dashboard)/dashboard/course-card.ui.tsx",
  "src/app/student/(dashboard)/dashboard/home-empty.ui.tsx",
  "src/app/student/(dashboard)/dashboard/to-do-list.tsx",
  "src/app/student/(dashboard)/dashboard/to-do-row.ui.tsx",
  ...SHELL_SOURCES,
];
const RESULTS_SOURCES = [
  "src/app/student/(dashboard)/results/page.tsx",
  "src/app/student/(dashboard)/results/result-row.ui.tsx",
  ...SHELL_SOURCES,
];
const COURSE_SOURCES = [
  "src/app/student/(dashboard)/courses/[courseId]/page.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/test-row.ui.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/course-to-do.ui.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/course-tests-table.tsx",
  "src/app/student/(dashboard)/_ui/status-badge.ui.tsx",
  ...SHELL_SOURCES,
];
const TEST_PAGE_SOURCES = [
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/page.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/test-questions-section.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/answer-form.tsx",
  "src/components/markdown-content.tsx",
  ...SHELL_SOURCES,
];
const SUBMIT_SOURCES = [
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/submit-test-button.tsx",
  ...TEST_PAGE_SOURCES,
];
const SUBMITTED_SOURCES = [
  "src/components/mc-answer-chips.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/submitted-notice.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/result-navigator.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/result-navigator.ui.tsx",
  ...TEST_PAGE_SOURCES,
];
const TIMED_SOURCES = [
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/start-test-gate.tsx",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/redo-notice.tsx",
  "src/app/student/(dashboard)/_ui/timed-tag.ui.tsx",
  "src/lib/question-type-words.ts",
  "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/countdown.state.tsx",
  ...TEST_PAGE_SOURCES,
];

/** Set when the scratch test is created; every later test re-uses it. */
let drillTestId = "";

test.use({ storageState: STUDENT_STATE });
// Shared rows and a one-way submit: a failure must stop the rest, not run them
// against half-built state.
test.describe.configure({ mode: "serial" });

// Must run before any page.goto(): a clock frozen after load shows nonsense timers.
test.beforeEach(async ({ page }) => {
  await prepareVisualPage(page, { nearRealDate: true });
});

/**
 * Waits until React has hydrated this element. Before that, clicking a form
 * button posts the form natively and throws away everything typed into it —
 * on a dev server that is a coin flip, not a rare race.
 */
async function hydrated(locator: Locator): Promise<Locator> {
  await expect
    .poll(
      () =>
        locator.evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith("__reactFiber$")),
        ),
      { timeout: 30000 },
    )
    .toBe(true);
  return locator;
}

/** The scratch test's row on the admin course page. */
function drillLink(page: Page) {
  return page.getByRole("link", { name: DRILL_TITLE });
}

/** Soft-deletes every scratch test left by an earlier run. */
async function deleteDrillTests(page: Page): Promise<void> {
  await page.goto(ADMIN_COURSE_URL);
  while ((await drillLink(page).count()) > 0) {
    await drillLink(page).first().click();
    await expect(
      page.getByRole("heading", { name: DRILL_TITLE, level: 1 }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Test sections" })
      .getByRole("link", { name: "Settings" })
      .click();
    await hydrated(page.getByRole("button", { name: "Delete test…" }));
    await page.getByRole("button", { name: "Delete test…" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(async () => {
      await page.goto(ADMIN_COURSE_URL);
      expect(await drillLink(page).count()).toBe(0);
    }).toPass({ timeout: 20000 });
  }
}

/** The student's answer form for one question type on the test page. */
function freeTextForm(page: Page) {
  return page.locator('form:has(textarea[name="answer"])');
}
function singleSelectForm(page: Page) {
  return page.locator('form:has(input[type="radio"])');
}
function multiSelectForm(page: Page) {
  return page.locator('form:has(input[type="checkbox"])');
}

// ── Reset: the scratch test must be gone before the clean captures ───────────

test.describe("student setup: reset", () => {
  test.use({ storageState: ADMIN_STATE });

  test("student: clear the scratch test from earlier runs", async ({
    page,
  }) => {
    await deleteDrillTests(page);
  });
});

// ── The seeded, never-written-to states ─────────────────────────────────────

test("student: dashboard with one enrolled course", async ({ page }) => {
  await page.goto("/student/dashboard");
  const myCourses = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "My courses" }) });
  await expect(myCourses.getByText("Sandbox: Fundamentals")).toBeVisible();
  await snap(page, "student/dashboard-one-course", {
    sources: DASHBOARD_SOURCES,
  });
});

test("student: the home of a student in no course", async ({ page }) => {
  // The seeded student is enrolled, so this test removes the enrolments for the snap and puts them back
  let removed: Record<string, unknown>[] = [];
  await withDb(async (db) => {
    const student = await db
      .collection("student")
      .findOne({ username: "visual-student" });
    if (!student) throw new Error("Visual student missing");
    removed = await db
      .collection("enrollment")
      .find({ studentId: student.id as string })
      .toArray();
    await db
      .collection("enrollment")
      .deleteMany({ studentId: student.id as string });
  });
  try {
    await page.goto("/student/dashboard");
    await expect(page.getByText("You're not in any course yet")).toBeVisible();
    await snap(page, "student/home-empty", { sources: DASHBOARD_SOURCES });
    await page.setViewportSize({ width: 390, height: 844 });
    await snap(page, "student/phone-home-empty", {
      sources: DASHBOARD_SOURCES,
    });
  } finally {
    await withDb(async (db) => {
      if (removed.length > 0) {
        await db.collection("enrollment").insertMany(removed);
      }
    });
  }
});

test("student: the home on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/student/dashboard");
  await expect(page.getByText("Sandbox: Fundamentals").first()).toBeVisible();
  await snap(page, "student/phone-home", { sources: DASHBOARD_SOURCES });
});

test("student: name menu open in the top bar", async ({ page }) => {
  await page.goto("/student/dashboard");
  const nameButton = page
    .getByRole("banner")
    .getByRole("button", { name: /Nguyen Thi Phuong Thao/ });
  await hydrated(nameButton);
  await nameButton.click();
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await snap(page, "student/name-menu-open", { sources: SHELL_SOURCES });
});

test("student: phone menu sheet open", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/student/dashboard");
  const menuButton = page.getByRole("button", { name: /^Menu, signed in as/ });
  await hydrated(menuButton);
  await menuButton.click();
  await expect(page.getByRole("dialog")).toContainText("Sign out");
  await snap(page, "student/phone-menu-sheet", { sources: SHELL_SOURCES });
});

test("student: the Your name page", async ({ page }) => {
  await page.goto("/student/profile");
  await expect(
    page.getByRole("heading", { name: "Your name", level: 1 }),
  ).toBeVisible();
  await snap(page, "student/profile", {
    sources: [
      "src/app/student/(dashboard)/profile/page.tsx",
      "src/app/student/(dashboard)/profile/profile-form.tsx",
      ...SHELL_SOURCES,
    ],
  });
});

/** Titles and scores of the released results the All results snap lists, newest release last. */
const RELEASED_RESULTS = [
  { title: "[results] Number patterns quiz", score: 84 },
  { title: "[results] Sep 13 Test", score: 82 },
  { title: "[results] Motors and gears check", score: 76 },
  { title: "[results] Sep 27 Test", score: 91 },
] as const;

test("student: All results lists every released result", async ({ page }) => {
  const day = 24 * 60 * 60 * 1000;
  const testIds: string[] = [];
  // The student has no released results in the seeded data, so this test adds four and removes them after the snap
  await withDb(async (db) => {
    const student = await db
      .collection("student")
      .findOne({ username: "visual-student" });
    const course = await db.collection("course").findOne({ id: COURSE_ID });
    if (!student || !course)
      throw new Error("Visual student or course missing");
    for (const [index, result] of RELEASED_RESULTS.entries()) {
      // Each result opened one day after the one before it
      const releasedAt = new Date(
        Date.now() - (RELEASED_RESULTS.length - index) * day,
      );
      const testId = await insertTest(db, COURSE_ID, {
        title: result.title,
        showGradeAfterSubmit: false,
        gradesReleasedAt: releasedAt,
        schoolId: course.schoolId as string,
      });
      testIds.push(testId);
      const questionId = await insertQuestion(db, testId, {
        title: "Question",
      });
      await insertSubmission(db, {
        testId,
        studentId: student.id as string,
        submittedAt: new Date(releasedAt.getTime() - 2 * 60 * 60 * 1000),
      });
      await insertGrade(db, {
        testId,
        questionId,
        studentId: student.id as string,
        score: result.score,
        gradedAt: new Date(releasedAt.getTime() - 60 * 60 * 1000),
      });
    }
  });
  try {
    await page.goto("/student/results");
    await expect(
      page.getByRole("heading", { name: "All results", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText(RELEASED_RESULTS[3].title)).toBeVisible();
    await snap(page, "student/results", { sources: RESULTS_SOURCES });
  } finally {
    await withDb(async (db) => {
      for (const collection of ["grade", "test_submission", "question"]) {
        await db
          .collection(collection)
          .deleteMany({ testId: { $in: testIds } });
      }
      await db.collection("test").deleteMany({ id: { $in: testIds } });
    });
  }
});

test("student: course detail listing its tests", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}`);
  await expect(
    page.getByRole("heading", { name: "Sandbox: Fundamentals", level: 1 }),
  ).toBeVisible();
  // A test still to do shows in To do and in All tests, so look in All tests
  const allTests = page.getByRole("region", { name: /All tests/ });
  await expect(allTests.getByText(VISIBLE_TEST_TITLE)).toBeVisible();
  await expect(allTests.getByText(HIDDEN_TEST_TITLE)).toBeVisible();
  await snap(page, "student/course-tests-list", { sources: COURSE_SOURCES });
});

test("student: course detail on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/student/courses/${COURSE_ID}`);
  await expect(page.getByRole("link", { name: "‹ My courses" })).toBeVisible();
  await snap(page, "student/phone-course-tests-list", {
    sources: COURSE_SOURCES,
  });
});

test("student: a course with no tests says so", async ({ page }) => {
  // The seeded student has no empty course, so this test adds one and removes it after the snap
  let courseId = "";
  await withDb(async (db) => {
    const student = await db
      .collection("student")
      .findOne({ username: "visual-student" });
    const sandbox = await db.collection("course").findOne({ id: COURSE_ID });
    if (!student || !sandbox)
      throw new Error("Visual student or course missing");
    courseId = await insertCourse(db, {
      title: "[student] Robotics Club",
      schoolId: sandbox.schoolId as string,
    });
    await enroll(db, { courseId, studentId: student.id as string });
  });
  try {
    await page.goto(`/student/courses/${courseId}`);
    await expect(page.getByText("No tests yet")).toBeVisible();
    await snap(page, "student/course-empty", { sources: COURSE_SOURCES });
  } finally {
    await withDb(async (db) => {
      await db.collection("enrollment").deleteMany({ courseId });
      await db.collection("course").deleteOne({ id: courseId });
    });
  }
});

test("student: test on first open, nothing answered", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${VISIBLE_TEST_ID}`);
  await expect(
    page.getByRole("heading", { name: VISIBLE_TEST_TITLE, level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("0 / 3 answered")).toBeVisible();
  await snap(page, "student/test-not-started", { sources: TEST_PAGE_SOURCES });
});

test("student: a long answer typed into the free-text box", async ({
  page,
}) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${VISIBLE_TEST_ID}`);
  const textarea = page.getByPlaceholder("Type your answer here...");
  await hydrated(textarea);
  await textarea.fill(`${LONG_ANSWER}\n\n${UNBROKEN}`);
  await expect(textarea).not.toHaveValue("");
  await snap(page, "student/free-text-long-typed", {
    sources: TEST_PAGE_SOURCES,
  });
});

test("student: options ticked on both MC questions", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${VISIBLE_TEST_ID}`);
  const radios = page.getByRole("radio");
  const checkboxes = page.getByRole("checkbox");
  await hydrated(radios.nth(1));
  await radios.nth(1).check();
  await checkboxes.nth(0).check();
  await checkboxes.nth(1).check();
  await expect(radios.nth(1)).toBeChecked();
  await expect(checkboxes.nth(1)).toBeChecked();
  await snap(page, "student/mc-options-selected", {
    sources: TEST_PAGE_SOURCES,
  });
});

test("student: submit confirm with nothing answered", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${VISIBLE_TEST_ID}`);
  await hydrated(submitEntryPoint(page));
  const dialog = await openSubmitCheck(page);
  await expect(
    dialog.getByText(
      isPhone(page)
        ? "You've answered 0 out of 3 questions."
        : "You answered 0 of 3 questions.",
    ),
  ).toBeVisible();
  await snap(page, "student/submit-confirm-unanswered", {
    sources: SUBMIT_SOURCES,
  });
});

// ── The scratch timed test: the states that need real writes ────────────────

test.describe("student setup: scratch timed test", () => {
  test.use({ storageState: ADMIN_STATE });

  test("student: admin creates the timed drill", async ({ page }) => {
    await page.goto(ADMIN_COURSE_URL);
    await hydrated(page.getByRole("button", { name: "New test" }));
    await page.getByRole("button", { name: "New test" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Test title").fill(DRILL_TITLE);
    await dialog.getByLabel("Description").fill(DRILL_DESCRIPTION);
    await dialog.getByRole("button", { name: "Create test" }).click();
    await expect(page).toHaveURL(/\/tests\/[^/]+$/, { timeout: 30_000 });

    await expect(async () => {
      await page.goto(ADMIN_COURSE_URL);
      expect(await drillLink(page).count()).toBe(1);
    }).toPass({ timeout: 20000 });

    const href = await drillLink(page).first().getAttribute("href");
    drillTestId = href?.split("/").pop() ?? "";
    expect(drillTestId).not.toBe("");

    await page.goto(`${ADMIN_COURSE_URL}/tests/${drillTestId}`);
    await chooseAddQuestionItem(page, "Write one");
    const questionDialog = page.getByRole("dialog", { name: "New question" });
    await questionDialog
      .getByLabel("Title", { exact: true })
      .fill("Q1: Giải thích độ phức tạp O(n)");
    await questionDialog
      .getByLabel("Question text (Markdown)")
      .fill("Viết 2-3 câu giải thích O(n) nghĩa là gì.");
    await questionDialog
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(questionDialog).toBeHidden({ timeout: 20000 });
    await expect(
      page.getByText("Question 1: Q1: Giải thích độ phức tạp O(n)"),
    ).toBeVisible();

    await page
      .getByRole("navigation", { name: "Test sections" })
      .getByRole("link", { name: "Settings" })
      .click();
    await page.getByLabel("Time limit in minutes").fill(String(DRILL_MINUTES));
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved")).toBeVisible({
      timeout: 20000,
    });
  });
});

test("student: start gate on a timed test", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${drillTestId}`);
  await expect(page.getByRole("heading", { name: DRILL_TITLE })).toBeVisible();
  await snap(page, "student/timed-start-gate", { sources: TIMED_SOURCES });
});

test("student: countdown running after Start", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${drillTestId}`);
  await hydrated(page.getByRole("button", { name: "Start test" }));
  await page.getByRole("button", { name: "Start test" }).click();
  await expect(page.getByRole("timer")).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText("0 / 1 answered")).toBeVisible();
  await snap(page, "student/timed-countdown", { sources: TIMED_SOURCES });
});

test("student: a saved answer in its read-only view", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${drillTestId}`);
  await hydrated(page.getByPlaceholder("Type your answer here..."));
  await page.getByPlaceholder("Type your answer here...").fill(DRILL_ANSWER);
  await freeTextForm(page)
    .getByRole("button", { name: "Submit Answer" })
    .click();
  await expect(page.getByRole("button", { name: "Edit Answer" })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText(UNBROKEN)).toBeVisible();
  await expect(page.getByText("1 / 1 answered")).toBeVisible();
  await snap(page, "student/answer-saved-readonly", {
    sources: TEST_PAGE_SOURCES,
  });
});

test("student: submit confirm with every question answered", async ({
  page,
}) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${drillTestId}`);
  await hydrated(submitEntryPoint(page));
  const dialog = await openSubmitCheck(page);
  await expect(
    dialog.getByText(
      isPhone(page)
        ? "You've answered 1 out of 1 question."
        : "You answered 1 of 1 question.",
    ),
  ).toBeVisible();
  await snap(page, "student/submit-confirm-all-answered", {
    sources: SUBMIT_SOURCES,
  });
});

test("student: the test just after submitting", async ({ page }) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${drillTestId}`);
  await hydrated(submitEntryPoint(page));
  await submitWholeTest(page);
  await expect(
    page.getByRole("heading", { name: "Your test is submitted" }),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await snap(page, "student/submitted-waiting", { sources: SUBMITTED_SOURCES });
});

// ── The hidden test: everything the teacher can reveal is off ───────────────

test("student: submitted test with all result visibility off", async ({
  page,
}) => {
  await page.goto(`/student/courses/${COURSE_ID}/tests/${HIDDEN_TEST_ID}`);

  // Submitting is one-way, so this only runs on the first pass; afterwards the
  // seeded row is already in the state being captured.
  const handedIn = page.getByRole("heading", {
    name: "Your test is submitted",
  });
  if ((await handedIn.count()) === 0) {
    await hydrated(page.getByPlaceholder("Type your answer here..."));
    await page.getByPlaceholder("Type your answer here...").fill(DRILL_ANSWER);
    await freeTextForm(page)
      .getByRole("button", { name: "Submit Answer" })
      .click();
    await expect(page.getByText("1 / 3 answered")).toBeVisible({
      timeout: 20000,
    });

    await page.getByRole("radio").nth(1).check();
    await singleSelectForm(page)
      .getByRole("button", { name: "Submit Answer" })
      .click();
    await expect(page.getByText("2 / 3 answered")).toBeVisible({
      timeout: 20000,
    });

    await page.getByRole("checkbox").nth(0).check();
    await page.getByRole("checkbox").nth(2).check();
    await multiSelectForm(page)
      .getByRole("button", { name: "Submit Answer" })
      .click();
    await expect(page.getByText("3 / 3 answered")).toBeVisible({
      timeout: 20000,
    });

    await submitWholeTest(page);
  }

  await expect(
    page.getByRole("heading", { name: "Your test is submitted" }),
  ).toBeVisible({ timeout: 20000 });
  await snap(page, "student/hidden-test-submitted", {
    sources: SUBMITTED_SOURCES,
  });
});

// ── Cleanup: leave the shared course as it was found ────────────────────────

test.describe("student teardown", () => {
  test.use({ storageState: ADMIN_STATE });

  test("student: admin removes the scratch test", async ({ page }) => {
    await deleteDrillTests(page);
  });
});
