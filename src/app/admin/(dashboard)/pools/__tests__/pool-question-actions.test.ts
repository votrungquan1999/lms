import type { Db } from "mongodb";
import type { PoolQuestionDocument } from "src/lib/pool-question-service";
import type { QuestionPoolDocument } from "src/lib/question-pool-service";
import { MediaContentType } from "src/lib/question-service";
import { SignedOutError } from "src/lib/signed-out";
import {
  getFakeS3,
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

import { TEST_SCHOOL, TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  addPoolQuestionAction,
  deletePoolQuestionAction,
  updatePoolQuestionAction,
} from "../pool-question-actions";

let db: Db;

beforeEach(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  requireAdminSession.mockResolvedValue({
    userId: "admin-1",
    role: "admin",
    school: TEST_SCHOOL,
  });
  // Tests name the literal pool id "pool-1"; createPool would mint its own id.
  await db.collection<QuestionPoolDocument>("question_pool").insertOne({
    id: "pool-1",
    name: "Pool 1",
    description: "",
    createdAt: new Date(),
    createdBy: "admin-1",
    updatedAt: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    schoolId: TEST_SCHOOL_ID,
  });
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

describe("addPoolQuestionAction", () => {
  it("adds a free-text question that is then findable in the pool", async () => {
    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "Explain closures");
    form.set("content", "In your own words");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const questions =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    expect(questions).toHaveLength(1);
    expect(questions[0].title).toBe("Explain closures");
  });

  // Green-from-first: the error-propagation and admin-guard paths are already
  // wired (service throws on invalid MC; action guard rejects non-admins). No
  // meaningful red is possible, per the project TDD rule.

  it("returns a failure (not a throw) when MC options are invalid, storing nothing", async () => {
    const form = new FormData();
    form.set("type", "single_select");
    form.set("poolId", "pool-1");
    form.set("title", "Bad single");
    form.set("content", "");
    form.set(
      "options",
      JSON.stringify([
        { text: "A", isCorrect: false },
        { text: "B", isCorrect: false },
      ]),
    );

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(false);
    expect(result.message).toBe(
      "single_select question must have exactly one correct option",
    );
    expect(
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1"),
    ).toHaveLength(0);
  });

  it("accepts a media key minted for the admin's own school", async () => {
    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "With media");
    form.set("content", "See attached");
    form.set(
      "media",
      JSON.stringify([
        {
          key: `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000cccc.png`,
          contentType: "image/png",
          order: 0,
          size: 1000,
          fileName: "diagram.png",
        },
      ]),
    );

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    expect(question.media.map((m) => m.key)).toEqual([
      `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000cccc.png`,
    ]);
  });

  it("refuses a media key minted for another school, and adds no question", async () => {
    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "With foreign media");
    form.set("content", "See attached");
    form.set(
      "media",
      JSON.stringify([
        {
          key: "media/schools/school-b/questions/00000000-0000-4000-8000-00000000dddd.png",
          contentType: "image/png",
          order: 0,
          size: 1000,
          fileName: "diagram.png",
        },
      ]),
    );

    const result = await addPoolQuestionAction(null, form);

    expect(result).toEqual({ success: false, message: "Invalid media key" });
    expect(
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1"),
    ).toHaveLength(0);
  });

  it("normalizes a whitespace-only explanation to absent rather than persisting the whitespace", async () => {
    const form = new FormData();
    form.set("type", "single_select");
    form.set("poolId", "pool-1");
    form.set("title", "Capital of France");
    form.set("content", "Pick one");
    form.set(
      "options",
      JSON.stringify([
        { text: "Paris", isCorrect: true },
        { text: "Berlin", isCorrect: false },
      ]),
    );
    form.set("explanation", "   ");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    if (question.type !== "single_select") throw new Error("type narrow");
    expect(question.explanation).toBeUndefined();
  });

  it("persists a referenceAnswer and explanation on a free_text pool question", async () => {
    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "Explain photosynthesis");
    form.set("content", "Write a short paragraph.");
    form.set("referenceAnswer", "Plants convert light into chemical energy.");
    form.set("explanation", "Focus on the role of chlorophyll.");
    form.set("answerRevealMode", "plain");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    if (question.type !== "free_text") throw new Error("type narrow");
    expect(question.referenceAnswer).toBe(
      "Plants convert light into chemical energy.",
    );
    expect(question.explanation).toBe("Focus on the role of chlorophyll.");
    expect(question.answerRevealMode).toBe("plain");
  });

  it("leaves a free_text pool question's answerRevealMode undefined when the field is omitted", async () => {
    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "Explain osmosis");
    form.set("content", "Write a short paragraph.");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    if (question.type !== "free_text") throw new Error("type narrow");
    expect(question.answerRevealMode).toBeUndefined();
  });

  it("stores no override when the teacher keeps the explicit 'use the test's setting' choice", async () => {
    // The add form now always sends this value when the control is untouched,
    // so it must land exactly like an omitted field, never as a stored mode.
    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "Explain diffusion");
    form.set("content", "Write a short paragraph.");
    form.set("answerRevealMode", "inherit");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    if (question.type !== "free_text") throw new Error("type narrow");
    expect(question.answerRevealMode).toBeUndefined();
  });

  it("rejects a non-admin caller and stores nothing", async () => {
    requireAdminSession.mockRejectedValueOnce(new Error("forbidden"));

    const form = new FormData();
    form.set("type", "free_text");
    form.set("poolId", "pool-1");
    form.set("title", "Sneaky");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(false);
    expect(result.message).toBe("Unauthorized: admin access required");
    expect(
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1"),
    ).toHaveLength(0);
  });

  it("persists the chosen grading strategy on a multi_select pool question", async () => {
    const form = new FormData();
    form.set("type", "multi_select");
    form.set("poolId", "pool-1");
    form.set("title", "Pick the prime numbers");
    form.set("content", "Choose all that apply.");
    form.set(
      "options",
      JSON.stringify([
        { text: "2", isCorrect: true },
        { text: "3", isCorrect: true },
        { text: "4", isCorrect: false },
      ]),
    );
    form.set("mcGradingStrategy", "partial");

    const result = await addPoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    if (question.type !== "multi_select") throw new Error("type narrow");
    expect(question.mcGradingStrategy).toBe("partial");
  });
});

/** Builds the FormData a pool question edit panel submits. */
function buildUpdatePoolQuestionFormData(
  poolQuestionId: string,
  fields: Record<string, string>,
): FormData {
  const form = new FormData();
  form.set("poolQuestionId", poolQuestionId);
  form.set("poolId", "pool-1");
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return form;
}

describe("updatePoolQuestionAction (Step 30)", () => {
  it("persists a corrected title and content", async () => {
    const question =
      await getTestServices().poolQuestionService.addPoolQuestion("pool-1", {
        title: "Explain recursion",
        content: "Describe a base case.",
        createdBy: "admin-1",
      });

    const result = await updatePoolQuestionAction(
      null,
      buildUpdatePoolQuestionFormData(question.id, {
        title: "Explain recursion (revised)",
        content: "Two sentences.",
      }),
    );

    expect(result.success).toBe(true);
    const [updated] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    expect(updated.title).toBe("Explain recursion (revised)");
    expect(updated.content).toBe("Two sentences.");

    // D51: the production wiring must actually log pool edits — the two
    // service-level logging tests construct their own service WITH a log,
    // which never exercises this action's real singleton wiring.
    const changeLogRow = await db
      .collection("questionChangeLog")
      .findOne({ questionId: question.id });
    expect(changeLogRow).toMatchObject({
      poolId: "pool-1",
      testId: null,
      action: "update",
    });
  });

  it("persists a changed grading strategy when editing a multi_select pool question", async () => {
    const question =
      await getTestServices().poolQuestionService.addPoolQuestion("pool-1", {
        type: "multi_select",
        title: "Pick the prime numbers",
        content: "Choose all that apply.",
        createdBy: "admin-1",
        options: [
          { text: "2", isCorrect: true },
          { text: "3", isCorrect: true },
          { text: "4", isCorrect: false },
        ],
        mcGradingStrategy: "all_or_nothing",
      });

    const result = await updatePoolQuestionAction(
      null,
      buildUpdatePoolQuestionFormData(question.id, {
        mcGradingStrategy: "partial",
      }),
    );

    expect(result.success).toBe(true);
    const [updated] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    if (updated.type !== "multi_select") throw new Error("type narrow");
    expect(updated.mcGradingStrategy).toBe("partial");
  });

  it("stores no options when switching a pool question into free_text, even though the FormData still carries an options payload (D54)", async () => {
    const question =
      await getTestServices().poolQuestionService.addPoolQuestion("pool-1", {
        type: "single_select",
        title: "Capital of France",
        content: "Pick one",
        createdBy: "admin-1",
        options: [
          { text: "Paris", isCorrect: true },
          { text: "Berlin", isCorrect: false },
        ],
      });

    const result = await updatePoolQuestionAction(
      null,
      buildUpdatePoolQuestionFormData(question.id, {
        type: "free_text",
        options: JSON.stringify([
          { text: "Paris", isCorrect: true },
          { text: "Berlin", isCorrect: false },
        ]),
      }),
    );

    expect(result.success).toBe(true);
    const doc = await db
      .collection<PoolQuestionDocument>("pool_question")
      .findOne({ id: question.id });
    expect(doc?.type).toBe("free_text");
    expect(doc?.options).toBeNull();
  });

  it("refuses a non-admin caller and persists nothing", async () => {
    const question =
      await getTestServices().poolQuestionService.addPoolQuestion("pool-1", {
        title: "Explain recursion",
        content: "Describe a base case.",
        createdBy: "admin-1",
      });
    requireAdminSession.mockRejectedValueOnce(new Error("forbidden"));

    const result = await updatePoolQuestionAction(
      null,
      buildUpdatePoolQuestionFormData(question.id, {
        title: "Sneaky rewrite",
      }),
    );

    expect(result.success).toBe(false);
    expect(result.message).toBe("Unauthorized: admin access required");
    const [unchanged] =
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1");
    expect(unchanged.title).toBe("Explain recursion");
  });
});

describe("updatePoolQuestionAction — editing a pool question's pictures", () => {
  const ownKey = `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000aaaa.png`;
  const otherKey = `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000bbbb.png`;
  const newPicture = {
    key: `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000cccc.png`,
    contentType: MediaContentType.PNG,
    order: 1,
    size: 1000,
    fileName: "new.png",
  };

  /**
   * Builds one stored picture entry for a seeded pool question.
   * @param key - The picture's storage key.
   * @returns The media entry to store.
   */
  function storedPicture(key: string) {
    return {
      key,
      contentType: MediaContentType.PNG,
      order: 0,
      size: 1000,
      fileName: "stored.png",
    };
  }

  it.each([
    {
      refusal: "a new picture whose key another school minted",
      media: {
        removedKeys: [],
        added: [
          {
            ...newPicture,
            key: "media/schools/school-b/questions/00000000-0000-4000-8000-00000000dddd.png",
          },
        ],
      },
    },
    {
      refusal: "a new picture whose key the question already holds",
      media: { removedKeys: [], added: [{ ...newPicture, key: ownKey }] },
    },
    {
      refusal: "listing the same new key twice",
      media: { removedKeys: [], added: [newPicture, newPicture] },
    },
    {
      refusal: "a new picture that is also listed as removed",
      media: { removedKeys: [newPicture.key], added: [newPicture] },
    },
  ])(
    "refuses $refusal, keeps the stored pictures and deletes no file",
    async ({ media }) => {
      // Given: two pool questions, each holding its own picture
      const services = getTestServices();
      const question = await services.poolQuestionService.addPoolQuestion(
        "pool-1",
        {
          title: "Read the chart",
          content: "Describe it.",
          createdBy: "admin-1",
          media: [storedPicture(ownKey)],
        },
      );
      await services.poolQuestionService.addPoolQuestion("pool-1", {
        title: "Other chart",
        content: "Describe it.",
        createdBy: "admin-1",
        media: [storedPicture(otherKey)],
      });

      // When: a save submits a media change with a key the question may not take
      const result = await updatePoolQuestionAction(
        null,
        buildUpdatePoolQuestionFormData(question.id, {
          media: JSON.stringify(media),
        }),
      );

      // Then: the save is refused, nothing changed and nothing left storage
      expect(result).toEqual({ success: false, message: "Invalid media key" });
      const stored = await db
        .collection<PoolQuestionDocument>("pool_question")
        .findOne({ id: question.id });
      expect(stored?.media.map((m) => m.key)).toEqual([ownKey]);
      expect(getFakeS3().deletedKeys).toEqual([]);
    },
  );

  it("ignores a removed key the question does not hold, so another question's picture stays", async () => {
    // Given: two pool questions, each holding its own picture
    const services = getTestServices();
    const question = await services.poolQuestionService.addPoolQuestion(
      "pool-1",
      {
        title: "Read the chart",
        content: "Describe it.",
        createdBy: "admin-1",
        media: [storedPicture(ownKey)],
      },
    );
    await services.poolQuestionService.addPoolQuestion("pool-1", {
      title: "Other chart",
      content: "Describe it.",
      createdBy: "admin-1",
      media: [storedPicture(otherKey)],
    });

    // When: a save asks to remove the other question's picture
    const result = await updatePoolQuestionAction(
      null,
      buildUpdatePoolQuestionFormData(question.id, {
        media: JSON.stringify({ removedKeys: [otherKey], added: [] }),
      }),
    );

    // Then: the save succeeds, both questions keep their pictures and no file is deleted
    expect(result.success).toBe(true);
    const stored = await db
      .collection<PoolQuestionDocument>("pool_question")
      .find({ id: { $ne: "" } })
      .toArray();
    expect(stored.flatMap((q) => q.media.map((m) => m.key)).sort()).toEqual(
      [ownKey, otherKey].sort(),
    );
    expect(getFakeS3().deletedKeys).toEqual([]);
  });
});

describe("deletePoolQuestionAction (Step 30)", () => {
  it("soft-deletes the pool question so it no longer appears in the pool", async () => {
    const question =
      await getTestServices().poolQuestionService.addPoolQuestion("pool-1", {
        title: "Explain recursion",
        content: "Describe a base case.",
        createdBy: "admin-1",
      });

    const form = new FormData();
    form.set("poolQuestionId", question.id);
    form.set("poolId", "pool-1");

    const result = await deletePoolQuestionAction(null, form);

    expect(result.success).toBe(true);
    expect(
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1"),
    ).toHaveLength(0);

    // D51: the production wiring must actually log pool deletes.
    const changeLogRow = await db
      .collection("questionChangeLog")
      .findOne({ questionId: question.id });
    expect(changeLogRow).toMatchObject({
      poolId: "pool-1",
      testId: null,
      action: "delete",
    });
  });

  it("refuses a non-admin caller and persists nothing", async () => {
    const question =
      await getTestServices().poolQuestionService.addPoolQuestion("pool-1", {
        title: "Explain recursion",
        content: "Describe a base case.",
        createdBy: "admin-1",
      });
    requireAdminSession.mockRejectedValueOnce(new Error("forbidden"));

    const form = new FormData();
    form.set("poolQuestionId", question.id);
    form.set("poolId", "pool-1");

    const result = await deletePoolQuestionAction(null, form);

    expect(result.success).toBe(false);
    expect(result.message).toBe("Unauthorized: admin access required");
    expect(
      await getTestServices().poolQuestionService.listPoolQuestions("pool-1"),
    ).toHaveLength(1);
  });
});

describe("Feature: acting after the login ended", () => {
  it.each([
    ["addPoolQuestionAction", addPoolQuestionAction, "add the question"],
    ["updatePoolQuestionAction", updatePoolQuestionAction, "save the question"],
    [
      "deletePoolQuestionAction",
      deletePoolQuestionAction,
      "delete the question",
    ],
  ] as const)(
    "%s answers with the signed-out reply",
    async (_name, action, ending) => {
      requireAdminSession.mockRejectedValueOnce(new SignedOutError("admin"));

      const result = await action(null, new FormData());

      expect(result).toEqual({
        success: false,
        signedOut: true,
        message: `You were signed out. Sign in again to ${ending}.`,
      });
    },
  );
});
