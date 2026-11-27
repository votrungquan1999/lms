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
import TestDetailPage from "../(tabs)/page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

/**
 * Feature: the question outline row
 * As a teacher on the Questions tab
 * I want the numbered outline only where it helps me fix questions
 * So that Student view stays exactly what students see and an empty test stays empty.
 */
describe("Feature: question outline row visibility", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  async function createTest() {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin",
    });
    return { services, course, test };
  }

  it("shows the outline in Teacher view and hides it in Student view", async () => {
    // Given a test with one question, opened in Teacher view
    const { services, course, test } = await createTest();
    await services.questionService.addQuestion(test.id, {
      type: "free_text",
      title: "Explain",
      content: "Explain it",
      createdBy: "admin",
    });
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );
    expect(
      screen.getByRole("region", { name: "Question outline" }),
    ).toBeInTheDocument();

    // When the teacher flips to Student view
    await userEvent.click(screen.getByRole("button", { name: "Student view" }));

    // Then the outline is gone
    expect(
      screen.queryByRole("region", { name: "Question outline" }),
    ).not.toBeInTheDocument();
  });

  it("shows no outline on a test with no questions", async () => {
    // Given a test with no questions
    const { course, test } = await createTest();

    // When the teacher opens the Questions tab
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );

    // Then there is no outline row
    expect(
      screen.queryByRole("region", { name: "Question outline" }),
    ).not.toBeInTheDocument();
  });
});
