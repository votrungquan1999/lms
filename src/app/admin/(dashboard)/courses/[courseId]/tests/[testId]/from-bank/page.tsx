import {
  getPoolQuestionService,
  getQuestionPoolService,
  getQuestionService,
} from "src/lib/services-singleton";
import { ComposeFromPoolsForm } from "../compose-from-pools-form";
import { loadOwnedTestPage } from "../owned-test-page";

export const metadata = {
  title: "Add from question bank — STEM Venture",
  description: "Draw questions from your pools into a test",
};

export default async function FromBankPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const { courseId, testId } = await params;
  const { session, test } = await loadOwnedTestPage(params);

  // New questions are numbered after the highest live number, not the count
  const questionService = await getQuestionService(session.school.id);
  const existingQuestions = await questionService.listQuestions(testId);

  // Pools (with their current sizes) available to draw from.
  const poolService = await getQuestionPoolService(session.school.id);
  const poolQuestionService = await getPoolQuestionService(session.school.id);
  const composablePools = await Promise.all(
    (await poolService.listPools()).map(async (pool) => ({
      id: pool.id,
      name: pool.name,
      description: pool.description,
      questionCount: (await poolQuestionService.listPoolQuestions(pool.id))
        .length,
    })),
  );

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          Add from question bank
        </h1>
      </header>

      <ComposeFromPoolsForm
        testId={testId}
        courseId={courseId}
        pools={composablePools}
        testTitle={test.title}
        highestExistingQuestionNumber={Math.max(
          0,
          ...existingQuestions.map((q) => q.order),
        )}
      />
    </div>
  );
}
