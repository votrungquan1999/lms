// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResultsReportPage from "../page";
import type * as SelectionState from "../results-report-selection.state";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());

const { providerStudents } = vi.hoisted(() => ({
  providerStudents: [] as unknown[][],
}));
vi.mock("../results-report-selection.state", async (importOriginal) => {
  const actual = await importOriginal<typeof SelectionState>();
  return {
    ...actual,
    ResultsReportSelectionProvider: (
      props: Parameters<typeof actual.ResultsReportSelectionProvider>[0],
    ) => {
      providerStudents.push(props.students);
      return actual.ResultsReportSelectionProvider(props);
    },
  };
});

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

describe("Feature: Export results lists the course's students in a stable order", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lists students by name, however they were added", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    for (const name of ["Zed", "Amy", "Bob"]) {
      const student = await services.studentService.createStudentDocument({
        authUserId: `auth-${name}`,
        username: name.toLowerCase(),
        name,
        createdBy: "admin",
      });
      await services.enrollmentService.enrollStudent(
        course.id,
        student.id,
        "admin",
      );
    }

    render(
      await ResultsReportPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.parentElement?.textContent)).toEqual([
      "Amy @amy",
      "Bob @bob",
      "Zed @zed",
    ]);
  });

  it("lists the name the teacher typed, in typed-name order, even when students have nicknames", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    // Nickname order (Ann, Zoe) is the reverse of typed-name order (Amy, Bob)
    for (const [name, nickname] of [
      ["Amy Typed", "Zoe"],
      ["Bob Typed", "Ann"],
    ]) {
      const student = await services.studentService.createStudentDocument({
        authUserId: `auth-${name}`,
        username: name.slice(0, 3).toLowerCase(),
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
      await ResultsReportPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.parentElement?.textContent)).toEqual([
      "Amy Typed @amy",
      "Bob Typed @bob",
    ]);
  });

  it("sends the browser only each student's id, typed name and username", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const student = await services.studentService.createStudentDocument({
      authUserId: "auth-amy",
      username: "amy",
      name: "Amy Typed",
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(
      course.id,
      student.id,
      "admin",
    );

    render(
      await ResultsReportPage({
        params: Promise.resolve({ courseId: course.id }),
      }),
    );

    expect(providerStudents.at(-1)).toEqual([
      { id: student.id, storedName: "Amy Typed", username: "amy" },
    ]);
  });
});
