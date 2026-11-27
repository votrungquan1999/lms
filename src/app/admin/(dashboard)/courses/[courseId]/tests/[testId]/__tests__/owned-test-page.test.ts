import { TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadOwnedTestPage } from "../owned-test-page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

describe("loadOwnedTestPage", () => {
  beforeEach(async () => {
    await setupTestDb();
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  /** A course with one test in the given school. */
  async function seedTest(schoolId?: string) {
    const services = getTestServices(schoolId);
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
    return { courseId: course.id, testId: test.id };
  }

  it("returns the admin's session and the test when it sits under the course in the URL", async () => {
    const { courseId, testId } = await seedTest();

    const loaded = await loadOwnedTestPage(
      Promise.resolve({ courseId, testId }),
    );

    expect(loaded.test.id).toBe(testId);
    expect(loaded.session.school.id).toBe(TEST_SCHOOL_ID);
  });

  it("is not found when the test sits under a different course", async () => {
    const { testId } = await seedTest();
    const other = await seedTest();

    await expect(
      loadOwnedTestPage(Promise.resolve({ courseId: other.courseId, testId })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("is not found when the test belongs to another school", async () => {
    const otherSchool = await addTestSchool("School B");
    const { courseId, testId } = await seedTest(otherSchool.id);

    await expect(
      loadOwnedTestPage(Promise.resolve({ courseId, testId })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("is not found when the test does not exist", async () => {
    const { courseId } = await seedTest();

    await expect(
      loadOwnedTestPage(Promise.resolve({ courseId, testId: "missing" })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
