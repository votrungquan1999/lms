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
    await expect(gina.getByTestId("cell-total")).toHaveText("76");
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
    await expect(strip.getByText("Answers waiting 3")).toBeVisible();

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
});
