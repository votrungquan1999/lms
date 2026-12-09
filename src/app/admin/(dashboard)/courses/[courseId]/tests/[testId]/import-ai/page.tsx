import { notFound } from "next/navigation";
import {
  getAnswerService,
  getPageGuard,
  getQuestionService,
  getTestService,
} from "src/lib/services-singleton";
import { ImportAiProvider } from "./import-ai-form.state";
import { ImportAiFilePicker, QuestionPreviewList } from "./question-preview.ui";

export const metadata = {
  title: "Import Questions with AI — STEM Venture",
  description: "Upload a document and let AI draft questions for review",
};

export default async function ImportAiPage({
  params,
}: {
  params: Promise<{ courseId: string; testId: string }>;
}) {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();
  const { courseId, testId } = await params;

  const testService = await getTestService(session.school.id);
  const test = await testService.getTest(testId);
  if (!test || test.courseId !== courseId) {
    notFound();
  }

  // What REPLACE would remove and its worst-case blast radius — the same
  // shared batch call the test page uses for its edit modal.
  const questionService = await getQuestionService(session.school.id);
  const existingQuestions = await questionService.listQuestions(testId);
  const answerService = await getAnswerService(session.school.id);
  const answeredCounts = await answerService.countAnsweredStudentsByQuestionIds(
    existingQuestions.map((q) => q.id),
  );
  // A true lower bound on distinct students affected, not a fabricated
  // exact total: the per-question counts can't be summed without risking
  // double-counting a student who answered more than one question.
  const answeredStudentCount = Math.max(0, ...answeredCounts.values());

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">
          Import questions with AI
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload a .docx or .pdf of the test&apos;s questions. AI drafts each
          question here for you to check. Nothing is added to {test.title} until
          you press Import.
        </p>
      </header>

      <ImportAiProvider>
        <section className="w-full max-w-5xl space-y-6">
          <ImportAiFilePicker />
          <QuestionPreviewList
            testId={testId}
            courseId={courseId}
            existingQuestionCount={existingQuestions.length}
            answeredStudentCount={answeredStudentCount}
            highestExistingQuestionNumber={Math.max(
              0,
              ...existingQuestions.map((q) => q.order),
            )}
          />
        </section>
      </ImportAiProvider>
    </div>
  );
}
