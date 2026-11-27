// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TestDetailPage from "../(tabs)/page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({ notFound: vi.fn() }));

/**
 * Feature: the Questions tab's "Import Questions with AI" link looks like a
 * real button, not a hand-rolled `<Link>` with its own styling.
 */
describe("Feature: Import Questions with AI is a real button", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("renders the link as an outline Button", async () => {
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

    const ui = await TestDetailPage({
      params: Promise.resolve({ courseId: course.id, testId: test.id }),
    });
    render(ui);

    const importLink = screen.getByRole("link", {
      name: /import questions with ai/i,
    });

    expect(importLink).toHaveAttribute("data-slot", "button");
    expect(importLink).toHaveAttribute("data-variant", "outline");
  });
});
