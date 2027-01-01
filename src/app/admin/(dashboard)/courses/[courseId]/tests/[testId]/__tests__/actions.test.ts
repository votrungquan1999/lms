import type { Db } from "mongodb";
import { revalidatePath } from "next/cache";
import type { CourseDocument } from "src/lib/course-service";
import {
  type FreeTextQuestion,
  MediaContentType,
  type MultiSelectQuestion,
  type QuestionDocument,
  type SingleSelectQuestion,
} from "src/lib/question-service";
import { SignedOutError } from "src/lib/signed-out";
import type { TestDocument } from "src/lib/test-service";
import { TEST_SCHOOL, TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addQuestionAction,
  deleteQuestionAction,
  deleteTestAction,
  importQuestionsAction,
  updateQuestionAction,
} from "../actions";
import { requestUploadSlotsAction } from "../question-media-actions";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

const requireAdminSession = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireAdminSession })),
}));

let db: Db;

beforeEach(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  requireAdminSession.mockResolvedValue({
    userId: "admin-1",
    role: "admin",
    school: TEST_SCHOOL,
  });
  // Seeded raw with fixed ids — every action row below references "course-1"
  // / "test-1" literally, and the parent check now needs both to resolve.
  await db.collection<CourseDocument>("course").insertOne({
    id: "course-1",
    title: "Course",
    description: "",
    createdAt: new Date(),
    createdBy: "admin-1",
    updatedAt: null,
    updatedBy: null,
    materials: [],
    inviteToken: null,
    schoolId: TEST_SCHOOL_ID,
  });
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
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/** Builds the FormData the add-question form submits, with media as a JSON field. */
function buildFreeTextFormData(testId: string, media?: unknown): FormData {
  const formData = new FormData();
  formData.set("type", "free_text");
  formData.set("testId", testId);
  formData.set("courseId", "course-1");
  formData.set("title", "Question with media");
  formData.set("content", "See the attached files.");
  if (media !== undefined) {
    formData.set("media", JSON.stringify(media));
  }
  return formData;
}

describe("Feature: teacher attaches media to a question", () => {
  describe("requesting upload slots", () => {
    it("returns presigned PUT URLs for up to 3 files, in request order", async () => {
      // When the teacher requests slots for two files
      const result = await requestUploadSlotsAction([
        { fileName: "a.png", contentType: MediaContentType.PNG, size: 1000 },
        { fileName: "b.mp4", contentType: MediaContentType.MP4, size: 2000 },
      ]);

      // Then a slot with a presigned URL + key is returned for each, in order
      expect(result.success).toBe(true);
      expect(result.slots).toHaveLength(2);
      expect(result.slots?.[0]).toMatchObject({
        url: expect.stringContaining("https://fake-s3.local/put/"),
        contentType: MediaContentType.PNG,
        order: 0,
      });
      expect(result.slots?.[1]).toMatchObject({
        contentType: MediaContentType.MP4,
        order: 1,
      });
      expect(result.slots?.[0].key).not.toBe(result.slots?.[1].key);
      // Minted under the caller's own school — never the unscoped legacy path.
      expect(result.slots?.[0].key).toMatch(
        `media/schools/${TEST_SCHOOL_ID}/questions/`,
      );
    });
  });

  describe("creating a question with media", () => {
    it("persists the submitted media against the question, in the teacher's order", async () => {
      // When the teacher creates a question with two ordered media entries
      const result = await addQuestionAction(
        null,
        buildFreeTextFormData("test-1", [
          {
            key: `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000aaaa.png`,
            contentType: MediaContentType.PNG,
            order: 0,
            size: 1000,
            fileName: "first.png",
          },
          {
            key: `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000bbbb.mp4`,
            contentType: MediaContentType.MP4,
            order: 1,
            size: 2000,
            fileName: "second.mp4",
          },
        ]),
      );

      // Then the question is created and carries its media in order (keys preserved)
      expect(result.success).toBe(true);
      const [question] =
        await getTestServices().questionService.listQuestions("test-1");
      // And the result names the stored question so the page can scroll to it
      expect(result).toMatchObject({
        questionId: question.id,
        order: question.order,
      });
      expect(question.media.map((m) => m.key)).toEqual([
        `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000aaaa.png`,
        `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000bbbb.mp4`,
      ]);
      expect(question.media.map((m) => m.order)).toEqual([0, 1]);
    });

    it("refuses more than 3 media, a disallowed type, or an oversize file, and persists nothing", async () => {
      const tooMany = [0, 1, 2, 3].map((i) => ({
        key: `media/questions/x${i}.png`,
        contentType: MediaContentType.PNG,
        order: i,
        size: 1000,
        fileName: `x${i}.png`,
      }));
      const badType = [
        {
          key: "media/questions/bad.gif",
          contentType: "image/gif",
          order: 0,
          size: 1000,
          fileName: "bad.gif",
        },
      ];
      const oversize = [
        {
          key: "media/questions/big.mp4",
          contentType: MediaContentType.MP4,
          order: 0,
          size: 10 * 1024 * 1024 + 1,
          fileName: "big.mp4",
        },
      ];

      const results = await Promise.all([
        addQuestionAction(null, buildFreeTextFormData("test-1", tooMany)),
        addQuestionAction(null, buildFreeTextFormData("test-1", badType)),
        addQuestionAction(null, buildFreeTextFormData("test-1", oversize)),
      ]);

      for (const result of results) {
        expect(result.success).toBe(false);
      }
      const questions =
        await getTestServices().questionService.listQuestions("test-1");
      expect(questions).toHaveLength(0);
    });

    it("refuses a media key minted for the legacy unscoped path, and persists nothing", async () => {
      const result = await addQuestionAction(
        null,
        buildFreeTextFormData("test-1", [
          {
            key: "media/questions/legacy.png",
            contentType: MediaContentType.PNG,
            order: 0,
            size: 1000,
            fileName: "legacy.png",
          },
        ]),
      );

      expect(result).toEqual({ success: false, message: "Invalid media key" });
      const questions =
        await getTestServices().questionService.listQuestions("test-1");
      expect(questions).toHaveLength(0);
    });

    it("refuses a picture whose key names a video file, and persists nothing", async () => {
      const result = await addQuestionAction(
        null,
        buildFreeTextFormData("test-1", [
          {
            key: `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000aaaa.mp4`,
            contentType: MediaContentType.PNG,
            order: 0,
            size: 1000,
            fileName: "picture.png",
          },
        ]),
      );

      expect(result).toEqual({ success: false, message: "Invalid media key" });
      const questions =
        await getTestServices().questionService.listQuestions("test-1");
      expect(questions).toHaveLength(0);
    });
  });

  describe("editing a question's media", () => {
    const ownKey = `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000aaaa.png`;

    /**
     * Seeds a question holding one picture and builds an edit carrying `media`.
     * @param media - The edited media list to submit.
     * @returns The seeded question's id and the edit's form data.
     */
    async function seedAndBuildEdit(
      media: unknown,
    ): Promise<{ questionId: string; formData: FormData }> {
      const question = await getTestServices().questionService.addQuestion(
        "test-1",
        {
          title: "Read the chart",
          content: "Describe it.",
          createdBy: "admin-1",
          media: [
            {
              key: ownKey,
              contentType: MediaContentType.PNG,
              order: 0,
              size: 1000,
              fileName: "own.png",
            },
          ],
        },
      );
      const formData = new FormData();
      formData.set("questionId", question.id);
      formData.set("testId", "test-1");
      formData.set("courseId", "course-1");
      formData.set("media", JSON.stringify(media));
      return { questionId: question.id, formData };
    }

    it("refuses a new picture whose key another school minted, and keeps the stored pictures", async () => {
      const { formData } = await seedAndBuildEdit({
        removedKeys: [],
        added: [
          {
            key: "media/schools/other-school/questions/00000000-0000-4000-8000-00000000bbbb.png",
            contentType: MediaContentType.PNG,
            order: 1,
            size: 1000,
            fileName: "foreign.png",
          },
        ],
      });

      const result = await updateQuestionAction(null, formData);

      expect(result).toEqual({ success: false, message: "Invalid media key" });
      const [stored] =
        await getTestServices().questionService.listQuestions("test-1");
      expect(stored.media.map((m) => m.key)).toEqual([ownKey]);
    });

    it("refuses a new picture whose key the question already holds, and keeps the stored pictures", async () => {
      const { questionId, formData } = await seedAndBuildEdit({
        removedKeys: [],
        added: [
          {
            key: ownKey,
            contentType: MediaContentType.PNG,
            order: 1,
            size: 1000,
            fileName: "again.png",
          },
        ],
      });

      const result = await updateQuestionAction(null, formData);

      expect(result).toEqual({ success: false, message: "Invalid media key" });
      const stored = await getTestServices().questionService.getQuestion(
        "test-1",
        questionId,
      );
      expect(stored?.media.map((m) => m.key)).toEqual([ownKey]);
    });

    it("ignores a removed key that belongs to another question, leaving both questions' pictures", async () => {
      const otherKey = `media/schools/${TEST_SCHOOL_ID}/questions/00000000-0000-4000-8000-00000000cccc.png`;
      const other = await getTestServices().questionService.addQuestion(
        "test-1",
        {
          title: "Other question",
          content: "Holds its own picture.",
          createdBy: "admin-1",
          media: [
            {
              key: otherKey,
              contentType: MediaContentType.PNG,
              order: 0,
              size: 1000,
              fileName: "other.png",
            },
          ],
        },
      );
      const { questionId, formData } = await seedAndBuildEdit({
        removedKeys: [otherKey],
        added: [],
      });

      const result = await updateQuestionAction(null, formData);

      expect(result.success).toBe(true);
      const services = getTestServices().questionService;
      expect(
        (await services.getQuestion("test-1", questionId))?.media.map(
          (m) => m.key,
        ),
      ).toEqual([ownKey]);
      expect(
        (await services.getQuestion("test-1", other.id))?.media.map(
          (m) => m.key,
        ),
      ).toEqual([otherKey]);
    });
  });

  describe("creating a single_select question with an explanation", () => {
    it("persists the submitted explanation on the created question", async () => {
      const formData = new FormData();
      formData.set("type", "single_select");
      formData.set("testId", "test-1");
      formData.set("courseId", "course-1");
      formData.set("title", "What is 2 + 2?");
      formData.set("content", "Choose the correct answer.");
      formData.set(
        "options",
        JSON.stringify([
          { text: "3", isCorrect: false },
          { text: "4", isCorrect: true },
        ]),
      );
      formData.set("explanation", "4 is the sum of 2 and 2.");

      const result = await addQuestionAction(null, formData);

      expect(result.success).toBe(true);
      const [question] =
        await getTestServices().questionService.listQuestions("test-1");
      expect(question.type).toBe("single_select");
      expect((question as SingleSelectQuestion).explanation).toBe(
        "4 is the sum of 2 and 2.",
      );
      // And the result names the stored question so the page can scroll to it
      expect(result).toMatchObject({
        questionId: question.id,
        order: question.order,
      });
    });

    it("normalizes a whitespace-only explanation to absent rather than persisting the whitespace", async () => {
      const formData = new FormData();
      formData.set("type", "single_select");
      formData.set("testId", "test-1");
      formData.set("courseId", "course-1");
      formData.set("title", "What is 2 + 2?");
      formData.set("content", "Choose the correct answer.");
      formData.set(
        "options",
        JSON.stringify([
          { text: "3", isCorrect: false },
          { text: "4", isCorrect: true },
        ]),
      );
      formData.set("explanation", "   ");

      const result = await addQuestionAction(null, formData);

      expect(result.success).toBe(true);
      const [question] =
        await getTestServices().questionService.listQuestions("test-1");
      expect((question as SingleSelectQuestion).explanation).toBeUndefined();
    });
  });

  describe("creating a free_text question with a referenceAnswer and explanation", () => {
    it("persists both fields on the created question", async () => {
      const formData = new FormData();
      formData.set("type", "free_text");
      formData.set("testId", "test-1");
      formData.set("courseId", "course-1");
      formData.set("title", "Explain photosynthesis.");
      formData.set("content", "Write a short paragraph.");
      formData.set(
        "referenceAnswer",
        "Plants convert light into chemical energy.",
      );
      formData.set("explanation", "Focus on the role of chlorophyll.");

      const result = await addQuestionAction(null, formData);

      expect(result.success).toBe(true);
      const [question] =
        await getTestServices().questionService.listQuestions("test-1");
      expect((question as FreeTextQuestion).referenceAnswer).toBe(
        "Plants convert light into chemical energy.",
      );
      expect((question as FreeTextQuestion).explanation).toBe(
        "Focus on the role of chlorophyll.",
      );
    });
  });

  describe("authorization", () => {
    it("refuses a non-admin caller and persists nothing", async () => {
      requireAdminSession.mockRejectedValue(new Error("not admin"));

      const slotResult = await requestUploadSlotsAction([
        { fileName: "a.png", contentType: MediaContentType.PNG, size: 1000 },
      ]);
      const createResult = await addQuestionAction(
        null,
        buildFreeTextFormData("test-1", [
          {
            key: "media/questions/first.png",
            contentType: MediaContentType.PNG,
            order: 0,
            size: 1000,
            fileName: "first.png",
          },
        ]),
      );

      expect(slotResult.success).toBe(false);
      expect(slotResult.message).toContain("Unauthorized");
      expect(createResult.success).toBe(false);
      const questions =
        await getTestServices().questionService.listQuestions("test-1");
      expect(questions).toHaveLength(0);
    });
  });
});

describe("Feature: a teacher chooses all-or-nothing or partial credit for a multi-select question", () => {
  it("persists the chosen grading strategy when adding a multi_select question", async () => {
    const formData = new FormData();
    formData.set("type", "multi_select");
    formData.set("testId", "test-1");
    formData.set("courseId", "course-1");
    formData.set("title", "Pick the prime numbers");
    formData.set("content", "Choose all that apply.");
    formData.set(
      "options",
      JSON.stringify([
        { text: "2", isCorrect: true },
        { text: "3", isCorrect: true },
        { text: "4", isCorrect: false },
      ]),
    );
    formData.set("mcGradingStrategy", "partial");

    const result = await addQuestionAction(null, formData);

    expect(result.success).toBe(true);
    const [question] =
      await getTestServices().questionService.listQuestions("test-1");
    expect((question as MultiSelectQuestion).mcGradingStrategy).toBe("partial");
    // And the result names the stored question so the page can scroll to it
    expect(result).toMatchObject({
      questionId: question.id,
      order: question.order,
    });
  });

  it("persists a changed grading strategy when editing a multi_select question", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Pick the prime numbers",
        content: "Choose all that apply.",
        type: "multi_select",
        options: [
          { text: "2", isCorrect: true },
          { text: "3", isCorrect: true },
          { text: "4", isCorrect: false },
        ],
        mcGradingStrategy: "all_or_nothing",
        createdBy: "admin-1",
      },
    );

    const formData = new FormData();
    formData.set("questionId", question.id);
    formData.set("testId", "test-1");
    formData.set("courseId", "course-1");
    formData.set("mcGradingStrategy", "partial");

    const result = await updateQuestionAction(null, formData);

    expect(result.success).toBe(true);
    const [updated] =
      await getTestServices().questionService.listQuestions("test-1");
    expect((updated as MultiSelectQuestion).mcGradingStrategy).toBe("partial");
  });

  it("scores the next submission with the edited rule while an earlier submission keeps its score", async () => {
    const services = getTestServices();
    const question = await services.questionService.addQuestion("test-1", {
      title: "Pick the prime numbers",
      content: "Choose all that apply.",
      type: "multi_select",
      options: [
        { text: "2", isCorrect: true },
        { text: "3", isCorrect: true },
        { text: "4", isCorrect: false },
      ],
      mcGradingStrategy: "all_or_nothing",
      createdBy: "admin-1",
    });
    // One of the two correct options: 0 under all-or-nothing, 50 under partial.
    const halfRight = {
      type: "mc" as const,
      selectedIds: [question.options[0].id],
    };
    await services.answerService.submitAnswer({
      testId: "test-1",
      questionId: question.id,
      studentId: "student-before",
      answer: halfRight,
    });
    await services.testSubmissionService.submitTest("test-1", "student-before");

    const formData = new FormData();
    formData.set("questionId", question.id);
    formData.set("testId", "test-1");
    formData.set("courseId", "course-1");
    formData.set("mcGradingStrategy", "partial");
    expect((await updateQuestionAction(null, formData)).success).toBe(true);

    await services.answerService.submitAnswer({
      testId: "test-1",
      questionId: question.id,
      studentId: "student-after",
      answer: halfRight,
    });
    await services.testSubmissionService.submitTest("test-1", "student-after");

    const [earlier] = await services.gradeService.getGrades(
      "test-1",
      "student-before",
    );
    const [later] = await services.gradeService.getGrades(
      "test-1",
      "student-after",
    );
    expect(earlier.score).toBe(0);
    expect(later.score).toBe(50);
  });
});

/** Builds the FormData the question-edit panel submits. */
function buildEditFormData(
  questionId: string,
  answerRevealMode: "inherit" | "diff" | "plain",
): FormData {
  const formData = new FormData();
  formData.set("questionId", questionId);
  formData.set("testId", "test-1");
  formData.set("courseId", "course-1");
  formData.set("answerRevealMode", answerRevealMode);
  return formData;
}

describe("Feature: a teacher corrects how a question shows its answer (Step 19)", () => {
  it("persists a switched answer-reveal override", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );

    const result = await updateQuestionAction(
      null,
      buildEditFormData(question.id, "plain"),
    );

    expect(result.success).toBe(true);
    const [updated] = (await getTestServices().questionService.listQuestions(
      "test-1",
    )) as FreeTextQuestion[];
    expect(updated.answerRevealMode).toBe("plain");
  });

  it("clears a set override back to inheriting the test's default", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
        answerRevealMode: "diff",
      },
    );

    const result = await updateQuestionAction(
      null,
      buildEditFormData(question.id, "inherit"),
    );

    expect(result.success).toBe(true);
    const [updated] = (await getTestServices().questionService.listQuestions(
      "test-1",
    )) as FreeTextQuestion[];
    expect(updated.answerRevealMode).toBeUndefined();
  });

  it("refuses a non-admin caller and persists nothing", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );
    requireAdminSession.mockRejectedValue(new Error("not admin"));

    const result = await updateQuestionAction(
      null,
      buildEditFormData(question.id, "plain"),
    );

    expect(result.success).toBe(false);
    expect(result.message).toContain("Unauthorized");
    const [unchanged] = (await getTestServices().questionService.listQuestions(
      "test-1",
    )) as FreeTextQuestion[];
    expect(unchanged.answerRevealMode).toBeUndefined();
  });
});

/** Builds the FormData the question-edit panel submits for a title/content correction. */
function buildTitleContentEditFormData(
  questionId: string,
  title: string,
  content: string,
): FormData {
  const formData = new FormData();
  formData.set("questionId", questionId);
  formData.set("testId", "test-1");
  formData.set("courseId", "course-1");
  formData.set("title", title);
  formData.set("content", content);
  return formData;
}

describe("Feature: a teacher fixes a question's title and body (Step 26)", () => {
  it("persists a corrected title and content", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );

    const result = await updateQuestionAction(
      null,
      buildTitleContentEditFormData(
        question.id,
        "Explain gravity (revised)",
        "Write two sentences.",
      ),
    );

    expect(result.success).toBe(true);
    const [updated] =
      await getTestServices().questionService.listQuestions("test-1");
    expect(updated.title).toBe("Explain gravity (revised)");
    expect(updated.content).toBe("Write two sentences.");
  });

  it("rejects a blank title and persists nothing", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );

    const result = await updateQuestionAction(
      null,
      buildTitleContentEditFormData(question.id, "   ", "Write two sentences."),
    );

    expect(result.success).toBe(false);
    const [unchanged] =
      await getTestServices().questionService.listQuestions("test-1");
    expect(unchanged.title).toBe("Explain gravity");
    expect(unchanged.content).toBe("In your own words.");
  });
});

/** Builds the FormData the question-edit panel submits for an options rewrite. */
function buildOptionsEditFormData(
  questionId: string,
  options: { id?: string; text: string; isCorrect: boolean }[],
): FormData {
  const formData = new FormData();
  formData.set("questionId", questionId);
  formData.set("testId", "test-1");
  formData.set("courseId", "course-1");
  formData.set("options", JSON.stringify(options));
  return formData;
}

describe("Feature: a teacher rewrites a question's answer options (Step 27)", () => {
  it("persists a rewritten option list, preserving the kept option's id", async () => {
    const question = (await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Pick the capital",
        content: "Choose one.",
        createdBy: "admin-1",
        type: "single_select",
        options: [
          { text: "Paris", isCorrect: true },
          { text: "London", isCorrect: false },
        ],
      },
    )) as SingleSelectQuestion;
    const parisId = question.options.find((o) => o.text === "Paris")?.id;

    const result = await updateQuestionAction(
      null,
      buildOptionsEditFormData(question.id, [
        { id: parisId, text: "Paris (capital of France)", isCorrect: true },
        { text: "Berlin", isCorrect: false },
      ]),
    );

    expect(result.success).toBe(true);
    const [updated] = (await getTestServices().questionService.listQuestions(
      "test-1",
    )) as SingleSelectQuestion[];
    expect(updated.options.find((o) => o.id === parisId)?.text).toBe(
      "Paris (capital of France)",
    );
    expect(updated.options.map((o) => o.text)).toContain("Berlin");
  });

  it("rejects an options edit that fails the MC rule and persists nothing", async () => {
    const question = (await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Pick the capital",
        content: "Choose one.",
        createdBy: "admin-1",
        type: "single_select",
        options: [
          { text: "Paris", isCorrect: true },
          { text: "London", isCorrect: false },
        ],
      },
    )) as SingleSelectQuestion;

    const result = await updateQuestionAction(
      null,
      buildOptionsEditFormData(question.id, [
        { text: "Paris", isCorrect: false },
        { text: "London", isCorrect: false },
      ]),
    );

    expect(result.success).toBe(false);
    const [unchanged] = (await getTestServices().questionService.listQuestions(
      "test-1",
    )) as SingleSelectQuestion[];
    expect(unchanged.options.find((o) => o.text === "Paris")?.isCorrect).toBe(
      true,
    );
  });
});

/** Builds the FormData the question-edit panel submits for a type switch. */
function buildTypeEditFormData(
  questionId: string,
  type: string,
  options?: { id?: string; text: string; isCorrect: boolean }[],
): FormData {
  const formData = new FormData();
  formData.set("questionId", questionId);
  formData.set("testId", "test-1");
  formData.set("courseId", "course-1");
  formData.set("type", type);
  if (options !== undefined) {
    formData.set("options", JSON.stringify(options));
  }
  return formData;
}

describe("Feature: a teacher changes a question's type (Step 28)", () => {
  it("switches a free_text question into single_select, persisting the new options", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
        referenceAnswer: "Objects with mass attract each other.",
      },
    );

    const result = await updateQuestionAction(
      null,
      buildTypeEditFormData(question.id, "single_select", [
        { text: "Force", isCorrect: true },
        { text: "Energy", isCorrect: false },
      ]),
    );

    expect(result.success).toBe(true);
    const [updated] = (await getTestServices().questionService.listQuestions(
      "test-1",
    )) as SingleSelectQuestion[];
    expect(updated.type).toBe("single_select");
    expect(updated.options.map((o) => o.text)).toEqual(["Force", "Energy"]);
  });

  it("rejects switching into single_select with no options and persists nothing", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );

    const result = await updateQuestionAction(
      null,
      buildTypeEditFormData(question.id, "single_select"),
    );

    expect(result.success).toBe(false);
    const [unchanged] =
      await getTestServices().questionService.listQuestions("test-1");
    expect(unchanged.type).toBe("free_text");
  });

  it("stores no options when switching into free_text, even though the FormData still carries an options payload (D54 — the type governs, not the payload)", async () => {
    const question = (await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Pick the capital",
        content: "Choose one.",
        createdBy: "admin-1",
        type: "single_select",
        options: [
          { text: "Paris", isCorrect: true },
          { text: "London", isCorrect: false },
        ],
      },
    )) as SingleSelectQuestion;

    const result = await updateQuestionAction(
      null,
      buildTypeEditFormData(question.id, "free_text", [
        { text: "Paris", isCorrect: true },
        { text: "London", isCorrect: false },
      ]),
    );

    expect(result.success).toBe(true);
    const doc = await db
      .collection<QuestionDocument>("question")
      .findOne({ id: question.id });
    expect(doc?.type).toBe("free_text");
    expect(doc?.options).toBeNull();
  });
});

/** Builds the FormData the delete-question button submits. */
function buildDeleteQuestionFormData(questionId: string): FormData {
  const formData = new FormData();
  formData.set("questionId", questionId);
  formData.set("testId", "test-1");
  formData.set("courseId", "course-1");
  return formData;
}

describe("Feature: a teacher deletes a question from a test (Step 29)", () => {
  it("soft-deletes the question so it no longer appears in the test's question list", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );

    const result = await deleteQuestionAction(
      null,
      buildDeleteQuestionFormData(question.id),
    );

    expect(result.success).toBe(true);
    const remaining =
      await getTestServices().questionService.listQuestions("test-1");
    expect(remaining).toEqual([]);
  });

  it("refuses a non-admin caller and persists nothing", async () => {
    const question = await getTestServices().questionService.addQuestion(
      "test-1",
      {
        title: "Explain gravity",
        content: "In your own words.",
        createdBy: "admin-1",
      },
    );
    requireAdminSession.mockRejectedValue(new Error("not admin"));

    const result = await deleteQuestionAction(
      null,
      buildDeleteQuestionFormData(question.id),
    );

    expect(result.success).toBe(false);
    expect(result.message).toContain("Unauthorized");
    const remaining =
      await getTestServices().questionService.listQuestions("test-1");
    expect(remaining).toHaveLength(1);
  });
});

describe("Feature: a teacher imports questions from a JSON file", () => {
  it("reads the imported count with correct grammar, not the literal '(s)'", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin-1",
    });

    const formData = new FormData();
    formData.set("testId", test.id);
    formData.set("courseId", course.id);
    const file = new File(
      [JSON.stringify([{ title: "Q1", content: "C1" }])],
      "questions.json",
      { type: "application/json" },
    );
    formData.set("file", file);

    const result = await importQuestionsAction(null, formData);

    expect(result.message).toBe("Successfully imported 1 question");
    expect(result.message).not.toContain("question(s)");
  });

  it.each([
    [
      "not a list",
      "This is not a questions file, or it is damaged. Choose another file.",
    ],
    [
      "{}",
      "This is not a questions file, or it is damaged. Choose another file.",
    ],
    ["[{}]", "Each question must have a title"],
    ['[{"title":"Q1"}]', "Each question must have content"],
  ])("refuses the file %s in plain words", async (body, message) => {
    const formData = new FormData();
    formData.set("testId", "test-1");
    formData.set("courseId", "course-1");
    formData.set("file", new File([body], "questions.json"));

    const result = await importQuestionsAction(null, formData);

    expect(result).toEqual({ success: false, message });
  });

  it("accepts an empty list and reports zero questions imported", async () => {
    const services = getTestServices();
    const course = await services.courseService.createCourse({
      title: "Course",
      description: "",
      createdBy: "admin-1",
    });
    const test = await services.testService.createTest(course.id, {
      title: "Test",
      description: "",
      createdBy: "admin-1",
    });

    const formData = new FormData();
    formData.set("testId", test.id);
    formData.set("courseId", course.id);
    formData.set(
      "file",
      new File(["[]"], "questions.json", { type: "application/json" }),
    );

    const result = await importQuestionsAction(null, formData);

    expect(result).toEqual({
      success: true,
      message: "Successfully imported 0 questions",
    });
    expect(await services.questionService.listQuestions(test.id)).toHaveLength(
      0,
    );
  });
});

describe("Feature: a teacher re-marks students' answers after changing a choice question's key", () => {
  /** A handed-in student who picked option A (the key), scored 100 at hand-in. */
  async function seedHandedInPick(
    studentId: string,
    testId = "test-1",
    schoolId = TEST_SCHOOL_ID,
  ) {
    const services = getTestServices(schoolId);
    const question = (await services.questionService.addQuestion(testId, {
      title: "Pick one",
      content: "Which?",
      type: "single_select",
      options: [
        { text: "A", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
      createdBy: "admin-1",
    })) as SingleSelectQuestion;
    await services.answerService.submitAnswer({
      testId,
      questionId: question.id,
      studentId,
      answer: { type: "mc", selectedIds: [question.options[0].id] },
    });
    await services.testSubmissionService.submitTest(testId, studentId);
    return question;
  }

  /** A test row of the given school, under the given course. */
  async function insertTest(id: string, courseId: string, schoolId: string) {
    await db.collection<TestDocument>("test").insertOne({
      id,
      courseId,
      title: id,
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
      schoolId,
    });
  }

  /** The form a key change to option B submits, ticked or not. */
  function buildKeyChangeFormData(
    question: SingleSelectQuestion,
    remark: boolean,
    ids: { testId: string; courseId: string } = {
      testId: "test-1",
      courseId: "course-1",
    },
  ): FormData {
    const formData = new FormData();
    formData.set("questionId", question.id);
    formData.set("testId", ids.testId);
    formData.set("courseId", ids.courseId);
    formData.set(
      "options",
      JSON.stringify([
        { id: question.options[0].id, text: "A", isCorrect: false },
        { id: question.options[1].id, text: "B", isCorrect: true },
      ]),
    );
    if (remark) formData.set("remarkChoiceAnswers", "1");
    return formData;
  }

  it("re-scores the handed-in answer from the new key and refreshes the grade and student pages when ticked", async () => {
    const services = getTestServices();
    const question = await seedHandedInPick("student-1");

    // When the key moves to B with the re-mark flag set
    const result = await updateQuestionAction(
      null,
      buildKeyChangeFormData(question, true),
    );

    // Then the student's A is now wrong, and every page that shows the score refreshes
    expect(result.success).toBe(true);
    const [grade] = await services.gradeService.getGrades(
      "test-1",
      "student-1",
    );
    expect(grade.score).toBe(0);
    const refreshed = vi
      .mocked(revalidatePath)
      .mock.calls.map(([path]) => path);
    expect(refreshed).toEqual(
      expect.arrayContaining([
        "/admin/courses/course-1/tests/test-1",
        "/admin/courses/course-1/tests/test-1/submissions",
        "/admin/courses/course-1/tests/test-1/grading",
        "/admin/courses/course-1",
        "/admin/grading",
        "/admin/grading/test-1",
        "/student/courses/course-1/tests/test-1",
        "/student/courses/course-1",
      ]),
    );
  });

  it("leaves the saved score alone when the flag is absent", async () => {
    const services = getTestServices();
    const question = await seedHandedInPick("student-1");

    // When the key moves to B without the re-mark flag
    const result = await updateQuestionAction(
      null,
      buildKeyChangeFormData(question, false),
    );

    // Then the old score stays and only the test page refreshes
    expect(result.success).toBe(true);
    const [grade] = await services.gradeService.getGrades(
      "test-1",
      "student-1",
    );
    expect(grade.score).toBe(100);
    const refreshed = vi
      .mocked(revalidatePath)
      .mock.calls.map(([path]) => path);
    expect(refreshed).toContain("/admin/courses/course-1/tests/test-1");
    expect(refreshed).not.toContain(
      "/admin/courses/course-1/tests/test-1/submissions",
    );
    expect(refreshed).not.toContain("/admin/grading");
  });

  it("re-marks nothing when the test belongs to another school", async () => {
    const otherSchool = await addTestSchool("School B");
    await insertTest("test-foreign", "course-foreign", otherSchool.id);
    const question = await seedHandedInPick(
      "student-b",
      "test-foreign",
      otherSchool.id,
    );

    // When the flag arrives naming the other school's test
    const result = await updateQuestionAction(
      null,
      buildKeyChangeFormData(question, true, {
        testId: "test-foreign",
        courseId: "course-foreign",
      }),
    );

    // Then the action refuses and the other school's grade keeps its score
    expect(result.success).toBe(false);
    const [grade] = await getTestServices(
      otherSchool.id,
    ).gradeService.getGrades("test-foreign", "student-b");
    expect(grade.score).toBe(100);
  });

  it("re-marks nothing when the test sits under a different course than the one named", async () => {
    const question = await seedHandedInPick("student-1");

    // When the flag arrives with the test's id but another course's id
    const result = await updateQuestionAction(
      null,
      buildKeyChangeFormData(question, true, {
        testId: "test-1",
        courseId: "course-2",
      }),
    );

    // Then the action refuses and the saved score stays
    expect(result.success).toBe(false);
    const [grade] = await getTestServices().gradeService.getGrades(
      "test-1",
      "student-1",
    );
    expect(grade.score).toBe(100);
  });

  it("re-marks nothing when the question belongs to another test of the same school", async () => {
    await insertTest("test-2", "course-1", TEST_SCHOOL_ID);
    const otherTestQuestion = await seedHandedInPick("student-2", "test-2");

    // When the flag names this test with the other test's question
    const result = await updateQuestionAction(
      null,
      buildKeyChangeFormData(otherTestQuestion, true),
    );

    // Then the action refuses and the other test's grade keeps its score
    expect(result.success).toBe(false);
    const [grade] = await getTestServices().gradeService.getGrades(
      "test-2",
      "student-2",
    );
    expect(grade.score).toBe(100);
  });
});

describe("Feature: saving after the login ended", () => {
  const actionsAndEndings = [
    [updateQuestionAction, "save the question"],
    [addQuestionAction, "add the question"],
    [importQuestionsAction, "import the questions"],
    [deleteQuestionAction, "delete the question"],
    [deleteTestAction, "delete the test"],
    [requestUploadSlotsAction, "upload the picture"],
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

    const call = updateQuestionAction as unknown as (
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
