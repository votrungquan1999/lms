import { expect, type Locator, type Page, test } from "@playwright/test";
import { hydrated } from "./hydrated";
import {
  enroll,
  insertAiGrade,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertPendingAiGradeJob,
  insertQuestion,
  insertStudent,
  insertSubmission,
  insertTest,
  withDb,
} from "./seed";

const routes = [
  {
    name: "the grading page",
    path: (ids: { courseId: string; testId: string; studentId: string }) =>
      `/admin/grading/${ids.testId}?studentId=${ids.studentId}`,
  },
  {
    name: "the course Tests tab grading",
    path: (ids: { courseId: string; testId: string; studentId: string }) =>
      `/admin/courses/${ids.courseId}/tests/${ids.testId}/grading?studentId=${ids.studentId}`,
  },
];

test.describe("Grade with AI button", () => {
  for (const route of routes) {
    test(`on ${route.name} drafts a suggestion for the student's written answer`, async ({
      page,
    }) => {
      const ids = await withDb(async (db) => {
        const courseId = await insertCourse(db);
        const testId = await insertTest(db, courseId);
        const questionId = await insertQuestion(db, testId, {
          title: "[auto] Question",
        });
        const studentId = await insertStudent(db, { name: "Auto Student" });
        await enroll(db, { courseId, studentId });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "a loop that counts" },
        });
        await insertSubmission(db, { testId, studentId });
        return { courseId, testId, studentId, questionId };
      });

      await page.goto(route.path(ids));
      const gradeWithAi = page.getByRole("button", { name: "Grade with AI" });
      await hydrated(gradeWithAi);
      await gradeWithAi.click();

      // The mock grades every answer 60, so the card shows that suggestion.
      const panel = page.getByTestId("ai-suggestion-panel");
      await expect(panel.getByText("60 / 100")).toBeVisible({ timeout: 15000 });
      await expect(panel.getByText(/MSW mock: AI grade/)).toBeVisible();

      // The first round is over, so More offers a new round instead.
      await expect(
        page.getByRole("button", { name: "Grade with AI" }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: /More/ }).click();
      await expect(
        page.getByRole("menuitem", { name: "Regenerate all with AI…" }),
      ).toBeVisible();
    });
  }
});

test.describe("Regenerate all with AI from More", () => {
  for (const route of routes) {
    test(`on ${route.name} replaces the suggestion of an ungraded answer, and only graded answers once the box is ticked`, async ({
      page,
    }) => {
      const ids = await withDb(async (db) => {
        const courseId = await insertCourse(db);
        const testId = await insertTest(db, courseId);
        const ungradedQ = await insertQuestion(db, testId, {
          title: "[regen] Ungraded question",
        });
        const gradedQ = await insertQuestion(db, testId, {
          title: "[regen] Graded question",
        });
        const studentId = await insertStudent(db, { name: "Regen Student" });
        await enroll(db, { courseId, studentId });
        for (const questionId of [ungradedQ, gradedQ]) {
          const answerId = await insertAnswer(db, {
            testId,
            questionId,
            studentId,
            answer: { type: "free_text", text: "an answer" },
          });
          await insertAiGrade(db, {
            testId,
            questionId,
            studentId,
            gradedAgainstAnswerId: answerId,
          });
        }
        await insertGrade(db, {
          testId,
          questionId: gradedQ,
          studentId,
          score: 90,
        });
        await insertSubmission(db, { testId, studentId });
        return { courseId, testId, studentId, ungradedQ, gradedQ };
      });

      const regenerate = async (includeGraded: boolean) => {
        await page.getByRole("button", { name: /More/ }).click();
        await page
          .getByRole("menuitem", { name: "Regenerate all with AI…" })
          .click();
        const dialog = page.getByRole("dialog");
        await dialog
          .getByLabel(/reason/i)
          .fill("Too lenient on partial credit");
        if (includeGraded) {
          await dialog
            .getByRole("checkbox", {
              name: "Also regenerate questions I've already graded",
            })
            .click();
        }
        await dialog.getByRole("button", { name: "Regenerate all" }).click();
        await expect(
          dialog.getByText(/AI grading started|regenerated/),
        ).toBeVisible({ timeout: 15000 });
        await page.keyboard.press("Escape");
      };
      const suggestionCount = (questionId: string) =>
        withDb(async (db) => {
          const rows = await db
            .collection("ai_grade")
            .find({ questionId, studentId: ids.studentId })
            .toArray();
          return rows.length;
        });

      await page.goto(route.path(ids));
      await hydrated(page.getByRole("button", { name: /More/ }));

      // Off: only the ungraded answer gets a new suggestion.
      await regenerate(false);
      await expect
        .poll(() => suggestionCount(ids.ungradedQ), { timeout: 15000 })
        .toBe(2);
      expect(await suggestionCount(ids.gradedQ)).toBe(1);

      // On: the graded answer gets one too.
      await regenerate(true);
      await expect
        .poll(() => suggestionCount(ids.gradedQ), { timeout: 15000 })
        .toBe(2);
    });
  }
});

/** Whether the element on top at `target`'s centre sits inside `cover`, so a click there lands on the cover. */
async function coveredBy(page: Page, target: Locator, cover: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("target has no box");
  const coverHandle = await cover.elementHandle();
  return page.evaluate(
    ({ x, y, coverNode }) =>
      coverNode?.contains(document.elementFromPoint(x, y)) ?? false,
    {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      coverNode: coverHandle,
    },
  );
}

test.describe("AI grading overlay on the grade panel", () => {
  const pivots = [
    { name: "By student", query: "" },
    { name: "By question", query: "&mode=question" },
  ];
  const viewports = [
    { name: "a desktop", size: { width: 1280, height: 800 } },
    {
      name: "a tablet, where the panel folds into a bar",
      size: { width: 834, height: 1194 },
    },
  ];

  for (const pivot of pivots) {
    for (const viewport of viewports) {
      test(`${pivot.name} on ${viewport.name} covers only the grade panel while the student's AI grading job is pending`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport.size);
        const ids = await withDb(async (db) => {
          const courseId = await insertCourse(db);
          const testId = await insertTest(db, courseId);
          const questionId = await insertQuestion(db, testId, {
            title: "[overlay] Question",
          });
          const studentId = await insertStudent(db, {
            name: "Overlay Student",
          });
          await enroll(db, { courseId, studentId });
          const answerId = await insertAnswer(db, {
            testId,
            questionId,
            studentId,
            answer: { type: "free_text", text: "a loop that counts" },
          });
          await insertSubmission(db, { testId, studentId });
          await insertPendingAiGradeJob(db, {
            courseId,
            testId,
            studentId,
            candidates: [{ questionId, answerId }],
          });
          return { testId, studentId, questionId };
        });

        await page.goto(
          `/admin/grading/${ids.testId}?studentId=${ids.studentId}&questionId=${ids.questionId}${pivot.query}`,
        );

        // The panel says AI is grading the student and since when
        const panel = page.getByTestId("grade-card");
        const overlay = panel.getByRole("status");
        await expect(overlay).toContainText(
          "AI is grading Overlay Student's answers…",
        );
        await expect(overlay).toContainText(/Started /);

        // It covers the whole panel, so a click on Save lands on it
        const save = panel.getByRole("button", { name: /^Save/ });
        await hydrated(save);
        await expect(overlay).toBeVisible();
        const panelBox = await panel.boundingBox();
        const overlayBox = await overlay.boundingBox();
        if (!panelBox || !overlayBox)
          throw new Error("panel or overlay has no box");
        // Inside the panel's 1px border on every side
        expect(Math.abs(overlayBox.x - panelBox.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(overlayBox.y - panelBox.y)).toBeLessThanOrEqual(1);
        expect(panelBox.width - overlayBox.width).toBeLessThanOrEqual(2);
        expect(panelBox.height - overlayBox.height).toBeLessThanOrEqual(2);
        expect(await coveredBy(page, save, overlay)).toBe(true);

        // The student's answer beside it stays readable
        const answer = page.getByText("a loop that counts");
        await expect(answer).toBeVisible();
        expect(await coveredBy(page, answer, overlay)).toBe(false);
      });
    }
  }
});
