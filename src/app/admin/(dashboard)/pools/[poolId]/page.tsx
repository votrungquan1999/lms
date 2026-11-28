import { notFound } from "next/navigation";
import { StudentQuestionCard } from "src/components/student-question-card.ui";
import { Badge } from "src/components/ui/badge";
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
import { AddPoolQuestionForm } from "./add-pool-question-form";
import {
  DeletePoolQuestionButton,
  PoolQuestionEditButton,
} from "./pool-question-edit.state";
import { PoolQuestionKey } from "./pool-question-key.ui";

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
      <header id="top">
        <h1 className="wrap-anywhere text-3xl font-bold tracking-tight">
          {pool.name}
        </h1>
        <p className="wrap-anywhere mt-1 text-sm text-muted-foreground">
          {pool.description && `${pool.description} · `}
          {questions.length} {pluralize(questions.length, "question")}
        </p>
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
                <PoolQuestionKey question={question} />
              </StudentQuestionCard>
            );
          })}
        </div>
      )}

      <AddPoolQuestionForm poolId={poolId} />
    </div>
  );
}
