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
 * Feature: the status line on the Questions tab
 * As a teacher who flipped to Student view
 * I want a status-line link to take me back to the question it names
 * So that the link never silently does nothing.
 */
describe("Feature: status line links in Student view", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("switches to Teacher view when a status-line link is clicked in Student view", async () => {
    // Given a test with one keyless choice question, shown in Student view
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
    await services.questionService.addQuestion(
      test.id,
      {
        type: "single_select",
        title: "Q1",
        content: "Q1",
        options: [
          { text: "a", isCorrect: false },
          { text: "b", isCorrect: false },
        ],
        createdBy: "admin",
      },
      { allowMissingAnswerKey: true },
    );
    render(
      await TestDetailPage({
        params: Promise.resolve({ courseId: course.id, testId: test.id }),
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Student view" }));
    expect(
      screen.getByRole("button", { name: "Student view" }),
    ).toHaveAttribute("aria-pressed", "true");

    // When the teacher clicks the status-line link
    await userEvent.click(
      screen.getByRole("link", { name: "1 question needs an answer key" }),
    );

    // Then the page is back in Teacher view
    expect(
      screen.getByRole("button", { name: "Teacher view" }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
