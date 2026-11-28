import { Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { StudentQuestionCard } from "src/components/student-question-card.ui";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { resolveQuestionLinks } from "src/lib/picture-links";
import { pluralize } from "src/lib/pluralize";
import { questionAnchorId } from "src/lib/question-anchor";
import { QUESTION_TYPE_LABELS } from "src/lib/question-labels";
import { attachQuestionMediaUrls } from "src/lib/question-media-urls";
import {
  questionReadiness,
  summarizeReadiness,
} from "src/lib/question-readiness";
import { questionTypeWord } from "src/lib/question-type-words";
import {
  getPageGuard,
  getPoolQuestionService,
  getQuestionPoolService,
} from "src/lib/services-singleton";
import { QuestionReadinessStrip } from "../../courses/[courseId]/tests/[testId]/(tabs)/question-readiness-strip.state";
import { ReadOnlyOptions } from "../../courses/[courseId]/tests/[testId]/read-only-options.ui";
import { AddPoolQuestionForm } from "./add-pool-question-form";
import {
  DeletePoolQuestionButton,
  PoolQuestionEditButton,
} from "./pool-question-edit.state";
import { PoolTeacherStrip } from "./pool-teacher-strip.ui";

// Presigned media URLs are short-lived, so render dynamically to mint fresh ones.
export const dynamic = "force-dynamic";

export default async function PoolDetailPage({
  params,
}: {
  params: Promise<{ poolId: string }>;
}) {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();
  const { poolId } = await params;
  const poolService = await getQuestionPoolService(session.school.id);
  const pool = await poolService.getPool(poolId);

  if (!pool) {
    notFound();
  }

  const poolQuestionService = await getPoolQuestionService(session.school.id);
  const questions = await attachQuestionMediaUrls(
    await poolQuestionService.listPoolQuestions(poolId, { raw: true }),
  );

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <header
        id="top"
        className="flex flex-wrap items-start justify-between gap-3"
      >
        <div className="min-w-0">
          <h1 className="wrap-anywhere text-3xl font-bold tracking-tight">
            {pool.name}
          </h1>
          <p className="wrap-anywhere mt-1 text-sm text-muted-foreground">
            {pool.description && `${pool.description} · `}
            {questions.length} {pluralize(questions.length, "question")}
          </p>
        </div>
        <Button asChild>
          <a href="#add-q">
            <Plus />
            Add question
          </a>
        </Button>
      </header>

      {questions.length > 0 && (
        <QuestionReadinessStrip
          testTitle={pool.name}
          questions={questions.map((question) => ({
            order: question.order,
            typeWord: questionTypeWord(question.type),
            readiness: questionReadiness(question),
          }))}
          summary={summarizeReadiness(questions)}
        />
      )}

      {questions.length > 0 && (
        <div className="space-y-3">
          {questions.map((storedQuestion) => {
            // The preview shows resolved picture names; the Edit modal gets the stored text.
            const question = resolveQuestionLinks(storedQuestion);
            return (
              <StudentQuestionCard
                key={question.id}
                question={question}
                anchorId={questionAnchorId(question.order)}
                headerActions={
                  <>
                    <Badge variant="secondary">
                      {QUESTION_TYPE_LABELS[question.type]}
                    </Badge>
                    <PoolQuestionEditButton
                      question={storedQuestion}
                      poolId={poolId}
                    />
                    <DeletePoolQuestionButton
                      poolQuestionId={question.id}
                      poolId={poolId}
                    />
                  </>
                }
              >
                {question.type !== "free_text" && (
                  <ReadOnlyOptions
                    options={question.options}
                    multiple={question.type === "multi_select"}
                    markCorrect
                  />
                )}
                <PoolTeacherStrip question={question} />
              </StudentQuestionCard>
            );
          })}
        </div>
      )}

      {questions.length === 0 && (
        <p className="text-center text-muted-foreground">No questions yet</p>
      )}

      <AddPoolQuestionForm
        poolId={poolId}
        poolName={pool.name}
        nextNumber={Math.max(0, ...questions.map((q) => q.order)) + 1}
      />
    </div>
  );
}
