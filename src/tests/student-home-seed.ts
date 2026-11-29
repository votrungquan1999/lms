import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import { getTestServices, signInAs } from "src/tests/render-server-page";

/** Signs in a fresh student of the default school who is enrolled in one course. */
export async function seedStudentInCourse(courseTitle = "Algebra I") {
  const services = getTestServices();
  const student = await services.studentService.createStudentDocument({
    authUserId: "auth-1",
    username: "student-1",
    name: "Student One",
    createdBy: "self-signup",
  });
  signInAs(
    new StudentSession({
      email: "student@example.com",
      userId: "auth-1",
      username: "student-1",
      studentId: student.id,
      schoolId: TEST_SCHOOL_ID,
    }),
  );
  const course = await services.courseService.createCourse({
    title: courseTitle,
    description: "",
    createdBy: "admin-1",
  });
  await services.enrollmentService.enrollStudent(
    course.id,
    student.id,
    "admin-1",
  );
  return { services, student, course };
}

/** Adds a test with `questions` free-text questions to a course. */
export async function addTest(
  services: ReturnType<typeof getTestServices>,
  courseId: string,
  title: string,
  options: {
    questions?: number;
    description?: string;
    timeLimitMinutes?: number;
    isPractice?: boolean;
  } = {},
) {
  const test = await services.testService.createTest(courseId, {
    title,
    description: options.description ?? "",
    createdBy: "admin-1",
    showGradeAfterSubmit: false,
    ...(options.timeLimitMinutes !== undefined && {
      timeLimitMinutes: options.timeLimitMinutes,
    }),
    ...(options.isPractice && { isPractice: true }),
  });
  const questions = [];
  for (let i = 0; i < (options.questions ?? 2); i++) {
    questions.push(
      await services.questionService.addQuestion(test.id, {
        title: `Q${i + 1}`,
        content: "Explain",
        createdBy: "admin-1",
        type: "free_text",
      }),
    );
  }
  return { test, questions };
}

/**
 * Has the student answer every question of a test, hand it in, and gets every
 * answer graded with `score`. Nothing is released.
 */
export async function handInAndGrade(
  services: ReturnType<typeof getTestServices>,
  studentId: string,
  added: Awaited<ReturnType<typeof addTest>>,
  score: number,
) {
  for (const question of added.questions) {
    await services.answerService.submitAnswer({
      testId: added.test.id,
      questionId: question.id,
      studentId,
      answer: { type: "free_text", text: "my answer" },
    });
  }
  await services.testSubmissionService.submitTest(added.test.id, studentId);
  for (const question of added.questions) {
    await services.gradeService.gradeQuestion({
      testId: added.test.id,
      questionId: question.id,
      studentId,
      score,
      feedback: "",
      gradedBy: "admin-1",
    });
  }
}
