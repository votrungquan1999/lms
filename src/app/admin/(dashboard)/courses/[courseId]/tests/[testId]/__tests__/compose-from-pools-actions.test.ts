import type { Db } from "mongodb";
import { revalidatePath } from "next/cache";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

const requireAdminSession = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireAdminSession })),
}));

import { SignedOutError } from "src/lib/signed-out";
import type { TestDocument } from "src/lib/test-service";
import { TEST_SCHOOL, TEST_SCHOOL_ID } from "src/tests/create-test-db";
import { insertRawPool } from "src/tests/insert-raw-pool";
import { composeFromPoolsAction } from "../compose-from-pools-actions";

let db: Db;

beforeEach(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  requireAdminSession.mockResolvedValue({
    userId: "admin-1",
    role: "admin",
    school: TEST_SCHOOL,
  });
  // Every row below references "test-1" / "course-1" literally — the parent
  // check now needs a test with those exact ids to resolve.
  await db.collection<TestDocument>("test").insertOne({
    id: "test-1",
    courseId: "course-1",
    title: "Test",
    description: "",
    showCorrectAnswerAfterSubmit: true,
    showGradeAfterSubmit: true,
    answerRevealMode: "plain",
    timeLimitMinutes: null,
    isPractice: false,
    correctAnswersReleasedAt: null,
    gradesReleasedAt: null,
    createdAt: new Date(),
    createdBy: "admin-1",
    updatedAt: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    schoolId: TEST_SCHOOL_ID,
  });
  await insertRawPool(db, "pool-1");
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

describe("composeFromPoolsAction", () => {
  it("draws the requested count from a pool into the test", async () => {
    const { poolQuestionService, questionService } = getTestServices();
    await poolQuestionService.addPoolQuestion("pool-1", {
      title: "PQ1",
      content: "",
      createdBy: "admin-1",
    });
    await poolQuestionService.addPoolQuestion("pool-1", {
      title: "PQ2",
      content: "",
      createdBy: "admin-1",
    });

    const form = new FormData();
    form.set("testId", "test-1");
    form.set("courseId", "course-1");
    form.set("selections", JSON.stringify([{ poolId: "pool-1", count: 2 }]));

    const result = await composeFromPoolsAction(null, form);

    expect(result.success).toBe(true);
    expect(result.message).toBe("Added 2 questions from the question bank.");
    const questions = await questionService.listQuestions("test-1");
    expect(questions).toHaveLength(2);
    expect(questions.map((q) => q.title).sort()).toEqual(["PQ1", "PQ2"]);
    // Both the Questions tab and the from-bank page must show the new pool counts.
    expect(revalidatePath).toHaveBeenCalledWith(
      "/admin/courses/course-1/tests/test-1",
    );
    expect(revalidatePath).toHaveBeenCalledWith(
      "/admin/courses/course-1/tests/test-1/from-bank",
    );
  });

  it("says Added 1 question in the singular when one question is drawn", async () => {
    const { poolQuestionService } = getTestServices();
    await poolQuestionService.addPoolQuestion("pool-1", {
      title: "PQ1",
      content: "",
      createdBy: "admin-1",
    });

    const form = new FormData();
    form.set("testId", "test-1");
    form.set("courseId", "course-1");
    form.set("selections", JSON.stringify([{ poolId: "pool-1", count: 1 }]));

    const result = await composeFromPoolsAction(null, form);

    expect(result.message).toBe("Added 1 question from the question bank.");
  });

  it("names the emptied pool in the refusal and refreshes its available count", async () => {
    const { questionPoolService, questionService } = getTestServices();
    // A real pool with no pool-questions — the draw finds nothing.
    const pool = await questionPoolService.createPool({
      name: "Empty Pool",
      description: "",
      createdBy: "admin-1",
    });

    const form = new FormData();
    form.set("testId", "test-1");
    form.set("courseId", "course-1");
    form.set("selections", JSON.stringify([{ poolId: pool.id, count: 1 }]));

    const result = await composeFromPoolsAction(null, form);

    expect(result.success).toBe(false);
    expect(result.message).toBe("Empty Pool has no questions to draw");
    expect(await questionService.listQuestions("test-1")).toHaveLength(0);
    // The stale "(N available)" count on screen must refresh, not just the
    // form's own success path.
    expect(revalidatePath).toHaveBeenCalledWith(
      "/admin/courses/course-1/tests/test-1",
    );
    expect(revalidatePath).toHaveBeenCalledWith(
      "/admin/courses/course-1/tests/test-1/from-bank",
    );
  });

  it("rejects a non-admin caller and composes nothing", async () => {
    requireAdminSession.mockRejectedValueOnce(new Error("forbidden"));

    const form = new FormData();
    form.set("testId", "test-1");
    form.set("courseId", "course-1");
    form.set("selections", JSON.stringify([{ poolId: "pool-1", count: 1 }]));

    const result = await composeFromPoolsAction(null, form);

    expect(result.success).toBe(false);
    expect(
      await getTestServices().questionService.listQuestions("test-1"),
    ).toHaveLength(0);
  });
});

describe("Feature: saving after the login ended", () => {
  const actionsAndEndings = [
    [composeFromPoolsAction, "add the questions"],
  ] as const;

  it.each(actionsAndEndings)(
    "%p answers with the signed-out reply when no one is signed in",
    async (action, ending) => {
      requireAdminSession.mockRejectedValueOnce(new SignedOutError("admin"));

      const call = action as unknown as (
        ...args: unknown[]
      ) => Promise<unknown>;
      const result = await call(null, new FormData());

      expect(result).toMatchObject({
        success: false,
        signedOut: true,
        message: `You were signed out. Sign in again to ${ending}.`,
      });
    },
  );

  it("keeps the plain refusal when the person is signed in but not a teacher", async () => {
    requireAdminSession.mockRejectedValueOnce(
      new Error("Unauthorized: admin access required"),
    );

    const call = composeFromPoolsAction as unknown as (
      ...args: unknown[]
    ) => Promise<unknown>;
    const result = await call(null, new FormData());

    expect(result).toMatchObject({
      success: false,
      message: "Unauthorized: admin access required",
    });
    expect(result).not.toHaveProperty("signedOut");
  });
});
