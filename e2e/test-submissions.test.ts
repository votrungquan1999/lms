/**
 * Feature: Submissions tab
 *
 * The Submissions tab lists every enrolled student of a test with a status,
 * the score columns, what the student can see now and the action that opens
 * them on the grading screen.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { hydrated } from "./hydrated";
import { createOwnSchool, type OwnSchool } from "./own-school";
import {
  clearSchoolData,
  enroll,
  expectNoPageOverflow,
  expectNotClipped,
  expectSingleLine,
  insertAnswer,
  insertCourse,
  insertGrade,
  insertQuestion,
  insertRedoRequest,
  insertStudent,
  insertSubmission,
  insertTest,
  insertTestStart,
  withDb,
} from "./seed";

const MINUTE_MS = 60 * 1000;

test.describe("Submissions tab", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "test-submissions");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  /** The row of one student, found by the id the seed returned. */
  const rowOf = (page: Page, studentId: string): Locator =>
    page.getByTestId(`submission-row-${studentId}`);

  test("the Submissions tab lists each student with status, choice score, written and photo count, total, what they see and a Grade or Review action", async () => {
    test.setTimeout(180_000);

    // Given a test nobody can see grades or answers of, with 2 choice, 2 written and 1 photo question
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Midterm",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const options = () => [
        { id: crypto.randomUUID(), text: "Right", isCorrect: true },
        { id: crypto.randomUUID(), text: "Wrong", isCorrect: false },
      ];
      const choice1 = await insertQuestion(db, testId, {
        order: 1,
        type: "single_select",
        options: options(),
      });
      const choice2 = await insertQuestion(db, testId, {
        order: 2,
        type: "single_select",
        options: options(),
      });
      const writtenA = await insertQuestion(db, testId, { order: 3 });
      const writtenB = await insertQuestion(db, testId, { order: 4 });
      const photo = await insertQuestion(db, testId, {
        order: 5,
        type: "image_answer",
      });
      const all = [choice1, choice2, writtenA, writtenB, photo];
      const answerOf = (index: number) =>
        index < 2
          ? { type: "mc" as const, selectedIds: [] }
          : index < 4
            ? { type: "free_text" as const, text: "x" }
            : { type: "image" as const, mediaKeys: [] };

      const student = async (name: string, username: string) => {
        const id = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId: id });
        return id;
      };
      const wanda = await student("Wanda Waiting", "wanda");
      const gina = await student("Gina Graded", "gina");
      const stella = await student("Stella Writing", "stella");
      const nora = await student("Nora Notstarted", "nora");
      const omar = await student("Omar Notstarted", "omar");

      const answerAll = async (studentId: string) => {
        for (const [index, questionId] of all.entries()) {
          await insertAnswer(db, {
            testId,
            questionId,
            studentId,
            answer: answerOf(index),
          });
        }
      };
      const grade = (studentId: string, questionId: string, score: number) =>
        insertGrade(db, { testId, questionId, studentId, score });

      // And Wanda waits on 2 of her 3 written and photo answers
      await answerAll(wanda);
      await insertSubmission(db, {
        testId,
        studentId: wanda,
        submittedAt: new Date(Date.now() - 5 * MINUTE_MS),
      });
      await grade(wanda, choice1, 100);
      await grade(wanda, choice2, 100);
      await grade(wanda, writtenA, 70);

      // And Gina has every answer graded
      await answerAll(gina);
      await insertSubmission(db, {
        testId,
        studentId: gina,
        submittedAt: new Date(Date.now() - 10 * MINUTE_MS),
      });
      for (const [questionId, score] of [
        [choice1, 100],
        [choice2, 100],
        [writtenA, 80],
        [writtenB, 60],
        [photo, 40],
      ] as const) {
        await grade(gina, questionId, score);
      }

      // And Stella has answered 2 questions without handing in
      await insertTestStart(db, {
        testId,
        studentId: stella,
        startedAt: new Date(),
      });
      for (const [index, questionId] of [writtenA, writtenB].entries()) {
        await insertAnswer(db, {
          testId,
          questionId,
          studentId: stella,
          answer: answerOf(index + 2),
        });
      }
      return { courseId, testId, wanda, gina, stella, nora, omar };
    });
    const { courseId, testId } = seeded;
    const gradingHref = (studentId: string) =>
      `/admin/courses/${courseId}/tests/${testId}/grading?studentId=${studentId}`;

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(`/admin/courses/${courseId}/tests/${testId}/submissions`);

    // Then the heading counts the 5 students and the rows run Waiting, Graded, Still writing, Not started
    await expect(
      page.getByRole("heading", { name: "Students (5)" }),
    ).toBeVisible();
    await expect(page.locator('[data-testid^="submission-row-"]')).toHaveCount(
      5,
    );
    await expect(
      page.locator('[data-testid^="submission-row-"]').nth(0),
    ).toHaveAttribute("data-testid", `submission-row-${seeded.wanda}`);
    await expect(
      page.locator('[data-testid^="submission-row-"]').nth(1),
    ).toHaveAttribute("data-testid", `submission-row-${seeded.gina}`);

    // And the Waiting row names the student over the username with its scores and a Grade button
    const wanda = rowOf(page, seeded.wanda);
    await expect(wanda).toContainText("Wanda Waiting");
    await expect(wanda).toContainText("@wanda");
    await expect(wanda.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(wanda).toContainText("Submitted today");
    await expect(wanda).toContainText("2 / 2");
    await expect(wanda).toContainText("1 of 3 graded");
    await expect(wanda.getByTestId("cell-total")).toHaveText("—");
    await expect(wanda.getByTestId("cell-see")).toHaveText("Nothing yet");
    await expect(wanda.getByRole("link", { name: "Grade" })).toHaveAttribute(
      "href",
      gradingHref(seeded.wanda),
    );

    // And the Graded row shows its total and a Review button
    const gina = rowOf(page, seeded.gina);
    await expect(gina.getByText("Graded", { exact: true })).toBeVisible();
    await expect(gina).toContainText("2 / 2");
    await expect(gina).toContainText("3 of 3 graded");
    await expect(gina.getByTestId("cell-total")).toHaveText("76/100");
    await expect(gina.getByTestId("cell-see")).toHaveText("Nothing yet");
    await expect(gina.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      gradingHref(seeded.gina),
    );

    // And Still writing and Not started rows have dashes and no button
    const stella = rowOf(page, seeded.stella);
    await expect(
      stella.getByText("Still writing", { exact: true }),
    ).toBeVisible();
    await expect(stella).toContainText("2 of 5 answered");
    await expect(stella.getByTestId("cell-total")).toHaveText("—");
    await expect(stella.getByTestId("cell-see")).toHaveText("—");
    await expect(stella.getByRole("link")).toHaveCount(0);
    const nora = rowOf(page, seeded.nora);
    await expect(nora.getByText("Not started", { exact: true })).toBeVisible();
    await expect(nora.getByRole("link")).toHaveCount(0);

    // And the footnote explains the columns
    await expect(
      page.getByText(
        "Single and multiple choice are graded on submit. Total shows once every written and photo answer has a grade. Students see = what the student can open right now.",
      ),
    ).toBeVisible();

    // When the teacher opens a row's Grade button and presses the back link
    await wanda.getByRole("link", { name: "Grade" }).click();
    await expect(page).toHaveURL(new RegExp(`/tests/${testId}/grading`));
    await page
      .getByTestId("grading-top-bar")
      .getByRole("link", { name: "Midterm" })
      .click();

    // Then they land on the Submissions tab again
    await expect(page).toHaveURL(
      `/admin/courses/${courseId}/tests/${testId}/submissions`,
    );

    // When the window is a phone
    await page.setViewportSize({ width: 390, height: 800 });

    // Then the rows stack, no empty strip is left where the column titles were, and the page does not scroll sideways
    await expect(wanda.getByRole("link", { name: "Grade" })).toBeInViewport();
    await expect(page.getByTestId("submissions-header-strip")).toBeHidden();
    await expectNoPageOverflow(page);
    await page.close();
  });

  test("status chips with whole-list counts filter the table, the search box narrows by name or @username, and a filter with no match says so", async () => {
    test.setTimeout(120_000);

    // Given one student per status and two who have not started
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Filter me",
        schoolId,
      });
      const writtenA = await insertQuestion(db, testId, { order: 1 });
      const writtenB = await insertQuestion(db, testId, { order: 2 });
      const student = async (name: string, username: string) => {
        const id = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId: id });
        return id;
      };
      const answer = (studentId: string, questionId: string) =>
        insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
      const wanda = await student("Wanda Waiting", "wanda");
      await answer(wanda, writtenA);
      await answer(wanda, writtenB);
      await insertSubmission(db, { testId, studentId: wanda });
      const gina = await student("Gina Graded", "gina");
      for (const questionId of [writtenA, writtenB]) {
        await answer(gina, questionId);
        await insertGrade(db, { testId, questionId, studentId: gina });
      }
      await insertSubmission(db, { testId, studentId: gina });
      const stella = await student("Stella Writing", "stella");
      await insertTestStart(db, {
        testId,
        studentId: stella,
        startedAt: new Date(),
      });
      await answer(stella, writtenA);
      const nora = await student("Nora Notstarted", "nora");
      const omar = await student("Điệp Notstarted", "omar");
      return { courseId, testId, wanda, gina, stella, nora, omar };
    });

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );
    const chips = page.getByRole("group", { name: "Filter by status" });
    const chip = (name: RegExp) => chips.getByRole("button", { name });
    const rows = page.locator('[data-testid^="submission-row-"]');

    // Then the chips count the whole list, with All pressed
    await expect(chip(/^All 5$/)).toHaveAttribute("aria-pressed", "true");
    await expect(chip(/^Redo requested/)).toHaveCount(0);
    await expect(chip(/^Waiting 1$/)).toBeVisible();
    await expect(chip(/^Graded 1$/)).toBeVisible();
    await expect(chip(/^Still writing 1$/)).toBeVisible();
    await expect(chip(/^Not started 2$/)).toBeVisible();
    await expect(page.getByText("No students match")).toHaveCount(0);

    // When they pick Not started
    await hydrated(chip(/^Not started/));
    await chip(/^Not started/).click();

    // Then only the two students who have not started stay, All is released, and the counts stay whole-list
    await expect(rows).toHaveCount(2);
    await expect(chip(/^Not started 2$/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(chip(/^All 5$/)).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("heading", { name: "Students (5)" }),
    ).toBeVisible();

    // When they search an unaccented spelling of one name on that chip
    const search = page.getByRole("searchbox", { name: "Search students" });
    await expect(search).toHaveAttribute("placeholder", "Search 5 students");
    await search.fill("diep");

    // Then the chip and the search combine
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Điệp Notstarted");

    // When they clear the chip and search by @username
    await chip(/^All/).click();
    await search.fill("@gina");

    // Then the username matches, with the @ ignored
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Gina Graded");

    // When the search and the chip leave nothing
    await chip(/^Waiting/).click();

    // Then the table says so
    await expect(page.getByText("No students match")).toBeVisible();
    await expect(rows).toHaveCount(0);
    await page.close();
  });

  test("a practice test's hand-in reads Submitted with dashes for the scores, Answers as they go and no button", async () => {
    // Given a practice test with one hand-in
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Drill",
        schoolId,
        isPractice: true,
      });
      const questionId = await insertQuestion(db, testId, { order: 1 });
      const studentId = await insertStudent(db, {
        name: "Pia Practice",
        username: "pia",
        schoolIds: [schoolId],
      });
      await enroll(db, { courseId, studentId });
      await insertAnswer(db, {
        testId,
        questionId,
        studentId,
        answer: { type: "free_text", text: "x" },
      });
      await insertSubmission(db, { testId, studentId });
      return { courseId, testId, studentId };
    });

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );

    // Then the row says Submitted with no score and no button
    const row = rowOf(page, seeded.studentId);
    await expect(row.getByText("Submitted", { exact: true })).toBeVisible();
    await expect(row.getByTestId("cell-choice")).toHaveText("—");
    await expect(row.getByTestId("cell-written")).toHaveText("—");
    await expect(row.getByTestId("cell-total")).toHaveText("—");
    await expect(row.getByTestId("cell-see")).toHaveText("Answers as they go");
    await expect(row.getByRole("link")).toHaveCount(0);
    await expect(page.getByText("By question")).toHaveCount(0);
    await expectNoPageOverflow(page);
    await page.close();
  });

  test("with more than 10 enrolled students each group that has a row gets a bar with its count", async () => {
    // Given 11 enrolled students, one of them waiting for grading and the other 10 not started
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Big class",
        schoolId,
      });
      const questionId = await insertQuestion(db, testId, { order: 1 });
      for (let i = 0; i < 11; i++) {
        const studentId = await insertStudent(db, {
          name: `Kid ${String(i).padStart(2, "0")}`,
          username: `kid${i}`,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId });
        if (i === 0) {
          await insertAnswer(db, {
            testId,
            questionId,
            studentId,
            answer: { type: "free_text", text: "x" },
          });
          await insertSubmission(db, { testId, studentId });
        }
      }
      return { courseId, testId };
    });

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );

    // Then the Waiting and Not started groups have bars with their counts, and Graded has none
    await expect(
      page.getByRole("heading", { name: "Students (11)" }),
    ).toBeVisible();
    await expect(page.getByText("Waiting · 1")).toBeVisible();
    await expect(page.getByText("oldest submission first")).toBeVisible();
    await expect(page.getByText("Not started · 10")).toBeVisible();
    await expect(page.getByText(/^Graded · /)).toHaveCount(0);
    await page.close();
  });

  test("the heading, chips, search and column header stay pinned while a long list scrolls, the group bars follow the filter, and the page never scrolls sideways", async () => {
    test.setTimeout(180_000);

    // Given 12 enrolled students, one waiting and 11 not started
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const id = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, id, { title: "Long list", schoolId });
      const questionId = await insertQuestion(db, testId, { order: 1 });
      for (let i = 0; i < 12; i++) {
        const studentId = await insertStudent(db, {
          name: `Kid ${String(i).padStart(2, "0")}`,
          username: `kid${i}`,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId: id, studentId });
        if (i === 0) {
          await insertAnswer(db, {
            testId,
            questionId,
            studentId,
            answer: { type: "free_text", text: "x" },
          });
          await insertSubmission(db, { testId, studentId });
        }
      }
      return { courseId: id, testId };
    });
    const base = `/admin/courses/${seeded.courseId}/tests/${seeded.testId}`;
    const page = await own.context.newPage();
    const pinned = page.getByTestId("submissions-pinned");

    // When a desktop window is short and the page scrolls past the block's resting place
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.goto(`${base}/submissions`);
    await expect(page.getByText("Waiting · 1")).toBeVisible();
    await expect(page.getByText("Not started · 11")).toBeVisible();
    await expectNoPageOverflow(page);
    const restingTop = (await pinned.boundingBox())?.y ?? 0;
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, 1500);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(restingTop);

    // Then the heading, chips, search and column header are pinned to the top and the group bars have scrolled away
    await expect(pinned).toBeInViewport({ ratio: 1 });
    expect((await pinned.boundingBox())?.y).toBeCloseTo(0, 0);
    await expect(
      pinned.getByRole("heading", { name: "Students (12)" }),
    ).toBeVisible();
    await expect(
      pinned.getByRole("button", { name: /^All 12$/ }),
    ).toBeVisible();
    await expect(
      pinned.getByRole("searchbox", { name: "Search students" }),
    ).toBeVisible();
    await expect(pinned.getByText("Students see")).toBeVisible();
    await expect(page.getByText("Waiting · 1")).not.toBeInViewport();

    // When they filter to Not started
    await page.mouse.wheel(0, -3000);
    await hydrated(pinned.getByRole("button", { name: /^Not started/ }));
    await pinned.getByRole("button", { name: /^Not started/ }).click();

    // Then the Waiting group, with no visible row, loses its bar
    await expect(page.getByText("Not started · 11")).toBeVisible();
    await expect(page.getByText(/^Waiting · /)).toHaveCount(0);

    // When a search leaves two of them
    await pinned
      .getByRole("searchbox", { name: "Search students" })
      .fill("Kid 1");

    // Then the bar counts the visible rows, not the group
    await expect(page.getByText("Not started · 2")).toBeVisible();

    // When the window is a phone
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto(`${base}/submissions`);
    await expect(pinned).toBeVisible();
    await expectNoPageOverflow(page);
    const phoneRestingTop = (await pinned.boundingBox())?.y ?? 0;
    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 3000);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(phoneRestingTop);

    // Then the block sits right under the 56 px top bar, which stays in view
    await expect(
      page.getByRole("button", { name: "Open menu" }),
    ).toBeInViewport();
    await expect(pinned).toBeInViewport({ ratio: 1 });
    expect((await pinned.boundingBox())?.y).toBeCloseTo(56, 0);
    await page.close();
  });

  test("a test in a course with no students says No students enrolled. and shows no chips, search or table; a practice test's chips are All, Submitted, Still writing and Not started", async () => {
    // Given a normal test with nobody enrolled and a practice test with one hand-in
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const emptyCourse = await insertCourse(db, { title: "Empty", schoolId });
      const emptyTest = await insertTest(db, emptyCourse, {
        title: "Nobody",
        schoolId,
      });
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const practiceTest = await insertTest(db, courseId, {
        title: "Drill",
        schoolId,
        isPractice: true,
      });
      const questionId = await insertQuestion(db, practiceTest, { order: 1 });
      const studentId = await insertStudent(db, {
        name: "Pia Practice",
        username: "pia",
        schoolIds: [schoolId],
      });
      await enroll(db, { courseId, studentId });
      await insertAnswer(db, {
        testId: practiceTest,
        questionId,
        studentId,
        answer: { type: "free_text", text: "x" },
      });
      await insertSubmission(db, { testId: practiceTest, studentId });
      return { emptyCourse, emptyTest, courseId, practiceTest };
    });
    const page = await own.context.newPage();

    // When the teacher opens the Submissions tab of the empty test
    await page.goto(
      `/admin/courses/${seeded.emptyCourse}/tests/${seeded.emptyTest}/submissions`,
    );

    // Then one sentence stands in for the chips, the search box and the table
    await expect(page.getByText("No students enrolled.")).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Filter by status" }),
    ).toHaveCount(0);
    await expect(page.getByRole("searchbox")).toHaveCount(0);
    await expect(page.getByText("Single and multiple choice")).toHaveCount(0);

    // When the teacher opens the practice test
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.practiceTest}/submissions`,
    );

    // Then the chips replace Waiting and Graded with Submitted
    const chips = page.getByRole("group", { name: "Filter by status" });
    await expect(chips.getByRole("button")).toHaveText([
      "All1",
      "Submitted1",
      "Still writing0",
      "Not started0",
    ]);
    await page.close();
  });

  test("the By question strip marks each question as auto-graded, all answers graded or answers waiting, counts the waiting answers and links to Grade by question", async () => {
    test.setTimeout(120_000);

    // Given a choice question, 4 written questions (one nobody answers) and a photo question
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Quiz",
        schoolId,
      });
      const emptyTestId = await insertTest(db, courseId, {
        title: "Untouched",
        schoolId,
      });
      await insertQuestion(db, emptyTestId, { order: 1 });
      const choice = await insertQuestion(db, testId, {
        order: 1,
        type: "single_select",
        options: [
          { id: crypto.randomUUID(), text: "Right", isCorrect: true },
          { id: crypto.randomUUID(), text: "Wrong", isCorrect: false },
        ],
      });
      const writtenA = await insertQuestion(db, testId, { order: 2 });
      const writtenB = await insertQuestion(db, testId, { order: 3 });
      const photo = await insertQuestion(db, testId, {
        order: 4,
        type: "image_answer",
      });
      const nobody = await insertQuestion(db, testId, { order: 5 });
      const writtenC = await insertQuestion(db, testId, { order: 6 });

      const student = async (name: string) => {
        const id = await insertStudent(db, {
          name,
          username: name.toLowerCase(),
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId: id });
        await insertSubmission(db, { testId, studentId: id });
        return id;
      };
      const answer = (studentId: string, questionId: string, type: string) =>
        insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer:
            type === "image"
              ? { type: "image", mediaKeys: [] }
              : type === "mc"
                ? { type: "mc", selectedIds: [] }
                : { type: "free_text", text: "x" },
        });
      const grade = (studentId: string, questionId: string) =>
        insertGrade(db, { testId, questionId, studentId, score: 80 });

      // And Wanda waits on written B and the photo, Gina has everything graded, Zoe waits on written C
      const wanda = await student("Wanda");
      const gina = await student("Gina");
      const zoe = await student("Zoe");
      await answer(wanda, choice, "mc");
      await grade(wanda, choice);
      await answer(wanda, writtenA, "text");
      await grade(wanda, writtenA);
      await answer(wanda, writtenB, "text");
      await answer(wanda, photo, "image");
      for (const [questionId, type] of [
        [choice, "mc"],
        [writtenA, "text"],
        [writtenB, "text"],
        [photo, "image"],
      ] as const) {
        await answer(gina, questionId, type);
        await grade(gina, questionId);
      }
      await answer(zoe, writtenC, "text");
      return { courseId, testId, emptyTestId, nobody };
    });
    const base = `/admin/courses/${seeded.courseId}/tests/${seeded.testId}`;

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(`${base}/submissions`);

    // Then the strip counts the submitted students and the waiting answers
    const strip = page.getByRole("region", { name: "By question" });
    await expect(
      strip.getByText("Across the 3 submitted students · 3 answers waiting"),
    ).toBeVisible();

    // And each question's box says what it is
    const boxes = strip.getByRole("navigation", {
      name: "Questions by grading progress",
    });
    await expect(
      boxes.getByRole("link", { name: "Q1, single choice, auto-graded" }),
    ).toHaveAttribute("href", `${base}#question-1`);
    await expect(
      boxes.getByRole("link", { name: "Q2, 2 of 2 answers graded" }),
    ).toBeVisible();
    await expect(
      boxes.getByRole("link", { name: "Q3, 1 answer waiting, 1 graded" }),
    ).toBeVisible();
    await expect(
      boxes.getByRole("link", { name: "Q4, 1 answer waiting, 1 graded" }),
    ).toBeVisible();
    await expect(
      boxes.getByRole("link", { name: "Q5, no answers yet" }),
    ).toBeVisible();
    await expect(
      boxes.getByRole("link", { name: "Q6, 1 answer waiting" }),
    ).toBeVisible();

    // And the legend counts questions per state
    await expect(strip.getByText("Auto-graded 1")).toBeVisible();
    await expect(strip.getByText("All answers graded 2")).toBeVisible();
    await expect(
      strip.getByText("Questions with answers waiting 3"),
    ).toBeVisible();

    // And Grade by question opens the grading page by question
    await expect(
      strip.getByRole("link", { name: "Grade by question" }),
    ).toHaveAttribute("href", `${base}/grading?mode=question`);

    // And a test nobody handed in shows no strip
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.emptyTestId}/submissions`,
    );
    await expect(
      page.getByRole("heading", { name: "Students (3)" }),
    ).toBeVisible();
    await expect(page.getByText("By question")).toHaveCount(0);

    // And on a phone the page does not scroll sideways
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${base}/submissions`);
    await expect(strip).toBeVisible();
    await expectNoPageOverflow(page);
    await page.close();
  });

  test("at 1280 px a graded student with a hidden grade keeps the name and @username on one line each beside the Release and Review buttons", async () => {
    test.setTimeout(120_000);

    // Given a graded student whose grade is hidden, so the row carries Release and Review
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Midterm",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const written = await insertQuestion(db, testId, { order: 1 });
      const studentId = await insertStudent(db, {
        name: "Alexandra Johnson",
        username: "alexandra",
        schoolIds: [schoolId],
      });
      await enroll(db, { courseId, studentId });
      await insertAnswer(db, {
        testId,
        questionId: written,
        studentId,
        answer: { type: "free_text", text: "x" },
      });
      await insertSubmission(db, { testId, studentId });
      await insertGrade(db, { testId, questionId: written, studentId });
      return { courseId, testId, studentId };
    });

    // When the teacher opens the Submissions tab on a 1280 px wide screen
    const page = await own.context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );
    const row = rowOf(page, seeded.studentId);
    await expect(
      row.getByRole("button", { name: /^Release grade to/ }),
    ).toBeVisible();

    // Then the name and the @username each hold one line and the column title is not clipped
    await expectSingleLine(row.getByText("Alexandra Johnson", { exact: true }));
    await expectSingleLine(row.getByText("@alexandra", { exact: true }));
    await expectSingleLine(
      page
        .getByTestId("submissions-header-strip")
        .getByText("Student", { exact: true }),
    );
    await page.close();
  });
});

test.describe("Release to selected", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "test-submissions-release");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  const rowOf = (page: Page, studentId: string): Locator =>
    page.getByTestId(`submission-row-${studentId}`);

  /** When the grade was opened to one student, null while it is still hidden. */
  const releasedAtOf = (testId: string, studentId: string) =>
    withDb(async (db) => {
      const doc = await db
        .collection("test_submission")
        .findOne({ testId, studentId, deletedAt: null });
      return doc?.releasedAt ?? null;
    });

  test("the teacher ticks graded students, Release to selected opens the dialog with them ticked, and one Release opens their grades while Cancel and a refusal write nothing", async () => {
    test.setTimeout(240_000);

    // Given a test whose grades and answers are hidden, with seven students in different states
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Midterm",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const choice = await insertQuestion(db, testId, {
        order: 1,
        type: "single_select",
        options: [
          { id: crypto.randomUUID(), text: "Right", isCorrect: true },
          { id: crypto.randomUUID(), text: "Wrong", isCorrect: false },
        ],
      });
      const written = await insertQuestion(db, testId, { order: 2 });
      const student = async (name: string, username: string) => {
        const id = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId: id });
        return id;
      };
      const answerBoth = async (studentId: string) => {
        await insertAnswer(db, {
          testId,
          questionId: choice,
          studentId,
          answer: { type: "mc", selectedIds: [] },
        });
        await insertAnswer(db, {
          testId,
          questionId: written,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
      };
      const graded = async (name: string, username: string) => {
        const id = await student(name, username);
        await answerBoth(id);
        await insertSubmission(db, { testId, studentId: id });
        for (const questionId of [choice, written]) {
          await insertGrade(db, { testId, questionId, studentId: id });
        }
        return id;
      };
      const alice = await graded("Alice Graded", "alice");
      const bob = await graded("Bob Graded", "bob");
      const gus = await graded("Gus Graded", "gus");
      const cara = await student("Cara Waiting", "cara");
      await answerBoth(cara);
      await insertSubmission(db, { testId, studentId: cara });
      const dan = await student("Dan Writing", "dan");
      await insertTestStart(db, {
        testId,
        studentId: dan,
        startedAt: new Date(),
      });
      await insertAnswer(db, {
        testId,
        questionId: written,
        studentId: dan,
        answer: { type: "free_text", text: "x" },
      });
      const eve = await student("Eve Notstarted", "eve");
      const fay = await graded("Fay Redo", "fay");
      await insertRedoRequest(db, { testId, studentId: fay });
      return { courseId, testId, alice, bob, gus, cara, dan, eve, fay };
    });
    const { courseId, testId } = seeded;
    const submissionsUrl = `/admin/courses/${courseId}/tests/${testId}/submissions`;

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(submissionsUrl);
    const pinned = page.getByTestId("submissions-pinned");
    const tick = (name: string) =>
      page.getByRole("checkbox", { name: `Select ${name}`, exact: true });
    const selectAll = page.getByRole("checkbox", {
      name: "Select all graded students",
    });
    const releaseToSelected = page.getByRole("button", {
      name: "Release to selected",
    });
    const dialog = page.getByRole("dialog", { name: /Release grades · / });

    // Then the narrow column titles hold one line beside the tick-box column
    const strip = page.getByTestId("submissions-header-strip");
    for (const title of ["Written & photo", "Total"]) {
      await expectSingleLine(strip.getByText(title, { exact: true }));
      await expectNotClipped(strip.getByText(title, { exact: true }));
    }

    // And only the graded students whose grade is hidden can be ticked
    await expect(selectAll).toBeEnabled();
    await expect(selectAll).not.toBeChecked();
    await expect(tick("Alice Graded")).toBeEnabled();
    await expect(tick("Bob Graded")).toBeEnabled();
    await expect(tick("Gus Graded")).toBeEnabled();
    for (const name of [
      "Cara Waiting",
      "Dan Writing",
      "Eve Notstarted",
      "Fay Redo",
    ]) {
      await expect(tick(name)).toBeDisabled();
    }
    await expect(releaseToSelected).toBeDisabled();
    await expect(pinned.getByText(/\d+ selected/)).toHaveCount(0);

    // When she ticks Alice
    await tick("Alice Graded").click();

    // Then the pinned block counts her and the header box is part-ticked
    await expect(pinned.getByText("1 selected")).toBeVisible();
    await expect(selectAll).toHaveAttribute("aria-checked", "mixed");
    await expect(selectAll.locator("svg")).toHaveClass(/lucide-minus/);

    // When a chip hides Alice's row
    const chips = page.getByRole("group", { name: "Filter by status" });
    await chips.getByRole("button", { name: /^Waiting \d+$/ }).click();

    // Then her tick still counts
    await expect(rowOf(page, seeded.alice)).toHaveCount(0);
    await expect(pinned.getByText("1 selected")).toBeVisible();
    await chips.getByRole("button", { name: /^All \d+$/ }).click();

    // And a reload forgets every tick
    await page.reload();
    await expect(tick("Alice Graded")).not.toBeChecked();
    await expect(pinned.getByText(/\d+ selected/)).toHaveCount(0);

    // When she ticks Alice and opens Release to selected
    await tick("Alice Graded").click();
    await releaseToSelected.click();

    // Then the dialog is in chosen mode with Alice ticked
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("radio", { name: /Only chosen students/ }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("checkbox", { name: /Alice Graded/ }),
    ).toBeChecked();
    await expect(
      dialog.getByRole("button", { name: "Release to 1 student" }),
    ).toBeVisible();

    // When she cancels
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    // Then her tick stays and nothing was released
    await expect(tick("Alice Graded")).toBeChecked();
    await expect(pinned.getByText("1 selected")).toBeVisible();
    await expect(rowOf(page, seeded.alice).getByTestId("cell-see")).toHaveText(
      "Nothing yet",
    );
    expect(await releasedAtOf(testId, seeded.alice)).toBeNull();

    // When she also ticks Bob and a redo is requested for Bob before she presses Release
    await tick("Bob Graded").click();
    await expect(pinned.getByText("2 selected")).toBeVisible();
    await releaseToSelected.click();
    await expect(
      dialog.getByRole("button", { name: "Release to 2 students" }),
    ).toBeVisible();
    await withDb((db) =>
      insertRedoRequest(db, { testId, studentId: seeded.bob }),
    );
    await dialog.getByRole("button", { name: "Release to 2 students" }).click();

    // Then the dialog stays open and the refusal names Bob under Open redo
    await expect(dialog.getByText(/Open redo: Bob Graded/)).toBeVisible();
    expect(await releasedAtOf(testId, seeded.alice)).toBeNull();
    expect(await releasedAtOf(testId, seeded.bob)).toBeNull();

    // When she cancels and opens Release to selected again
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await releaseToSelected.click();

    // Then Bob is not ticked, is listed under his status and only Alice counts
    await expect(
      dialog.getByRole("checkbox", { name: /Bob Graded/ }),
    ).not.toBeChecked();
    await expect(
      dialog.locator("label", { hasText: "Bob Graded" }),
    ).toContainText("Redo requested");
    await expect(
      dialog.getByRole("button", { name: "Release to 1 student" }),
    ).toBeVisible();

    // When she releases
    await dialog.getByRole("button", { name: "Release to 1 student" }).click();

    // Then the dialog closes, the pinned block reports the release and the ticks are gone
    await expect(dialog).toBeHidden();
    await expect(pinned.getByText("Released to 1 student.")).toBeVisible();
    await expect(pinned.getByText(/\d selected/)).toHaveCount(0);
    await expect(rowOf(page, seeded.alice).getByTestId("cell-see")).toHaveText(
      "Grade",
    );
    await expect(tick("Alice Graded")).toBeDisabled();
    await expect(tick("Bob Graded")).toBeDisabled();
    expect(await releasedAtOf(testId, seeded.alice)).not.toBeNull();
    expect(await releasedAtOf(testId, seeded.bob)).toBeNull();
    expect(await releasedAtOf(testId, seeded.gus)).toBeNull();

    // When she uses the header box
    await selectAll.click();

    // Then only Gus is ticked and the result line is gone
    await expect(tick("Gus Graded")).toBeChecked();
    await expect(pinned.getByText("1 selected")).toBeVisible();
    await expect(pinned.getByText("Released to 1 student.")).toHaveCount(0);
    await expect(selectAll).toHaveAttribute("aria-checked", "true");

    // When she clicks it again
    await selectAll.click();

    // Then nothing is ticked
    await expect(tick("Gus Graded")).not.toBeChecked();
    await expect(releaseToSelected).toBeDisabled();

    // When she ticks everyone with the header box and releases with the correct answers
    await selectAll.click();
    await releaseToSelected.click();
    await dialog
      .getByRole("checkbox", { name: /Also show correct answers/ })
      .click();
    await dialog.getByRole("button", { name: "Release to 1 student" }).click();
    await expect(dialog).toBeHidden();

    // Then Alice and Gus read Grade + answers and the waiting student Answers only
    await expect(rowOf(page, seeded.alice).getByTestId("cell-see")).toHaveText(
      "Grade + answers",
    );
    await expect(rowOf(page, seeded.gus).getByTestId("cell-see")).toHaveText(
      "Grade + answers",
    );
    await expect(rowOf(page, seeded.cara).getByTestId("cell-see")).toHaveText(
      "Answers only",
    );

    // And no box can be ticked and Release to selected is disabled
    await expect(page.getByRole("checkbox")).toHaveCount(8);
    for (const box of await page.getByRole("checkbox").all()) {
      await expect(box).toBeDisabled();
    }
    await expect(releaseToSelected).toBeDisabled();

    // And Settings says when the correct answers were released
    await page.goto(`/admin/courses/${courseId}/tests/${testId}/settings`);
    await expect(
      page.locator('li[aria-label="Correct answers"]'),
    ).toContainText(/Released \d{1,2} [A-Z][a-z]{2} \d{4}/);
    await page.close();
  });

  test("choosing Whole test inside the dialog releases every grade and removes the tick boxes and Release to selected without a reload", async () => {
    test.setTimeout(120_000);

    // Given a test whose grades are hidden, with two graded students
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Quiz",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const questionId = await insertQuestion(db, testId, { order: 1 });
      const graded = async (name: string, username: string) => {
        const studentId = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
        await insertSubmission(db, { testId, studentId });
        await insertGrade(db, { testId, questionId, studentId });
        return studentId;
      };
      const ann = await graded("Ann Graded", "ann");
      const ben = await graded("Ben Graded", "ben");
      return { courseId, testId, ann, ben };
    });

    // When she ticks one student, opens Release to selected and switches to Whole test
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );
    await page.getByRole("checkbox", { name: "Select Ann Graded" }).click();
    await page.getByRole("button", { name: "Release to selected" }).click();
    const dialog = page.getByRole("dialog", { name: /Release grades · / });
    await dialog.getByRole("radio", { name: /Whole test/ }).click();
    await dialog.getByRole("button", { name: "Release", exact: true }).click();

    // Then both rows read Grade and no tick box or Release to selected is left
    await expect(dialog).toBeHidden();
    await expect(rowOf(page, seeded.ann).getByTestId("cell-see")).toHaveText(
      "Grade",
    );
    await expect(rowOf(page, seeded.ben).getByTestId("cell-see")).toHaveText(
      "Grade",
    );
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Release to selected" }),
    ).toHaveCount(0);

    // And the grades are released for the whole test
    const releasedAt = await withDb(async (db) => {
      const test = await db.collection("test").findOne({ id: seeded.testId });
      return test?.gradesReleasedAt ?? null;
    });
    expect(releasedAt).not.toBeNull();
    await page.close();
  });

  test("an expired timed attempt and a blank hand-in can be ticked and released, which hands the attempt in and opens both grades", async () => {
    test.setTimeout(120_000);

    // Given a one-minute test of one choice question, a student whose attempt ran out 10 minutes ago and one who handed in nothing
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Timed",
        schoolId,
        timeLimitMinutes: 1,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const rightId = crypto.randomUUID();
      const questionId = await insertQuestion(db, testId, {
        order: 1,
        type: "single_select",
        options: [
          { id: rightId, text: "Right", isCorrect: true },
          { id: crypto.randomUUID(), text: "Wrong", isCorrect: false },
        ],
      });
      const student = async (name: string, username: string) => {
        const studentId = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId });
        return studentId;
      };
      const hana = await student("Hana Expired", "hana");
      await insertTestStart(db, {
        testId,
        studentId: hana,
        startedAt: new Date(Date.now() - 10 * MINUTE_MS),
      });
      await insertAnswer(db, {
        testId,
        questionId,
        studentId: hana,
        answer: { type: "mc", selectedIds: [rightId] },
      });
      const ivan = await student("Ivan Blank", "ivan");
      await insertSubmission(db, { testId, studentId: ivan });
      return { courseId, testId, hana, ivan };
    });

    // When the teacher opens the tab
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );

    // Then the expired attempt reads dashes with its box enabled, and the blank hand-in totals 0
    const hana = rowOf(page, seeded.hana);
    await expect(hana.getByTestId("cell-choice")).toHaveText("—");
    await expect(hana.getByTestId("cell-total")).toHaveText("—");
    await expect(
      page.getByRole("checkbox", { name: "Select Hana Expired" }),
    ).toBeEnabled();
    await expect(rowOf(page, seeded.ivan).getByTestId("cell-total")).toHaveText(
      "0/100",
    );

    // When she ticks both and releases
    await page.getByRole("checkbox", { name: "Select Hana Expired" }).click();
    await page.getByRole("checkbox", { name: "Select Ivan Blank" }).click();
    await page.getByRole("button", { name: "Release to selected" }).click();
    const dialog = page.getByRole("dialog", { name: /Release grades · / });
    await dialog.getByRole("button", { name: "Release to 2 students" }).click();
    await expect(dialog).toBeHidden();

    // Then both read Grade, the expired attempt shows its score after the hand-in and nobody can be ticked
    await expect(hana.getByTestId("cell-see")).toHaveText("Grade");
    await expect(rowOf(page, seeded.ivan).getByTestId("cell-see")).toHaveText(
      "Grade",
    );
    await expect(hana.getByTestId("cell-choice")).toHaveText("1 / 1");
    await expect(hana.getByTestId("cell-total")).not.toHaveText("—");
    await expect(
      page.getByRole("checkbox", { name: "Select Hana Expired" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("checkbox", { name: "Select Ivan Blank" }),
    ).toBeDisabled();

    // And each has a stored hand-in with the grade opened
    expect(await releasedAtOf(seeded.testId, seeded.hana)).not.toBeNull();
    expect(await releasedAtOf(seeded.testId, seeded.ivan)).not.toBeNull();
    await page.close();
  });

  test("a practice test offers no tick boxes and no Release to selected", async () => {
    // Given a practice test with a hand-in, where only the practice flag keeps grades from being released
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Drill",
        schoolId,
        isPractice: true,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const questionId = await insertQuestion(db, testId, { order: 1 });
      const studentId = await insertStudent(db, {
        name: "Pia Practice",
        username: "pia",
        schoolIds: [schoolId],
      });
      await enroll(db, { courseId, studentId });
      await insertAnswer(db, {
        testId,
        questionId,
        studentId,
        answer: { type: "free_text", text: "x" },
      });
      await insertSubmission(db, { testId, studentId });
      return { courseId, testId };
    });

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );
    await expect(
      page.getByRole("heading", { name: "Students (1)" }),
    ).toBeVisible();

    // Then there is nothing to tick
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Release to selected" }),
    ).toHaveCount(0);
    await page.close();
  });
});

test.describe("Redo requested", () => {
  test.describe.configure({ mode: "serial" });

  let own: OwnSchool;
  test.beforeAll(async ({ browser }) => {
    own = await createOwnSchool(browser, "test-submissions-redo");
  });
  test.afterAll(async () => {
    await own?.remove();
  });

  const rowOf = (page: Page, studentId: string): Locator =>
    page.getByTestId(`submission-row-${studentId}`);

  test("a student with an open redo reads Redo requested with dashes, a note, no button and no tick box, in her own chip and group, and counts nowhere else", async () => {
    test.setTimeout(180_000);

    // Given a test that shows nothing, with Fay graded and her redo open, Wanda waiting, Stella writing and Nora not started
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, {
        title: "Midterm",
        schoolId,
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      const choice = await insertQuestion(db, testId, {
        order: 1,
        type: "single_select",
        options: [
          { id: crypto.randomUUID(), text: "Right", isCorrect: true },
          { id: crypto.randomUUID(), text: "Wrong", isCorrect: false },
        ],
      });
      const written = await insertQuestion(db, testId, { order: 2 });
      const student = async (name: string, username: string) => {
        const id = await insertStudent(db, {
          name,
          username,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId: id });
        return id;
      };
      const answerBoth = async (studentId: string) => {
        await insertAnswer(db, {
          testId,
          questionId: choice,
          studentId,
          answer: { type: "mc", selectedIds: [] },
        });
        await insertAnswer(db, {
          testId,
          questionId: written,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
      };
      const fay = await student("Fay Redo", "redofay");
      await answerBoth(fay);
      await insertSubmission(db, { testId, studentId: fay });
      for (const questionId of [choice, written]) {
        await insertGrade(db, { testId, questionId, studentId: fay });
      }
      await insertRedoRequest(db, { testId, studentId: fay });
      const wanda = await student("Wanda Waiting", "redowanda");
      await answerBoth(wanda);
      await insertSubmission(db, { testId, studentId: wanda });
      const stella = await student("Stella Writing", "redostella");
      await insertTestStart(db, {
        testId,
        studentId: stella,
        startedAt: new Date(),
      });
      await insertAnswer(db, {
        testId,
        questionId: written,
        studentId: stella,
        answer: { type: "free_text", text: "x" },
      });
      const nora = await student("Nora Notstarted", "redonora");
      return { courseId, testId, fay, wanda, stella, nora };
    });
    const url = `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`;

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(url);
    const chips = page.getByRole("group", { name: "Filter by status" });
    const fay = rowOf(page, seeded.fay);

    // Then Fay reads Redo requested with dashes, the note and no button, and her tick box is disabled
    await expect(
      fay.getByText("Redo requested", { exact: true }),
    ).toBeVisible();
    await expect(fay).toContainText("Grades kept until the redo is handed in");
    for (const cell of ["cell-choice", "cell-written", "cell-total"]) {
      await expect(fay.getByTestId(cell)).toHaveText("—");
    }
    await expect(fay.getByTestId("cell-see")).toHaveText("Nothing yet");
    await expect(fay.getByRole("link")).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Select Fay Redo" }),
    ).toBeDisabled();

    // And her chip sits between Still writing and Not started
    await expect(chips.getByRole("button")).toHaveText([
      "All4",
      "Waiting1",
      "Graded0",
      "Still writing1",
      "Redo requested1",
      "Not started1",
    ]);

    // And she counts nowhere else: one of four submitted, and the By question line counts one student
    await expect(page.getByText("Across the 1 submitted")).toBeVisible();
    await page.goto(`/admin/courses/${seeded.courseId}/tests/${seeded.testId}`);
    await expect(page.getByText("1 of 4 submitted")).toBeVisible();
    await page.goto(url);

    // When the teacher presses her chip
    await chips.getByRole("button", { name: /^Redo requested 1$/ }).click();

    // Then her row shows alone
    await expect(page.locator('[data-testid^="submission-row-"]')).toHaveCount(
      1,
    );
    await expect(fay).toBeVisible();

    // When her old hand-in was released to her alone
    await withDb((db) =>
      db
        .collection("test_submission")
        .updateOne(
          { testId: seeded.testId, studentId: seeded.fay, deletedAt: null },
          { $set: { releasedAt: new Date(), releasedBy: "seed" } },
        ),
    );
    await page.goto(url);

    // Then she still reads Redo requested and Students see says Grade
    await expect(
      fay.getByText("Redo requested", { exact: true }),
    ).toBeVisible();
    await expect(fay.getByTestId("cell-see")).toHaveText("Grade");

    // When the correct answers are released too
    await withDb((db) =>
      db
        .collection("test")
        .updateOne(
          { id: seeded.testId },
          { $set: { correctAnswersReleasedAt: new Date() } },
        ),
    );
    await page.reload();

    // Then Students see says Grade + answers
    await expect(fay.getByTestId("cell-see")).toHaveText("Grade + answers");
    await page.close();
  });

  test("with no open redo there is no Redo requested chip, and a practice test ignores the flag", async () => {
    // Given a test with a writing student and a practice test whose student has a redo flag
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const normal = await insertTest(db, courseId, {
        title: "Normal",
        schoolId,
      });
      const practice = await insertTest(db, courseId, {
        title: "Drill",
        schoolId,
        isPractice: true,
      });
      const normalQuestion = await insertQuestion(db, normal, { order: 1 });
      const practiceQuestion = await insertQuestion(db, practice, { order: 1 });
      const studentId = await insertStudent(db, {
        name: "Pia Practice",
        username: "redopia",
        schoolIds: [schoolId],
      });
      await enroll(db, { courseId, studentId });
      for (const [testId, questionId] of [
        [normal, normalQuestion],
        [practice, practiceQuestion],
      ]) {
        await insertTestStart(db, {
          testId,
          studentId,
          startedAt: new Date(),
        });
        await insertAnswer(db, {
          testId,
          questionId,
          studentId,
          answer: { type: "free_text", text: "x" },
        });
      }
      await insertSubmission(db, { testId: practice, studentId });
      await insertRedoRequest(db, { testId: practice, studentId });
      return { courseId, normal, practice, studentId };
    });
    const page = await own.context.newPage();

    // When the teacher opens the test without a redo
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.normal}/submissions`,
    );

    // Then no Redo requested chip is shown
    await expect(
      page
        .getByRole("group", { name: "Filter by status" })
        .getByRole("button", { name: /^Still writing 1$/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Redo requested/ }),
    ).toHaveCount(0);

    // When the teacher opens the practice test
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.practice}/submissions`,
    );

    // Then she reads Still writing and there is no Redo requested chip
    const row = rowOf(page, seeded.studentId);
    await expect(row.getByText("Still writing", { exact: true })).toBeVisible();
    await expect(row).toContainText("1 of 1 answered");
    await expect(
      page.getByRole("button", { name: /^Redo requested/ }),
    ).toHaveCount(0);
    await page.close();
  });

  test("with more than 10 students the Redo requested group gets a bar between Still writing and Not started", async () => {
    // Given eleven students: one writing, one with an open redo, nine not started
    const schoolId = own.schoolId;
    const seeded = await withDb(async (db) => {
      await clearSchoolData(db, schoolId);
      const courseId = await insertCourse(db, { title: "Course", schoolId });
      const testId = await insertTest(db, courseId, { title: "Big", schoolId });
      const questionId = await insertQuestion(db, testId, { order: 1 });
      const ids: string[] = [];
      for (let i = 0; i < 11; i++) {
        const studentId = await insertStudent(db, {
          name: `Student ${String(i).padStart(2, "0")}`,
          username: `redobar${i}`,
          schoolIds: [schoolId],
        });
        await enroll(db, { courseId, studentId });
        ids.push(studentId);
      }
      await insertTestStart(db, {
        testId,
        studentId: ids[0] ?? "",
        startedAt: new Date(),
      });
      await insertAnswer(db, {
        testId,
        questionId,
        studentId: ids[0] ?? "",
        answer: { type: "free_text", text: "x" },
      });
      await insertAnswer(db, {
        testId,
        questionId,
        studentId: ids[1] ?? "",
        answer: { type: "free_text", text: "x" },
      });
      await insertSubmission(db, { testId, studentId: ids[1] ?? "" });
      await insertGrade(db, { testId, questionId, studentId: ids[1] ?? "" });
      await insertRedoRequest(db, { testId, studentId: ids[1] ?? "" });
      return { courseId, testId };
    });

    // When the teacher opens the Submissions tab
    const page = await own.context.newPage();
    await page.goto(
      `/admin/courses/${seeded.courseId}/tests/${seeded.testId}/submissions`,
    );

    // Then the bars read Still writing, Redo requested, Not started in that order
    await expect(
      page.getByText(/^(Still writing|Redo requested|Not started) · \d+/),
    ).toHaveText([
      "Still writing · 1",
      "Redo requested · 1",
      "Not started · 9",
    ]);
    await page.close();
  });
});
