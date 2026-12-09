// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { Db } from "mongodb";
import { GradingCountService } from "src/lib/grading-count-service";
import { GradingMode } from "src/lib/grading-mode";
import { TestStatus } from "src/lib/test-status-service";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinishPanel } from "../finish-panel";
import { GradingRouteKind } from "../grading-page-body.type";
import { GradingPageShell } from "../grading-page-shell";
import { ReleaseStudentStatus } from "../release-students";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

/** A one-question written test; `practice` makes it a practice test. */
async function seedTest(practice = false) {
  const services = getTestServices();
  const course = await services.courseService.createCourse({
    title: "Course",
    description: "",
    createdBy: "admin",
  });
  const test = await services.testService.createTest(course.id, {
    title: "Quiz",
    description: "",
    createdBy: "admin",
    isPractice: practice,
  });
  const question = await services.questionService.addQuestion(test.id, {
    type: "free_text",
    title: "Q1",
    content: "Q1",
    createdBy: "admin",
  });

  async function student(
    name: string,
    state: "graded" | "waiting" | "still-writing",
  ) {
    const doc = await services.studentService.createStudentDocument({
      authUserId: `auth-${name}`,
      username: name.toLowerCase(),
      name,
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(course.id, doc.id, "admin");
    await services.testStartService.recordStart(test.id, doc.id, new Date());
    await services.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId: doc.id,
      answer: { type: "free_text", text: `answer of ${name}` },
    });
    if (state === "still-writing") return doc;
    await services.testSubmissionService.submitTest(test.id, doc.id);
    if (state === "graded") {
      await services.gradeService.gradeQuestion({
        testId: test.id,
        questionId: question.id,
        studentId: doc.id,
        score: 80,
        feedback: "",
        gradedBy: "admin",
      });
    }
    return doc;
  }

  return { course, test, question, student };
}

type Seeded = Awaited<ReturnType<typeof seedTest>>;

async function renderDoneLink(
  seed: Seeded,
  mode: GradingMode,
  studentId: string,
) {
  render(
    await GradingPageShell({
      test: seed.test,
      courseId: seed.course.id,
      schoolId: TEST_SCHOOL_ID,
      routeKind: GradingRouteKind.Hub,
      selection: {
        mode,
        studentId,
        questionId: seed.question.id,
        done: true,
      },
    }),
  );
}

let db: Db;

describe("Feature: a done link opens the finish panel only while nothing is left to grade", () => {
  beforeEach(async () => {
    ({ db } = await setupTestDb());
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  for (const mode of [GradingMode.Student, GradingMode.Question]) {
    it(`${mode} mode: shows the grade panel while another student's hand-in waits`, async () => {
      // Given Ann graded and Bob's hand-in waiting
      const seed = await seedTest();
      const ann = await seed.student("Ann", "graded");
      await seed.student("Bob", "waiting");

      // When the teacher opens a done link on Ann
      await renderDoneLink(seed, mode, ann.id);

      // Then the grade panel shows, not the finish panel
      expect(screen.getByTestId("grade-card")).toBeInTheDocument();
      expect(screen.queryByTestId("finish-panel")).toBeNull();
    });

    it(`${mode} mode: shows the grade panel while nobody is graded`, async () => {
      // Given the only student still writing, so nothing waits and nobody is graded
      const seed = await seedTest();
      const cy = await seed.student("Cy", "still-writing");

      // When the teacher opens a done link on her
      await renderDoneLink(seed, mode, cy.id);

      // Then the grade panel shows, not the finish panel
      expect(screen.getByTestId("grade-card")).toBeInTheDocument();
      expect(screen.queryByTestId("finish-panel")).toBeNull();
    });

    it(`${mode} mode: shows neither the finish panel nor a grade panel on a practice test with every hand-in graded`, async () => {
      // Given a practice test where the teacher graded both hand-ins
      const seed = await seedTest(true);
      const ann = await seed.student("Ann", "graded");
      await seed.student("Bob", "graded");

      // When the teacher opens a done link on Ann
      await renderDoneLink(seed, mode, ann.id);

      // Then both count as graded, and the screen still shows the answer only
      const counts = await new GradingCountService(
        db,
        TEST_SCHOOL_ID,
      ).getCounts();
      expect(
        counts.pairs
          .filter((p) => p.testId === seed.test.id)
          .map((p) => p.status),
      ).toEqual([TestStatus.Graded, TestStatus.Graded]);
      expect(screen.getByText("answer of Ann")).toBeInTheDocument();
      expect(screen.queryByTestId("grade-card")).toBeNull();
      expect(screen.queryByTestId("finish-panel")).toBeNull();
    });
  }
});

describe("Feature: the finish panel names three graded students, then the rest as a count", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  it("lists three graded students then 'and 2 more', and the release line names three then '2 more'", async () => {
    // Given five graded students who cannot see their grades
    const names = ["Ann", "Bob", "Cy", "Di", "Eve"];
    const students = names.map((name) => ({
      id: name,
      name,
      storedName: name,
      username: name.toLowerCase(),
      status: ReleaseStudentStatus.Graded,
    }));

    // When the finish panel renders
    render(
      await FinishPanel({
        testTitle: "Quiz",
        backHref: "/admin/courses/c/tests/t",
        backLabel: "Quiz",
        students,
        testId: "t",
        courseId: "c",
        schoolId: TEST_SCHOOL_ID,
        routeKind: GradingRouteKind.Hub,
        offerCorrectAnswers: false,
        counts: {
          graded: 5,
          waiting: 0,
          stillWriting: 0,
          redoRequested: 0,
          notStarted: 0,
        },
        choiceQuestionCount: 0,
      }),
    );

    // Then the list names Ann, Bob and Cy, then counts the other two
    const panel = screen.getByTestId("finish-panel");
    const items = within(panel)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items).toEqual([
      "Ann @annGraded",
      "Bob @bobGraded",
      "Cy @cyGraded",
      "and 2 more",
    ]);
  });

  it("says one graded student can't see their grade, in the singular", async () => {
    // Given one graded student who cannot see their grade
    render(
      await FinishPanel({
        testTitle: "Quiz",
        backHref: "/admin/courses/c/tests/t",
        backLabel: "Quiz",
        students: [
          {
            id: "Ann",
            name: "Ann",
            storedName: "Ann",
            username: "ann",
            status: ReleaseStudentStatus.Graded,
          },
        ],
        testId: "t",
        courseId: "c",
        schoolId: TEST_SCHOOL_ID,
        routeKind: GradingRouteKind.Hub,
        offerCorrectAnswers: false,
        counts: {
          graded: 1,
          waiting: 0,
          stillWriting: 0,
          redoRequested: 0,
          notStarted: 0,
        },
        choiceQuestionCount: 0,
      }),
    );

    // Then the release line uses "their", not a gendered word
    expect(screen.getByTestId("finish-release")).toHaveTextContent(
      "1 graded student can't see their grade",
    );
  });

  it("says the grades are released once every graded student can see theirs", async () => {
    // Given two graded students who were both released
    const students = ["Ann", "Bob"].map((name) => ({
      id: name,
      name,
      storedName: name,
      username: name.toLowerCase(),
      status: ReleaseStudentStatus.Released,
    }));

    // When the finish panel renders
    render(
      await FinishPanel({
        testTitle: "Quiz",
        backHref: "/admin/courses/c/tests/t",
        backLabel: "Quiz",
        students,
        testId: "t",
        courseId: "c",
        schoolId: TEST_SCHOOL_ID,
        routeKind: GradingRouteKind.Hub,
        offerCorrectAnswers: false,
        counts: {
          graded: 2,
          waiting: 0,
          stillWriting: 0,
          redoRequested: 0,
          notStarted: 0,
        },
        choiceQuestionCount: 0,
      }),
    );

    // Then the panel reads "Grades released."
    expect(screen.getByTestId("finish-panel")).toHaveTextContent(
      "Grades released.",
    );
  });
});

describe("Feature: the finish panel names the next test before the teacher clicks", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  it("notes the next test's title and how many hand-ins wait on it", async () => {
    // Given Ann graded on this test and two hand-ins waiting on another test
    const seed = await seedTest();
    const ann = await seed.student("Ann", "graded");
    const other = await seedTest();
    await other.student("Bob", "waiting");
    await other.student("Cy", "waiting");

    // When the finish panel renders
    render(
      await FinishPanel({
        testTitle: "Quiz",
        backHref: "/admin/courses/c/tests/t",
        backLabel: "Quiz",
        students: [
          {
            id: ann.id,
            name: "Ann",
            storedName: "Ann",
            username: "ann",
            status: ReleaseStudentStatus.Graded,
          },
        ],
        testId: seed.test.id,
        courseId: seed.course.id,
        schoolId: TEST_SCHOOL_ID,
        routeKind: GradingRouteKind.Hub,
        offerCorrectAnswers: false,
        counts: {
          graded: 1,
          waiting: 0,
          stillWriting: 0,
          redoRequested: 0,
          notStarted: 0,
        },
        choiceQuestionCount: 0,
      }),
    );

    // Then the note under Next in To grade reads "<title> · 2 waiting"
    expect(screen.getByTestId("finish-panel")).toHaveTextContent(
      "Quiz · 2 waiting",
    );
  });
  it("links back under the same label and destination as the top-bar back link", async () => {
    // Given a finish panel handed the top bar's back link
    render(
      await FinishPanel({
        testTitle: "Quiz",
        backHref: "/admin/grading",
        backLabel: "To grade",
        students: [],
        testId: "t",
        courseId: "c",
        schoolId: TEST_SCHOOL_ID,
        routeKind: GradingRouteKind.Hub,
        offerCorrectAnswers: false,
        counts: {
          graded: 0,
          waiting: 0,
          stillWriting: 0,
          redoRequested: 0,
          notStarted: 0,
        },
        choiceQuestionCount: 0,
      }),
    );

    // Then the link reads and goes where the top-bar back link does
    const panel = within(screen.getByTestId("finish-panel"));
    expect(panel.getByRole("link", { name: "To grade" })).toHaveAttribute(
      "href",
      "/admin/grading",
    );
    expect(panel.queryByText("Back to test")).toBeNull();
  });
});
