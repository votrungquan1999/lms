import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";
import {
  clearSchoolData,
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

const routes = [
  {
    name: "the grading page",
    path: (ids: { courseId: string; testId: string }) =>
      `/admin/grading/${ids.testId}`,
    back: () => ({ label: "To grade", href: "/admin/grading" }),
  },
  {
    name: "the course Tests tab grading",
    path: (ids: { courseId: string; testId: string }) =>
      `/admin/courses/${ids.courseId}/tests/${ids.testId}/grading`,
    back: (ids: { courseId: string; testId: string }) => ({
      label: "[finish] Oct test",
      href: `/admin/courses/${ids.courseId}/tests/${ids.testId}/submissions`,
    }),
  },
];

async function seedFinishedTest() {
  return withDb(async (db) => {
    const courseId = await insertCourse(db);
    const testId = await insertTest(db, courseId, {
      title: "[finish] Oct test",
      showGradeAfterSubmit: false,
      showCorrectAnswerAfterSubmit: false,
    });
    const q1 = await insertQuestion(db, testId, { title: "[finish] One" });
    const ann = await insertStudent(db, { name: "Ann Finish" });
    const bob = await insertStudent(db, { name: "Bob Finish" });
    const cy = await insertStudent(db, { name: "Cy Finish" });
    const di = await insertStudent(db, { name: "Di Finish" });
    for (const [studentId, submittedAt] of [
      [ann, new Date("2026-11-01T08:00:00Z")],
      [bob, new Date("2026-11-01T09:00:00Z")],
    ] as const) {
      await enroll(db, { courseId, studentId });
      await insertAnswer(db, {
        testId,
        questionId: q1,
        studentId,
        answer: { type: "free_text", text: `answer of ${studentId}` },
      });
      await insertSubmission(db, { testId, studentId, submittedAt });
    }
    await enroll(db, { courseId, studentId: cy });
    await insertAnswer(db, {
      testId,
      questionId: q1,
      studentId: cy,
      answer: { type: "free_text", text: "half way" },
    });
    await insertTestStart(db, {
      testId,
      studentId: cy,
      startedAt: new Date(),
    });
    await enroll(db, { courseId, studentId: di });
    return { courseId, testId, q1, ann, bob };
  });
}

test.describe("Finish panel", () => {
  for (const route of routes) {
    test(`on ${route.name} replaces the grade panel after the last answer is graded and says who is graded, released, still writing or not started`, async ({
      page,
    }) => {
      const ids = await seedFinishedTest();

      await page.goto(
        `${route.path(ids)}?studentId=${ids.ann}&questionId=${ids.q1}`,
      );
      const panel = page.getByTestId("grade-card");
      const save = panel.getByRole("button", { name: /^Save & (next|finish)/ });
      await hydrated(save);
      await panel.getByLabel("Score (0–100):").fill("70");
      await save.click();
      await expect(page).toHaveURL(new RegExp(`studentId=${ids.bob}`));

      const last = panel.getByRole("button", { name: /^Save & (next|finish)/ });
      await hydrated(last);
      await panel.getByLabel("Score (0–100):").fill("80");
      await last.click();

      // The panel names the test and who is done
      const heading = page.getByRole("heading", {
        name: "Grading done · [finish] Oct test",
      });
      await expect(heading).toBeVisible();
      await expect(heading).toBeFocused();
      await expect(page.getByTestId("grade-card")).toHaveCount(0);
      const finish = page.getByTestId("finish-panel");
      await expect(finish).toContainText("Ann Finish");
      await expect(finish).toContainText("Bob Finish");
      await expect(finish).toContainText(
        "Cy Finish is still writing. Di Finish hasn't started.",
      );
      const back = route.back(ids);
      await expect(
        finish.getByRole("link", { name: back.label, exact: true }),
      ).toHaveAttribute("href", back.href);

      // The left pane keeps the last answer with the grade just saved
      await expect(page.getByTestId("grading-answer-scroll")).toContainText(
        "Your grade: 80 · saved just now",
      );

      // Opening a question box goes back to the grade panel
      await page.getByRole("link", { name: /^Q1\b/ }).first().click();
      await expect(page.getByTestId("grade-card")).toBeVisible();
      await expect(page.getByTestId("finish-panel")).toHaveCount(0);
    });
  }

  for (const route of routes) {
    test(`on ${route.name} By question ends on the panel after the last answer, and a kept done link opens the grade panel again while an answer waits`, async ({
      page,
    }) => {
      const ids = await seedFinishedTest();

      await page.goto(
        `${route.path(ids)}?mode=question&studentId=${ids.ann}&questionId=${ids.q1}`,
      );
      const panel = page.getByTestId("grade-card");
      for (const score of ["70", "80"]) {
        const save = panel.getByRole("button", {
          name: /^Save & (next|finish)/,
        });
        await hydrated(save);
        await panel.getByLabel("Score (0–100):").fill(score);
        await save.click();
        await expect
          .poll(() =>
            withDb((db) =>
              db.collection("grade").countDocuments({ testId: ids.testId }),
            ),
          )
          .toBe(score === "70" ? 1 : 2);
        if (score === "70") {
          await expect(page).toHaveURL(new RegExp(`studentId=${ids.bob}`));
        }
      }
      await expect(
        page.getByRole("heading", { name: "Grading done · [finish] Oct test" }),
      ).toBeFocused();
      await expect(page.getByTestId("grade-card")).toHaveCount(0);

      // A new hand-in makes the kept link stale
      await withDb(async (db) => {
        const studentId = await insertStudent(db, { name: "Eve Finish" });
        await enroll(db, { courseId: ids.courseId, studentId });
        await insertAnswer(db, {
          testId: ids.testId,
          questionId: ids.q1,
          studentId,
          answer: { type: "free_text", text: "late answer" },
        });
        await insertSubmission(db, { testId: ids.testId, studentId });
      });
      await page.reload();
      await expect(page.getByTestId("grade-card")).toBeVisible();
      await expect(page.getByTestId("finish-panel")).toHaveCount(0);
    });
  }

  for (const route of routes) {
    test(`on ${route.name} the pinned button offers Release… while grades are hidden, then Release correct answers, then nothing`, async ({
      page,
    }) => {
      const ids = await seedFinishedTest();
      await withDb(async (db) => {
        for (const studentId of [ids.ann, ids.bob]) {
          await insertGrade(db, {
            testId: ids.testId,
            questionId: ids.q1,
            studentId,
            score: 90,
          });
        }
      });

      await page.goto(
        `${route.path(ids)}?studentId=${ids.ann}&questionId=${ids.q1}&done=1`,
      );
      const pinned = page.getByTestId("finish-release");
      await expect(pinned).toContainText(
        "2 graded students can't see their grades",
      );
      const release = pinned.getByRole("button", { name: "Release…" });
      await hydrated(release);
      await release.click();
      const dialog = page.getByRole("dialog", {
        name: "Release grades · [finish] Oct test",
      });
      await dialog
        .getByRole("button", { name: "Release", exact: true })
        .click();

      // Grades are out, the correct answers are still hidden
      const answers = pinned.getByRole("button", {
        name: "Release correct answers",
      });
      await expect(pinned).toContainText("Correct answers are still hidden");
      await hydrated(answers);
      await answers.click();

      await expect(pinned).toHaveCount(0);
      const released = await withDb((db) =>
        db.collection("test").findOne({ id: ids.testId }),
      );
      expect(released?.correctAnswersReleasedAt).toBeTruthy();
    });
  }

  for (const route of routes) {
    test(`on ${route.name} "Next in To grade" opens the grading screen of the oldest other test with waiting work`, async ({
      page,
    }) => {
      const ids = await seedFinishedTest();
      const other = await withDb(async (db) => {
        for (const studentId of [ids.ann, ids.bob]) {
          await insertGrade(db, {
            testId: ids.testId,
            questionId: ids.q1,
            studentId,
          });
        }
        const courseId = await insertCourse(db);
        const testId = await insertTest(db, courseId, {
          title: "[finish] Waiting test",
        });
        const questionId = await insertQuestion(db, testId);
        const studentId = await insertStudent(db, { name: "Fay Waiting" });
        await enroll(db, { courseId, studentId });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "waiting answer" },
        });
        await insertSubmission(db, {
          testId,
          studentId,
          // Shrinks as the clock grows, so this test's hand-in is the oldest in the school even after earlier runs.
          submittedAt: new Date(2_000_000_000_000 - Date.now()),
        });
        return { courseId, testId };
      });

      await page.goto(
        `${route.path(ids)}?studentId=${ids.ann}&questionId=${ids.q1}&done=1`,
      );
      const next = page
        .getByTestId("finish-panel")
        .getByRole("link", { name: "Next in To grade" });
      await expect(next).toHaveAttribute("href", route.path(other));
      await next.click();
      await expect(page).toHaveURL(new RegExp(`${route.path(other)}$`));
      await expect(page.getByTestId("grade-card")).toContainText("Fay Waiting");
    });
  }

  for (const route of routes) {
    test(`on ${route.name} "Next in To grade" goes to the To grade list and names a graded test not released when nothing else waits`, async ({
      page,
    }) => {
      await withDb(async (db) => {
        const school = await db.collection("school").findOne({ slug: "e2e" });
        await clearSchoolData(db, school?.id);
      });
      const ids = await seedFinishedTest();
      await withDb(async (db) => {
        for (const studentId of [ids.ann, ids.bob]) {
          await insertGrade(db, {
            testId: ids.testId,
            questionId: ids.q1,
            studentId,
          });
        }
        const courseId = await insertCourse(db);
        const testId = await insertTest(db, courseId, {
          title: "[finish] Held test",
          showGradeAfterSubmit: false,
        });
        const questionId = await insertQuestion(db, testId);
        const studentId = await insertStudent(db, { name: "Gus Held" });
        await enroll(db, { courseId, studentId });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "held answer" },
        });
        await insertSubmission(db, { testId, studentId });
        await insertGrade(db, { testId, questionId, studentId });
      });

      await page.goto(
        `${route.path(ids)}?studentId=${ids.ann}&questionId=${ids.q1}&done=1`,
      );
      const finish = page.getByTestId("finish-panel");
      await expect(
        finish.getByRole("link", { name: "Next in To grade" }),
      ).toHaveAttribute("href", "/admin/grading");
      await expect(finish).toContainText(
        "Nothing else waiting · Review [finish] Held test not released",
      );
    });
  }
  test("keeps Next in To grade and the back link in view at 1280x720 when the graded list is long", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const ids = await seedFinishedTest();
    await withDb(async (db) => {
      for (const studentId of [ids.ann, ids.bob]) {
        await insertGrade(db, {
          testId: ids.testId,
          questionId: ids.q1,
          studentId,
        });
      }
      for (let i = 0; i < 6; i++) {
        const studentId = await insertStudent(db, {
          name: `Extra ${i} Finish`,
        });
        await enroll(db, { courseId: ids.courseId, studentId });
        await insertAnswer(db, {
          testId: ids.testId,
          questionId: ids.q1,
          studentId,
          answer: { type: "free_text", text: "extra" },
        });
        await insertSubmission(db, { testId: ids.testId, studentId });
        await insertGrade(db, {
          testId: ids.testId,
          questionId: ids.q1,
          studentId,
        });
      }
    });

    await page.goto(
      `/admin/grading/${ids.testId}?studentId=${ids.ann}&questionId=${ids.q1}&done=1`,
    );
    const finish = page.getByTestId("finish-panel");
    await expect(finish).toBeVisible();
    const viewport = page.viewportSize();
    for (const name of ["Next in To grade", "To grade"]) {
      const link = finish.getByRole("link", { name, exact: true });
      await expect(link).toBeInViewport();
      const box = await link.boundingBox();
      const panelBox = await finish.boundingBox();
      if (!box || !panelBox || !viewport) {
        throw new Error("link, panel or viewport has no size");
      }
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(box.y + box.height).toBeLessThanOrEqual(
        panelBox.y + panelBox.height,
      );
    }
  });

  test("leaves no tall empty gap between what it says and Next in To grade", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const ids = await seedFinishedTest();
    await withDb(async (db) => {
      for (const studentId of [ids.ann, ids.bob]) {
        await insertGrade(db, {
          testId: ids.testId,
          questionId: ids.q1,
          studentId,
        });
      }
    });

    await page.goto(
      `/admin/grading/${ids.testId}?studentId=${ids.ann}&questionId=${ids.q1}&done=1`,
    );
    const finish = page.getByTestId("finish-panel");
    await expect(finish).toBeVisible();
    const lastLine = await finish
      .locator(".overflow-y-auto > :last-child")
      .boundingBox();
    const next = await finish
      .getByRole("link", { name: "Next in To grade" })
      .boundingBox();
    if (!lastLine || !next) throw new Error("finish panel content not found");
    expect(next.y - (lastLine.y + lastLine.height)).toBeLessThanOrEqual(32);
  });
});
