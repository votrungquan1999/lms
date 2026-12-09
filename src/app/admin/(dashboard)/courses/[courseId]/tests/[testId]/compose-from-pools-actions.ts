"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getAuthService } from "src/lib/auth-singleton";
import { withSpan } from "src/lib/observability/with-span";
import {
  getPoolQuestionService,
  getQuestionPoolService,
  getQuestionService,
  getTestService,
} from "src/lib/services-singleton";
import { signedOutReply } from "src/lib/signed-out";
import { z } from "zod";
import { resolveOwnedTest } from "./test-parent-check";

/** Names the pool(s) a zero-count draw is blamed on ("X has" / "X, Y have"). */
function formatEmptyPoolsMessage(names: string[]): string {
  const verb = names.length === 1 ? "has" : "have";
  return `${names.join(", ")} ${verb} no questions to draw`;
}

const composeSchema = z.object({
  testId: z.string().min(1, "Test ID is missing"),
  courseId: z.string().min(1, "Course ID is missing"),
  selections: z
    .array(
      z.object({
        poolId: z.string().min(1),
        count: z.number().int().min(1),
      }),
    )
    .min(1, "Select at least one pool"),
});

export interface ComposeFromPoolsState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
}

/**
 * Server action: composes questions into a test by drawing from selected pools.
 * Resolves each pool's snapshot inputs, then delegates the snapshot/insert to
 * `QuestionService.composeFromPools`.
 */
export async function composeFromPoolsAction(
  _prevState: ComposeFromPoolsState | null,
  formData: FormData,
): Promise<ComposeFromPoolsState> {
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
      signedOutReply(error, "add the questions") ?? {
        success: false,
        message: "Unauthorized: admin access required",
      }
    );
  }

  const selectionsJson = formData.get("selections")?.toString();
  let rawSelections: unknown;
  try {
    rawSelections = selectionsJson ? JSON.parse(selectionsJson) : [];
  } catch {
    return { success: false, message: "Invalid selections format" };
  }

  const parsed = composeSchema.safeParse({
    testId: formData.get("testId"),
    courseId: formData.get("courseId"),
    selections: rawSelections,
  });

  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0].message };
  }

  try {
    return await withSpan(
      "action.composeFromPoolsAction",
      {
        "lms.action.name": "composeFromPoolsAction",
        "lms.test.id": parsed.data.testId,
      },
      async () => {
        const testService = await getTestService(schoolId);
        await resolveOwnedTest(
          testService,
          parsed.data.testId,
          parsed.data.courseId,
        );

        const poolQuestionService = await getPoolQuestionService(schoolId);
        const questionService = await getQuestionService(schoolId);

        // Keep poolId alongside each resolved selection so an empty draw can
        // name its pool instead of a generic "the selected pools" message.
        const resolvedSelections = await Promise.all(
          parsed.data.selections.map(async (selection) => ({
            poolId: selection.poolId,
            count: selection.count,
            questions: await poolQuestionService.listSnapshotInputs(
              selection.poolId,
            ),
          })),
        );

        const testPath = `/admin/courses/${parsed.data.courseId}/tests/${parsed.data.testId}`;
        // The "available" counts render on the From question bank page.
        const fromBankPath = `${testPath}/from-bank`;
        const composed = await questionService.composeFromPools(
          parsed.data.testId,
          resolvedSelections,
          adminUserId,
        );

        // A pool can empty between page render and submit — the client's
        // disabled checkbox is only a snapshot, so this is the authoritative
        // check against a false-positive "Added 0 questions" success.
        if (composed.length === 0) {
          const emptyPoolIds = resolvedSelections
            .filter((selection) => selection.questions.length === 0)
            .map((selection) => selection.poolId);
          const questionPoolService = await getQuestionPoolService(schoolId);
          const emptyPoolNames = await Promise.all(
            emptyPoolIds.map(async (poolId) => {
              const pool = await questionPoolService.getPool(poolId);
              return pool?.name ?? "A pool";
            }),
          );
          // The Available counts came from the pre-submit render — refresh
          // them so a retry doesn't repeat this refusal.
          revalidatePath(testPath);
          revalidatePath(fromBankPath);
          return {
            success: false,
            message: formatEmptyPoolsMessage(emptyPoolNames),
          };
        }

        revalidatePath(testPath);
        revalidatePath(fromBankPath);
        return {
          success: true,
          message: `Added ${composed.length} question${composed.length !== 1 ? "s" : ""} from the question bank.`,
        };
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to compose from pools";
    return { success: false, message };
  }
}
