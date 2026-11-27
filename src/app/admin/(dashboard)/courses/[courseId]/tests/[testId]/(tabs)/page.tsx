import Link from "next/link";
import type { StudentCardQuestion } from "src/components/student-question-card.ui";
import { Button } from "src/components/ui/button";
import { Separator } from "src/components/ui/separator";
import { resolveQuestionLinks } from "src/lib/picture-links";
import { attachQuestionMediaUrls } from "src/lib/question-media-urls";
import { isMcQuestion, type Question } from "src/lib/question-service";
import {
  getAnswerService,
  getPoolQuestionService,
  getQuestionPoolService,
  getQuestionService,
} from "src/lib/services-singleton";
import { AddQuestionForm } from "../add-question-form";
import { ComposeFromPoolsForm } from "../compose-from-pools-form";
import { buildImportAiHref } from "../href";
import { ImportQuestionsForm } from "../import-questions-form";
import { loadOwnedTestPage } from "../owned-test-page";
import {
  needsAnswerKey,
  needsAnswerOptions,
  QuestionList,
} from "../question-list";
import { TestQuestionsView } from "../test-questions-view";

export const metadata = {
  title: "Test Questions — LMS Admin",
  description: "Manage test questions",
};

// Typed return so an extra field fails to compile instead of reaching the client.
function toStudentCard(question: Question): StudentCardQuestion {
  return {
    id: question.id,
    order: question.order,
    title: question.title,
    content: question.content,
    type: question.type,
    // Only id and text, so the key never reaches the client toggle.
    options: isMcQuestion(question)
      ? question.options.map((option) => ({
          id: option.id,
          text: option.text,
        }))
      : [],
    media: question.media,
  };
}

// Presigned media URLs are short-lived, so render dynamically to mint fresh
// ones on each request (mirrors the student test-taking page).
export const dynamic = "force-dynamic";

export default async function TestDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const { courseId, testId } = await params;
  const { session } = await loadOwnedTestPage(params);

  const questionService = await getQuestionService(session.school.id);
  const questions = await attachQuestionMediaUrls(
    await questionService.listQuestions(testId, { raw: true }),
  );
  // D44: no student-facing guard exists, so this count is the prominent
  // mitigation — the per-card badge alone is easy to miss on a long list.
  const needsAnswerKeyCount = questions.filter(needsAnswerKey).length;
  // D72: a distinct count for MC questions with fewer than 2 options — the
  // real defect a "needs an answer key" label can't name.
  const needsAnswerOptionsCount = questions.filter(needsAnswerOptions).length;

  // One batch call for the answered-student count of every question on the test.
  const answerService = await getAnswerService(session.school.id);
  const answeredCounts = await answerService.countAnsweredStudentsByQuestionIds(
    questions.map((q) => q.id),
  );

  // Pools (with their current sizes) available to compose questions from.
  const poolService = await getQuestionPoolService(session.school.id);
  const poolQuestionService = await getPoolQuestionService(session.school.id);
  const allPools = await poolService.listPools();
  const composablePools = await Promise.all(
    allPools.map(async (pool) => ({
      id: pool.id,
      name: pool.name,
      questionCount: (await poolQuestionService.listPoolQuestions(pool.id))
        .length,
    })),
  );

  const questionList = (
    <QuestionList
      questions={questions}
      courseId={courseId}
      answeredCounts={answeredCounts}
    />
  );

  return (
    <section className="w-full max-w-5xl space-y-6">
      {needsAnswerOptionsCount > 0 && (
        <p className="text-sm font-semibold text-destructive">
          {needsAnswerOptionsCount === 1
            ? "1 question needs answer options"
            : `${needsAnswerOptionsCount} questions need answer options`}
        </p>
      )}
      {needsAnswerKeyCount > 0 && (
        <p className="text-sm font-semibold text-destructive">
          {needsAnswerKeyCount === 1
            ? "1 question needs an answer key"
            : `${needsAnswerKeyCount} questions need an answer key`}
        </p>
      )}

      <AddQuestionForm testId={testId} courseId={courseId} />

      <ImportQuestionsForm testId={testId} courseId={courseId} />

      <div>
        <Button asChild variant="outline">
          <Link href={buildImportAiHref(courseId, testId)}>
            Import Questions with AI →
          </Link>
        </Button>
      </div>

      <ComposeFromPoolsForm
        testId={testId}
        courseId={courseId}
        pools={composablePools}
      />

      <Separator />

      {questions.length === 0 ? (
        questionList
      ) : (
        <TestQuestionsView
          teacherView={questionList}
          studentQuestions={questions.map((question) =>
            toStudentCard(resolveQuestionLinks(question)),
          )}
        />
      )}
    </section>
  );
}
