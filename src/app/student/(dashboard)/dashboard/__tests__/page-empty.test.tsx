// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { StudentSession } from "src/lib/session";
import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentDashboardPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
}));
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Map()),
}));

beforeEach(async () => {
  await setupTestDb();
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/** Creates a student and signs them in to the given school. */
async function signInNewStudent(schoolId = TEST_SCHOOL_ID) {
  const { studentService } = getTestServices();
  const student = await studentService.createStudentDocument({
    authUserId: "auth-1",
    username: "student-1",
    name: "Olive",
    createdBy: "self-signup",
  });
  signInAs(
    new StudentSession({
      email: "student@example.com",
      userId: "auth-1",
      username: "student-1",
      studentId: student.id,
      schoolId,
    }),
  );
  return student;
}

/** Asserts the drawn empty home: heading, sentence and the three steps. */
function expectDrawnEmptyHome() {
  expect(
    screen.getByRole("heading", {
      level: 2,
      name: "You're not in any course yet",
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      "Your teacher gives you a join link for each course. Open it and send a request to join.",
    ),
  ).toBeInTheDocument();
  const steps = within(screen.getByRole("list")).getAllByRole("listitem");
  expect(steps.map((s) => s.textContent)).toEqual([
    "1Get the join linkAsk your teacher for the course link.",
    "2Open it and ask to joinYour request goes to your teacher.",
    "3Wait for approvalThe course shows here once your teacher approves.",
  ]);
  expect(screen.queryByText("No courses yet")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
}

/**
 * Feature: The empty home explains how to join a course
 * As a student who is not in any course
 * I want to be told how to get into one
 * So that I know what to ask my teacher for
 */
describe("Feature: The empty home explains how to join a course", () => {
  it("shows the drawn page with the join steps for a student with no enrolments", async () => {
    // Given a student with no enrolments, in a school that has a course
    await signInNewStudent();
    await getTestServices().courseService.createCourse({
      title: "Algebra",
      description: "",
      createdBy: "admin-1",
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then the drawn page shows, under the greeting
    expect(
      screen.getByRole("heading", { level: 1, name: "Hi Olive" }),
    ).toBeInTheDocument();
    expectDrawnEmptyHome();
    expect(screen.queryByText("Algebra")).not.toBeInTheDocument();
  });

  it("shows the same page when all the student's courses are in another school", async () => {
    // Given a student enrolled only in School B, active in the default school
    const student = await signInNewStudent();
    const schoolB = await addTestSchool("School B");
    const inB = getTestServices(schoolB.id);
    await inB.studentService.addToSchool(student.id);
    const course = await inB.courseService.createCourse({
      title: "School B Geometry",
      description: "",
      createdBy: "admin-b",
    });
    await inB.enrollmentService.enrollStudent(course.id, student.id, "admin-b");

    // When the home renders
    render(await StudentDashboardPage());

    // Then the drawn page shows and the other school's course does not
    expectDrawnEmptyHome();
    expect(screen.queryByText("School B Geometry")).not.toBeInTheDocument();
  });

  it("shows only the pending join notice, without the ask-to-join steps, while a request waits", async () => {
    // Given a student with no courses and one pending request
    const student = await signInNewStudent();
    const { courseService, courseJoinRequestService } = getTestServices();
    const course = await courseService.createCourse({
      title: "Geometry",
      description: "",
      createdBy: "admin-1",
    });
    await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    // When the home renders
    render(await StudentDashboardPage());

    // Then the notice names the course
    const notice = screen.getByRole("status");
    expect(
      within(notice).getByText("Join request pending · Geometry"),
    ).toBeInTheDocument();
    // And the steps that tell the student to ask to join do not show
    expect(
      screen.queryByRole("heading", { name: "You're not in any course yet" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
