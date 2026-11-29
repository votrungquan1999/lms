// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CourseStudentsPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
  notFound: vi.fn(() => {
    throw new Error("notFound called");
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(), cookies: vi.fn() }));
vi.mock("src/lib/auth-singleton", () => ({ getAuthService: vi.fn() }));

describe("Feature: the course Students tab shows nicknames", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lists enrolled students by nickname, sorted by it, and finds one by the name the teacher typed", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    // Nickname order (Olive, Zed) is the reverse of typed-name order (Anh, Nguyen)
    for (const [username, name, nickname] of [
      ["olive", "Nguyen Thi Olive", "Olive"],
      ["zed", "Anh Tran", "Zed"],
    ]) {
      const student = await services.studentService.createStudentDocument({
        authUserId: `auth-${username}`,
        username,
        name,
        createdBy: "admin",
      });
      await services.studentService.setDisplayName(
        student.id,
        nickname,
        student.id,
      );
      await services.enrollmentService.enrollStudent(
        course.id,
        student.id,
        "admin",
      );
    }

    render(
      await CourseStudentsPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    const shownNames = () =>
      screen
        .queryAllByRole("button", { name: /^Remove .* from this course$/ })
        .map((button) => button.getAttribute("aria-label"));
    expect(shownNames()).toEqual([
      "Remove Olive from this course",
      "Remove Zed from this course",
    ]);

    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search students" }),
      "nguyen",
    );
    expect(shownNames()).toEqual(["Remove Olive from this course"]);
  });

  it("shows 'Set by you' on a teacher-made student's differing nickname and nowhere else", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    for (const [username, name, nickname, createdBy] of [
      ["olive", "Nguyen Thi Olive", "Olive", "admin"],
      ["plain", "Plain Student", null, "admin"],
      ["joiner", "Joiner Typed", "Jo", "google-signup"],
    ] as const) {
      const student = await services.studentService.createStudentDocument({
        authUserId: `auth-${username}`,
        username,
        name,
        createdBy,
      });
      if (nickname) {
        await services.studentService.setDisplayName(
          student.id,
          nickname,
          student.id,
        );
      }
      await services.enrollmentService.enrollStudent(
        course.id,
        student.id,
        "admin",
      );
    }

    render(
      await CourseStudentsPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    expect(
      screen.queryAllByTestId("student-set-by").map((el) => el.textContent),
    ).toEqual(["Set by you: Nguyen Thi Olive"]);
  });
});
