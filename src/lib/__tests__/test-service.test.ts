/** biome-ignore-all lint/style/noNonNullAssertion: this is test */
import { CourseService } from "src/lib/course-service";
import { QuestionService } from "src/lib/question-service";
import { buildTestService } from "src/tests/build-test-service";
import { TEST_SCHOOL_ID, withTestDb } from "src/tests/create-test-db";
import { describe, expect, it } from "vitest";

const dbIt = withTestDb(it);

describe("TestService", () => {
  dbIt(
    "should create a test with default visibility settings",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      const test = await testService.createTest(course.id, {
        title: "Test 1",
        description: "Test description",
        createdBy: "admin",
      });

      expect(test.showCorrectAnswerAfterSubmit).toBe(true);
      expect(test.showGradeAfterSubmit).toBe(true);
      expect(test.correctAnswersReleasedAt).toBeNull();
      expect(test.gradesReleasedAt).toBeNull();
    },
  );

  dbIt(
    "should create a test with custom visibility settings",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      const test = await testService.createTest(course.id, {
        title: "Test 2",
        description: "Test description",
        createdBy: "admin",
        showCorrectAnswerAfterSubmit: false,
        showGradeAfterSubmit: false,
      });

      expect(test.showCorrectAnswerAfterSubmit).toBe(false);
      expect(test.showGradeAfterSubmit).toBe(false);
    },
  );

  dbIt(
    "should add questions then release grades and correct answers",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);
      const questionService = new QuestionService(db, buildTestService(db));

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      const test = await testService.createTest(course.id, {
        title: "Test 3",
        description: "",
        createdBy: "admin",
      });

      await questionService.addQuestion(test.id, {
        title: "Q1",
        content: "Content",
        createdBy: "admin",
        type: "free_text",
      });

      // Initially not released
      const before = await testService.getTest(test.id);
      expect(before?.gradesReleasedAt).toBeNull();

      await testService.releaseGrades(test.id, "admin");
      await testService.releaseCorrectAnswers(test.id, "admin");

      const after = await testService.getTest(test.id);
      expect(after).not.toBeNull();
      expect(after?.gradesReleasedAt).toBeInstanceOf(Date);
      expect(after?.correctAnswersReleasedAt).toBeInstanceOf(Date);
    },
  );

  dbIt(
    "lists tests created in the same millisecond newest id first, every time",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);
      const course = await courseService.createCourse({
        title: "Course",
        description: "",
        createdBy: "admin",
      });
      const first = await testService.createTest(course.id, {
        title: "First",
        description: "",
        createdBy: "admin",
      });
      const second = await testService.createTest(course.id, {
        title: "Second",
        description: "",
        createdBy: "admin",
      });
      // Equal creation times with known ids make the tie the only thing ordering them
      await db
        .collection("test")
        .updateOne({ id: first.id }, { $set: { id: "id-a" } });
      await db
        .collection("test")
        .updateOne({ id: second.id }, { $set: { id: "id-b" } });
      await db
        .collection("test")
        .updateMany({}, { $set: { createdAt: new Date(0) } });

      const listed = await testService.listTests(course.id);
      const all = await testService.listAllTests();

      expect(listed.map((t) => t.id)).toEqual(["id-b", "id-a"]);
      expect(all.map((t) => t.id)).toEqual(["id-b", "id-a"]);
    },
  );

  dbIt("should soft delete a test and hide it from queries", async ({ db }) => {
    const courseService = new CourseService(db, TEST_SCHOOL_ID);
    const testService = buildTestService(db);

    const course = await courseService.createCourse({
      title: "Course",
      description: "Desc",
      createdBy: "admin",
    });

    const test = await testService.createTest(course.id, {
      title: "Test to delete",
      description: "Desc",
      createdBy: "admin",
    });

    // Verify it exists in list
    let list = await testService.listTests(course.id);
    expect(list).toHaveLength(1);

    // Soft delete it
    await testService.deleteTest(test.id, "admin");

    // Verify it's hidden from list
    list = await testService.listTests(course.id);
    expect(list).toHaveLength(0);

    // Verify it's hidden from getTest
    const fetched = await testService.getTest(test.id);
    expect(fetched).toBeNull();
  });

  dbIt(
    "updateTestSettings overwrites both visibility flags",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: true,
      });

      await testService.updateTestSettings(test.id, {
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
        timeLimitMinutes: null,
        isPractice: false,
        answerRevealMode: "diff",
        updatedBy: "admin2",
      });

      const after = await testService.getTest(test.id);
      expect(after?.showGradeAfterSubmit).toBe(false);
      expect(after?.showCorrectAnswerAfterSubmit).toBe(false);
    },
  );

  dbIt(
    "updateTestSettings persists isPractice: true and it stays marked after a re-fetch",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
      });

      await testService.updateTestSettings(test.id, {
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: true,
        timeLimitMinutes: null,
        isPractice: true,
        answerRevealMode: "diff",
        updatedBy: "admin",
      });

      const after = await testService.getTest(test.id);
      expect(after?.isPractice).toBe(true);
    },
  );

  dbIt(
    "updateTestSettings rejects turning on practice mode while a time limit is set",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
      });

      await expect(
        testService.updateTestSettings(test.id, {
          showGradeAfterSubmit: true,
          showCorrectAnswerAfterSubmit: true,
          timeLimitMinutes: 30,
          isPractice: true,
          answerRevealMode: "diff",
          updatedBy: "admin",
        }),
      ).rejects.toThrow("A practice test cannot have a time limit.");
    },
  );

  dbIt("updateTestSettings persists a positive time limit", async ({ db }) => {
    const courseService = new CourseService(db, TEST_SCHOOL_ID);
    const testService = buildTestService(db);

    const course = await courseService.createCourse({
      title: "Course",
      description: "Desc",
      createdBy: "admin",
    });
    const test = await testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
    });

    await testService.updateTestSettings(test.id, {
      showGradeAfterSubmit: true,
      showCorrectAnswerAfterSubmit: true,
      timeLimitMinutes: 30,
      isPractice: false,
      answerRevealMode: "diff",
      updatedBy: "admin",
    });

    const after = await testService.getTest(test.id);
    expect(after?.timeLimitMinutes).toBe(30);
  });

  dbIt(
    "updateTestSettings clears the time limit back to untimed (null)",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
      });

      await testService.updateTestSettings(test.id, {
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: true,
        timeLimitMinutes: 30,
        isPractice: false,
        answerRevealMode: "diff",
        updatedBy: "admin",
      });
      await testService.updateTestSettings(test.id, {
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: true,
        timeLimitMinutes: null,
        isPractice: false,
        answerRevealMode: "diff",
        updatedBy: "admin",
      });

      const after = await testService.getTest(test.id);
      expect(after?.timeLimitMinutes).toBeNull();
    },
  );

  dbIt("a newly created test is untimed by default", async ({ db }) => {
    const courseService = new CourseService(db, TEST_SCHOOL_ID);
    const testService = buildTestService(db);

    const course = await courseService.createCourse({
      title: "Course",
      description: "Desc",
      createdBy: "admin",
    });
    const test = await testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
    });

    const fetched = await testService.getTest(test.id);
    expect(fetched?.timeLimitMinutes).toBeNull();
  });

  dbIt("a newly created test defaults to non-practice", async ({ db }) => {
    const courseService = new CourseService(db, TEST_SCHOOL_ID);
    const testService = buildTestService(db);

    const course = await courseService.createCourse({
      title: "Course",
      description: "Desc",
      createdBy: "admin",
    });
    const test = await testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
    });

    expect(test.isPractice).toBe(false);
  });

  dbIt(
    "a newly created test defaults to showing the correct answer plainly",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
      });

      expect(test.answerRevealMode).toBe("plain");
    },
  );

  dbIt(
    "a test that predates this field still shows the side-by-side comparison its students were already seeing",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
      });
      // Simulate a legacy row written before this field existed.
      await db
        .collection("test")
        .updateOne({ id: test.id }, { $unset: { answerRevealMode: "" } });

      const fetched = await testService.getTest(test.id);

      expect(fetched?.answerRevealMode).toBe("diff");
    },
  );

  dbIt(
    "createTest persists an explicit isPractice: true and it stays marked after a re-fetch",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Test",
        description: "",
        createdBy: "admin",
        isPractice: true,
      });

      expect(test.isPractice).toBe(true);

      const fetched = await testService.getTest(test.id);
      expect(fetched?.isPractice).toBe(true);
    },
  );

  dbIt(
    "createTest rejects a practice test that also has a time limit",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const course = await courseService.createCourse({
        title: "Course",
        description: "Desc",
        createdBy: "admin",
      });

      await expect(
        testService.createTest(course.id, {
          title: "Test",
          description: "",
          createdBy: "admin",
          isPractice: true,
          timeLimitMinutes: 30,
        }),
      ).rejects.toThrow("A practice test cannot have a time limit.");
    },
  );

  dbIt(
    "listAllTests should return every non-deleted test across all courses",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);

      const courseA = await courseService.createCourse({
        title: "Course A",
        description: "A",
        createdBy: "admin",
      });
      const courseB = await courseService.createCourse({
        title: "Course B",
        description: "B",
        createdBy: "admin",
      });

      const a1 = await testService.createTest(courseA.id, {
        title: "A1",
        description: "",
        createdBy: "admin",
      });
      const a2 = await testService.createTest(courseA.id, {
        title: "A2",
        description: "",
        createdBy: "admin",
      });
      const b1 = await testService.createTest(courseB.id, {
        title: "B1",
        description: "",
        createdBy: "admin",
      });

      await testService.deleteTest(a2.id, "admin");

      const all = await testService.listAllTests();
      const ids = all.map((t) => t.id).sort();

      expect(ids).toEqual([a1.id, b1.id].sort());
    },
  );
});

describe("Feature: releasing a test's grades and correct answers in one write", () => {
  dbIt(
    "stamps the grade release time, and the correct-answer time only when asked",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);
      const course = await courseService.createCourse({
        title: "Course",
        description: "",
        createdBy: "admin",
      });
      const withheld = {
        description: "",
        createdBy: "admin",
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      };
      const gradesOnly = await testService.createTest(course.id, {
        ...withheld,
        title: "Grades only",
      });
      const both = await testService.createTest(course.id, {
        ...withheld,
        title: "Both",
      });

      await testService.releaseGradesAndAnswers(gradesOnly.id, "admin", false);
      await testService.releaseGradesAndAnswers(both.id, "admin", true);

      const gradesOnlyAfter = await testService.getTest(gradesOnly.id);
      expect(gradesOnlyAfter?.gradesReleasedAt).toBeInstanceOf(Date);
      expect(gradesOnlyAfter?.correctAnswersReleasedAt).toBeNull();
      const bothAfter = await testService.getTest(both.id);
      expect(bothAfter?.gradesReleasedAt).toBeInstanceOf(Date);
      expect(bothAfter?.correctAnswersReleasedAt).toBeInstanceOf(Date);
    },
  );

  dbIt(
    "keeps the time of an earlier release instead of stamping a new one",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);
      const course = await courseService.createCourse({
        title: "Course",
        description: "",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Released before",
        description: "",
        createdBy: "admin",
        showGradeAfterSubmit: false,
        showCorrectAnswerAfterSubmit: false,
      });
      await testService.releaseGrades(test.id, "admin");
      await testService.releaseCorrectAnswers(test.id, "admin");
      const first = await testService.getTest(test.id);

      await new Promise((resolve) => setTimeout(resolve, 5));
      await testService.releaseGradesAndAnswers(test.id, "admin", true);

      const after = await testService.getTest(test.id);
      expect(after?.gradesReleasedAt).toEqual(first?.gradesReleasedAt);
      expect(after?.correctAnswersReleasedAt).toEqual(
        first?.correctAnswersReleasedAt,
      );
    },
  );

  dbIt(
    "keeps the first release time when the correct answers are released again",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);
      const course = await courseService.createCourse({
        title: "Course",
        description: "",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Answers released twice",
        description: "",
        createdBy: "admin",
        showCorrectAnswerAfterSubmit: false,
      });
      await testService.releaseCorrectAnswers(test.id, "admin");
      const first = await testService.getTest(test.id);

      await new Promise((resolve) => setTimeout(resolve, 5));
      await testService.releaseCorrectAnswers(test.id, "admin");

      const after = await testService.getTest(test.id);
      expect(first?.correctAnswersReleasedAt).toBeInstanceOf(Date);
      expect(after?.correctAnswersReleasedAt).toEqual(
        first?.correctAnswersReleasedAt,
      );
    },
  );

  dbIt(
    "stamps no time for a part that students already see on submit",
    async ({ db }) => {
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      const testService = buildTestService(db);
      const course = await courseService.createCourse({
        title: "Course",
        description: "",
        createdBy: "admin",
      });
      const test = await testService.createTest(course.id, {
        title: "Grades shown on submit",
        description: "",
        createdBy: "admin",
        showGradeAfterSubmit: true,
        showCorrectAnswerAfterSubmit: false,
      });

      await testService.releaseGradesAndAnswers(test.id, "admin", true);

      const after = await testService.getTest(test.id);
      expect(after?.gradesReleasedAt).toBeNull();
      expect(after?.correctAnswersReleasedAt).toBeInstanceOf(Date);
    },
  );
});

/**
 * Feature: a school admin can never open another school's test by id
 * As a school admin
 * I want a test id that belongs to another school to resolve to nothing
 * So that another school's test is never readable through mine
 */
describe("Feature: a school admin can never open another school's test by id", () => {
  dbIt(
    "getTest returns null for a test that belongs to another school",
    async ({ db }) => {
      // Given a test created in another school
      const foreignCourse = await new CourseService(
        db,
        "school-b",
      ).createCourse({
        title: "Foreign Course",
        description: "",
        createdBy: "admin",
      });
      const foreignTest = await buildTestService(db, "school-b").createTest(
        foreignCourse.id,
        { title: "Foreign Test", description: "", createdBy: "admin" },
      );

      // When the current school's bound service looks it up by id
      const testService = buildTestService(db);

      // Then it isn't found
      expect(await testService.getTest(foreignTest.id)).toBeNull();
    },
  );
});
