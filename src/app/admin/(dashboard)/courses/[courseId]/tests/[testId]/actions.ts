"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidateGradingPaths } from "src/app/admin/(dashboard)/grading/page-body/revalidate-grading-paths";
import { getAuthService } from "src/lib/auth-singleton";
import { withSpan } from "src/lib/observability/with-span";
import { pluralize } from "src/lib/pluralize";
import { deleteUnreferencedMedia } from "src/lib/question-media-cleanup";
import type { MediaChange } from "src/lib/question-media-merge";
import type { UpdateQuestionInput } from "src/lib/question-service";
import {
  getChoiceRemarkService,
  getQuestionService,
  getS3StorageService,
  getTestService,
} from "src/lib/services-singleton";
import { signedOutReply } from "src/lib/signed-out";
import { buildTestSubmissionsHref } from "./href";
import {
  mediaChangeSchemaFor,
  type SubmittedMedia,
  submittedMediaSchemaFor,
} from "./question-media.schema";
import { assertQuestionInTest, resolveOwnedTest } from "./test-parent-check";
import {
  addQuestionSchema,
  editQuestionSchema,
  importQuestionsFileSchema,
  NOT_A_QUESTIONS_FILE,
} from "./test-question.schema";

export interface AddQuestionState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
  /** The stored question, so the page can scroll to it. Present on success. */
  questionId?: string;
  order?: number;
}

export interface UpdateQuestionState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
}

/**
 * Server action: corrects a question a teacher already wrote (Step 19 wires
 * only `answerRevealMode`; Steps 20/26-28 grow the same schema and method).
 */
export async function updateQuestionAction(
  _prevState: UpdateQuestionState | null,
  formData: FormData,
): Promise<UpdateQuestionState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let adminUserId: string;
  let schoolId: string;
  try {
    const session = await authService.requireAdminSession(requestHeaders);
    adminUserId = session.userId;
    schoolId = session.school.id;
  } catch (error) {
    return (
      signedOutReply(error, "save the question") ?? {
        success: false,
        message: "Unauthorized: admin access required",
      }
    );
  }

  // Options arrive as a JSON string (mirrors addQuestionAction) — only
  // present when the panel rendered an options editor for this question.
  const optionsJson = formData.get("options")?.toString();
  let options: { id?: string; text: string; isCorrect: boolean }[] | undefined;
  if (optionsJson) {
    try {
      options = JSON.parse(optionsJson);
    } catch {
      return { success: false, message: "Invalid options format" };
    }
  }

  // Present only when the teacher changed the picture list; absent leaves it alone.
  const mediaJson = formData.get("media")?.toString();
  let media: MediaChange | undefined;
  if (mediaJson !== undefined) {
    let rawMedia: unknown;
    try {
      rawMedia = JSON.parse(mediaJson);
    } catch {
      return { success: false, message: "Invalid media format" };
    }
    const parsedMedia = mediaChangeSchemaFor(schoolId).safeParse(rawMedia);
    if (!parsedMedia.success) {
      return { success: false, message: parsedMedia.error.issues[0].message };
    }
    media = parsedMedia.data;
  }

  const parsed = editQuestionSchema.safeParse({
    questionId: formData.get("questionId"),
    testId: formData.get("testId"),
    courseId: formData.get("courseId"),
    answerRevealMode: formData.get("answerRevealMode") ?? undefined,
    referenceAnswer: formData.get("referenceAnswer") ?? undefined,
    explanation: formData.get("explanation") ?? undefined,
    title: formData.get("title") ?? undefined,
    content: formData.get("content") ?? undefined,
    ...(options !== undefined && { options }),
    type: formData.get("type") ?? undefined,
    mcGradingStrategy: formData.get("mcGradingStrategy") ?? undefined,
    remarkChoiceAnswers: formData.get("remarkChoiceAnswers") ?? undefined,
  });

  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0].message };
  }

  try {
    return await withSpan(
      "action.updateQuestionAction",
      {
        "lms.action.name": "updateQuestionAction",
        "lms.question.id": parsed.data.questionId,
        "lms.test.id": parsed.data.testId,
      },
      async () => {
        const testService = await getTestService(schoolId);
        await resolveOwnedTest(
          testService,
          parsed.data.testId,
          parsed.data.courseId,
        );
        const questionService = await getQuestionService(schoolId);
        await assertQuestionInTest(
          questionService,
          parsed.data.testId,
          parsed.data.questionId,
        );
        const data = parsed.data;

        // Each field is only touched when its control actually rendered
        // (D8: `answerRevealMode`/`referenceAnswer` are free-text-only) —
        // absent from FormData means "leave unchanged", not "clear".
        const input: UpdateQuestionInput = {};
        if (data.answerRevealMode !== undefined) {
          // "inherit" is the form's sentinel for explicitly clearing the
          // override back to the test's own default (D2) — never `undefined`.
          input.answerRevealMode =
            data.answerRevealMode === "inherit" ? null : data.answerRevealMode;
        }
        if (data.referenceAnswer !== undefined) {
          // Blank normalizes to "cleared" (null), matching addQuestionAction's
          // `data.referenceAnswer || undefined` rule — never a stored "".
          input.referenceAnswer =
            data.referenceAnswer.trim() === ""
              ? null
              : data.referenceAnswer.trim();
        }
        if (data.explanation !== undefined) {
          input.explanation =
            data.explanation.trim() === "" ? null : data.explanation.trim();
        }
        // title/content have no clear state (D8 doesn't apply) — the schema
        // already refused a blank title, so whatever arrives here is set as-is.
        if (data.title !== undefined) {
          input.title = data.title;
        }
        if (data.content !== undefined) {
          input.content = data.content;
        }
        if (data.options !== undefined) {
          input.options = data.options;
        }
        if (data.type !== undefined) {
          input.type = data.type;
        }
        if (data.mcGradingStrategy !== undefined) {
          input.mcGradingStrategy = data.mcGradingStrategy;
        }

        if (media !== undefined) {
          input.media = media;
        }

        const { removedMediaKeys } = await questionService.updateQuestion(
          data.testId,
          data.questionId,
          input,
          adminUserId,
        );

        if (removedMediaKeys.length > 0) {
          await deleteUnreferencedMedia(
            questionService,
            await getS3StorageService(),
            removedMediaKeys,
          );
        }

        revalidatePath(`/admin/courses/${data.courseId}/tests/${data.testId}`);

        if (data.remarkChoiceAnswers) {
          // Runs after the save so students are scored against the saved key
          await (await getChoiceRemarkService(schoolId)).remarkQuestion(
            data.testId,
            data.questionId,
          );
          // Every page that shows a score, so a new score is never served stale
          revalidateGradingPaths(data.courseId, data.testId, [
            buildTestSubmissionsHref(data.courseId, data.testId),
            `/admin/courses/${data.courseId}`,
            `/student/courses/${data.courseId}/tests/${data.testId}`,
            `/student/courses/${data.courseId}`,
          ]);
        }

        return { success: true, message: "Question updated" };
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to update question";
    return { success: false, message };
  }
}

export interface ImportQuestionsState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
}

/**
 * Server action: adds a single question to a test.
 */
export async function addQuestionAction(
  _prevState: AddQuestionState | null,
  formData: FormData,
): Promise<AddQuestionState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let adminUserId: string;
  let schoolId: string;
  try {
    const session = await authService.requireAdminSession(requestHeaders);
    adminUserId = session.userId;
    schoolId = session.school.id;
  } catch (error) {
    return (
      signedOutReply(error, "add the question") ?? {
        success: false,
        message: "Unauthorized: admin access required",
      }
    );
  }

  const type = (formData.get("type") ?? "free_text").toString() as
    | "free_text"
    | "single_select"
    | "multi_select"
    | "image_answer";

  // Parse MC options if present
  const optionsJson = formData.get("options")?.toString();
  let options: { text: string; isCorrect: boolean }[] | undefined;
  if (optionsJson) {
    try {
      options = JSON.parse(optionsJson);
    } catch {
      return { success: false, message: "Invalid options format" };
    }
  }

  const parsed = addQuestionSchema.safeParse({
    type,
    testId: formData.get("testId"),
    courseId: formData.get("courseId"),
    title: formData.get("title"),
    content: formData.get("content"),
    ...(options !== undefined && { options }),
    explanation: formData.get("explanation")?.toString(),
    referenceAnswer: formData.get("referenceAnswer")?.toString(),
    answerRevealMode: formData.get("answerRevealMode")?.toString(),
    mcGradingStrategy: formData.get("mcGradingStrategy")?.toString(),
  });

  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0].message };
  }

  // Parse + validate attached media (already uploaded to S3) if present.
  const mediaJson = formData.get("media")?.toString();
  let media: SubmittedMedia = [];
  if (mediaJson) {
    let rawMedia: unknown;
    try {
      rawMedia = JSON.parse(mediaJson);
    } catch {
      return { success: false, message: "Invalid media format" };
    }
    const parsedMedia = submittedMediaSchemaFor(schoolId).safeParse(rawMedia);
    if (!parsedMedia.success) {
      return { success: false, message: parsedMedia.error.issues[0].message };
    }
    media = parsedMedia.data;
  }

  try {
    return await withSpan(
      "action.addQuestionAction",
      {
        "lms.action.name": "addQuestionAction",
        "lms.test.id": parsed.data.testId,
        "lms.course.id": parsed.data.courseId,
      },
      async () => {
        const testService = await getTestService(schoolId);
        await resolveOwnedTest(
          testService,
          parsed.data.testId,
          parsed.data.courseId,
        );
        const questionService = await getQuestionService(schoolId);
        const data = parsed.data;
        let created: { id: string; order: number };
        if (data.type === "free_text") {
          created = await questionService.addQuestion(data.testId, {
            title: data.title,
            content: data.content,
            type: "free_text",
            createdBy: adminUserId,
            media,
            // Blank/whitespace-only values normalize to "absent" (persisted null).
            referenceAnswer: data.referenceAnswer || undefined,
            explanation: data.explanation || undefined,
            // "inherit" is the form's explicit "use the test's setting" choice.
            answerRevealMode:
              data.answerRevealMode === "inherit"
                ? undefined
                : data.answerRevealMode,
          });
        } else if (data.type === "image_answer") {
          created = await questionService.addQuestion(data.testId, {
            title: data.title,
            content: data.content,
            type: "image_answer",
            createdBy: adminUserId,
            media,
          });
        } else if (data.type === "single_select") {
          created = await questionService.addQuestion(data.testId, {
            title: data.title,
            content: data.content,
            type: "single_select",
            options: data.options,
            createdBy: adminUserId,
            media,
            // Blank/whitespace-only explanation normalizes to "absent" (persisted null).
            explanation: data.explanation || undefined,
          });
        } else {
          created = await questionService.addQuestion(data.testId, {
            title: data.title,
            content: data.content,
            type: "multi_select",
            options: data.options,
            mcGradingStrategy: data.mcGradingStrategy,
            createdBy: adminUserId,
            media,
            explanation: data.explanation || undefined,
          });
        }

        revalidatePath(`/admin/courses/${data.courseId}/tests/${data.testId}`);

        return {
          success: true,
          message: `Question "${data.title}" added successfully`,
          questionId: created.id,
          order: created.order,
        };
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to add question";
    return { success: false, message };
  }
}

/**
 * Server action: imports questions from a JSON file.
 * Expected format: [{ "title": "...", "content": "..." }, ...]
 */
export async function importQuestionsAction(
  _prevState: ImportQuestionsState | null,
  formData: FormData,
): Promise<ImportQuestionsState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let adminUserId: string;
  let schoolId: string;
  try {
    const session = await authService.requireAdminSession(requestHeaders);
    adminUserId = session.userId;
    schoolId = session.school.id;
  } catch (error) {
    return (
      signedOutReply(error, "import the questions") ?? {
        success: false,
        message: "Unauthorized: admin access required",
      }
    );
  }

  const testId = formData.get("testId")?.toString() ?? "";
  const courseId = formData.get("courseId")?.toString() ?? "";
  const file = formData.get("file") as File | null;

  if (!testId) {
    return { success: false, message: "Test ID is missing" };
  }

  if (!file || file.size === 0) {
    return { success: false, message: "Choose a questions file first" };
  }

  try {
    return await withSpan(
      "action.importQuestionsAction",
      {
        "lms.action.name": "importQuestionsAction",
        "lms.test.id": testId,
        "lms.course.id": courseId,
      },
      async () => {
        const text = await file.text();
        const rawParsed = JSON.parse(text);

        const validated = importQuestionsFileSchema.safeParse(rawParsed);
        if (!validated.success) {
          return {
            success: false,
            message: validated.error.issues[0].message,
          };
        }

        const testService = await getTestService(schoolId);
        await resolveOwnedTest(testService, testId, courseId);

        const questionService = await getQuestionService(schoolId);
        const imported = await questionService.importQuestions(
          testId,
          validated.data,
          adminUserId,
        );

        revalidatePath(`/admin/courses/${courseId}/tests/${testId}`);

        return {
          success: true,
          message: `Successfully imported ${imported.length} ${pluralize(imported.length, "question")}`,
        };
      },
    );
  } catch (error) {
    if (error instanceof SyntaxError) {
      console.error("JSON parse error:", error.message);
      return { success: false, message: NOT_A_QUESTIONS_FILE };
    }
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to import questions";
    return { success: false, message };
  }
}

export interface DeleteTestState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
}

/**
 * Server action: soft deletes a test from a course.
 */
export async function deleteTestAction(
  _prevState: DeleteTestState | null,
  formData: FormData,
): Promise<DeleteTestState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let adminUserId: string;
  let schoolId: string;
  try {
    const session = await authService.requireAdminSession(requestHeaders);
    adminUserId = session.userId;
    schoolId = session.school.id;
  } catch (error) {
    return (
      signedOutReply(error, "delete the test") ?? {
        success: false,
        message: "Unauthorized: admin access required",
      }
    );
  }

  const testId = formData.get("testId")?.toString() ?? "";
  const courseId = formData.get("courseId")?.toString() ?? "";

  if (!testId || !courseId) {
    return { success: false, message: "Test ID or Course ID is missing" };
  }

  try {
    await withSpan(
      "action.deleteTestAction",
      {
        "lms.action.name": "deleteTestAction",
        "lms.test.id": testId,
        "lms.course.id": courseId,
      },
      async () => {
        const testService = await getTestService(schoolId);
        await resolveOwnedTest(testService, testId, courseId);
        await testService.deleteTest(testId, adminUserId);

        revalidatePath(`/admin/courses/${courseId}`);
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to delete test";
    return { success: false, message };
  }

  // Outside the try: redirect() throws, and the catch would turn it into a failure.
  redirect(`/admin/courses/${courseId}`);
}

export interface DeleteQuestionState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
}

/**
 * Server action: soft-deletes a question from a test (Step 29 / D37/D47).
 */
export async function deleteQuestionAction(
  _prevState: DeleteQuestionState | null,
  formData: FormData,
): Promise<DeleteQuestionState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let adminUserId: string;
  let schoolId: string;
  try {
    const session = await authService.requireAdminSession(requestHeaders);
    adminUserId = session.userId;
    schoolId = session.school.id;
  } catch (error) {
    return (
      signedOutReply(error, "delete the question") ?? {
        success: false,
        message: "Unauthorized: admin access required",
      }
    );
  }

  const questionId = formData.get("questionId")?.toString() ?? "";
  const testId = formData.get("testId")?.toString() ?? "";
  const courseId = formData.get("courseId")?.toString() ?? "";

  if (!questionId || !testId || !courseId) {
    return {
      success: false,
      message: "Question ID, Test ID or Course ID is missing",
    };
  }

  try {
    return await withSpan(
      "action.deleteQuestionAction",
      {
        "lms.action.name": "deleteQuestionAction",
        "lms.question.id": questionId,
        "lms.test.id": testId,
      },
      async () => {
        const testService = await getTestService(schoolId);
        await resolveOwnedTest(testService, testId, courseId);
        const questionService = await getQuestionService(schoolId);
        await assertQuestionInTest(questionService, testId, questionId);
        await questionService.deleteQuestion(testId, questionId, adminUserId);

        revalidatePath(`/admin/courses/${courseId}/tests/${testId}`);

        return { success: true, message: "Question deleted" };
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to delete question";
    return { success: false, message };
  }
}
