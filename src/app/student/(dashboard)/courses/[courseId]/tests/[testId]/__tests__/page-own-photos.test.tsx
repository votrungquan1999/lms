// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getFakeS3,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentTestDetailPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
  cookies: vi.fn(),
}));

/** A test with one photo question and two enrolled students. */
async function seedPhotoTest() {
  const s = getTestServices();
  const course = await s.courseService.createCourse({
    title: "Course",
    description: "",
    createdBy: "admin-1",
  });
  const test = await s.testService.createTest(course.id, {
    title: "Photo test",
    description: "",
    createdBy: "admin-1",
    showGradeAfterSubmit: false,
  });
  const question = await s.questionService.addQuestion(test.id, {
    title: "Show your work",
    content: "Take a photo",
    createdBy: "admin-1",
    type: "image_answer",
  });
  const enroll = async (username: string) => {
    const student = await s.studentService.createStudentDocument({
      authUserId: `auth-${username}`,
      username,
      name: username,
      createdBy: "admin-1",
    });
    await s.enrollmentService.enrollStudent(course.id, student.id, "admin-1");
    return student.id;
  };
  const an = await enroll("an");
  const binh = await enroll("binh");
  const answerWithPhoto = (studentId: string, fileName: string) =>
    s.answerService.submitAnswer({
      testId: test.id,
      questionId: question.id,
      studentId,
      answer: {
        type: "image",
        mediaKeys: [`answers/${studentId}/${fileName}`],
      },
    });
  return { s, course, test, question, an, binh, answerWithPhoto };
}

/** Opens the test page as one student and returns everything the page hands to its components. */
async function openAs(studentId: string, courseId: string, testId: string) {
  signInAs(
    new StudentSession({
      email: "student@example.com",
      userId: `auth-${studentId}`,
      username: `u-${studentId}`,
      studentId,
      schoolId: TEST_SCHOOL_ID,
    }),
  );
  const ui = await StudentTestDetailPage({
    params: Promise.resolve({ courseId, testId }),
    searchParams: Promise.resolve({}),
  });
  cleanup();
  render(ui);
  return JSON.stringify(ui, (key, value) => {
    // React's own fields and component functions are not page data.
    if (key.startsWith("_")) return undefined;
    if (key === "type" && typeof value !== "string") return undefined;
    if (value instanceof Map) return [...value.entries()];
    if (value instanceof Set) return [...value];
    return value;
  });
}

function shownPhotoUrls() {
  return screen
    .queryAllByAltText("Your submitted work")
    .map((img) => img.getAttribute("src"));
}

describe("Feature: students see the photos they sent in", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await setupTestDb();
  });
  afterEach(async () => {
    await teardownTestDb();
  });

  it("shows a saved photo while the student can still answer", async () => {
    // Given a photo answer saved on a test not handed in
    const { course, test, an, answerWithPhoto } = await seedPhotoTest();
    await answerWithPhoto(an, "page-1.jpg");

    // When the student opens the test
    await openAs(an, course.id, test.id);

    // Then the photo itself shows, not only its count
    expect(shownPhotoUrls()).toEqual([
      `https://fake-s3.local/get/answers/${an}/page-1.jpg`,
    ]);
  });

  it("shows the photo after hand-in, before any grade is out", async () => {
    // Given a photo answer on a handed-in test
    const { s, course, test, an, answerWithPhoto } = await seedPhotoTest();
    await answerWithPhoto(an, "page-1.jpg");
    await s.testSubmissionService.submitTest(test.id, an);

    // When the student opens the test
    await openAs(an, course.id, test.id);

    // Then the photo shows under Your Answer
    expect(shownPhotoUrls()).toEqual([
      `https://fake-s3.local/get/answers/${an}/page-1.jpg`,
    ]);
  });

  it("hands the page none of the teacher's marks, score or feedback until grades are released", async () => {
    // Given a graded photo with drawn and typed marks, feedback on the question and on the test
    const { s, course, test, question, an, answerWithPhoto } =
      await seedPhotoTest();
    await answerWithPhoto(an, "page-1.jpg");
    await s.testSubmissionService.submitTest(test.id, an);
    await s.annotationService.saveAnnotations({
      testId: test.id,
      questionId: question.id,
      studentId: an,
      gradedBy: "admin-1",
      annotations: [
        {
          mediaKey: `answers/${an}/page-1.jpg`,
          strokes: [{ color: "#16a34a", points: [{ x: 0.123, y: 0.456 }] }],
          texts: [{ x: 0.2, y: 0.3, text: "typed-mark", color: "#2563eb" }],
        },
      ],
    });
    await s.gradeService.gradeQuestion({
      testId: test.id,
      questionId: question.id,
      studentId: an,
      score: 37,
      feedback: "question-feedback",
      gradedBy: "admin-1",
    });
    await s.testFeedbackService.setTestFeedback({
      testId: test.id,
      studentId: an,
      feedback: "test-feedback",
      gradedBy: "admin-1",
    });
    const teacherWork = [
      "#16a34a",
      "0.123",
      "typed-mark",
      '"score":37',
      "question-feedback",
      "test-feedback",
    ];

    // When the student opens the test before release
    const before = await openAs(an, course.id, test.id);

    // Then the photo is there and nothing the teacher made is
    expect(shownPhotoUrls()).toHaveLength(1);
    expect(teacherWork.filter((work) => before.includes(work))).toEqual([]);

    // And once released, the same page data carries all of it
    await s.testService.releaseGrades(test.id, "admin-1");
    const after = await openAs(an, course.id, test.id);
    expect(shownPhotoUrls()).toHaveLength(1);
    expect(teacherWork.filter((work) => after.includes(work))).toEqual(
      teacherWork,
    );
  });

  it("makes links only for the signed-in student's own photos", async () => {
    // Given two students who each answered the same question with a photo
    const { course, test, an, binh, answerWithPhoto } = await seedPhotoTest();
    await answerWithPhoto(an, "an.jpg");
    await answerWithPhoto(binh, "binh.jpg");
    const makeLink = vi.spyOn(getFakeS3(), "getPresignedDownloadUrl");

    // When one of them opens the test
    const pageData = await openAs(binh, course.id, test.id);

    // Then the only link made is for that student's photo
    expect(makeLink.mock.calls).toEqual([[`answers/${binh}/binh.jpg`]]);
    expect(pageData).not.toContain("an.jpg");
  });
});
