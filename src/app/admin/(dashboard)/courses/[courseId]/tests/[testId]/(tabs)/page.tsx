import type { StudentCardQuestion } from "src/components/student-question-card.ui";
import { resolveQuestionLinks } from "src/lib/picture-links";
import { attachQuestionMediaUrls } from "src/lib/question-media-urls";
import {
  questionReadiness,
  summarizeReadiness,
} from "src/lib/question-readiness";
import { isMcQuestion, type Question } from "src/lib/question-service";
import { questionTypeWord } from "src/lib/question-type-words";
import {
  getAnswerService,
  getQuestionService,
} from "src/lib/services-singleton";
import { loadOwnedTestPage } from "../owned-test-page";
import { QuestionList } from "../question-list";
import { TestQuestionsView } from "../test-questions-view";
import { EmptyTest } from "./empty-test.ui";
import { QuestionReadinessStrip } from "./question-readiness-strip.state";
import { QuestionsPageProvider } from "./questions-page.state";
import { QuestionsToolbar } from "./questions-toolbar";

export const metadata = {
  title: "Test Questions — STEM Venture",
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
  const { session, test } = await loadOwnedTestPage(params);

  const questionService = await getQuestionService(session.school.id);
  const questions = await attachQuestionMediaUrls(
    await questionService.listQuestions(testId, { raw: true }),
  );
  // Batch calls for the answered-student count of every question on the test: all students for the edit warnings, handed-in ones for the strip label.
  const answerService = await getAnswerService(session.school.id);
  const questionIds = questions.map((q) => q.id);
  const answeredCounts =
    await answerService.countAnsweredStudentsByQuestionIds(questionIds);
  const handedInCounts = await answerService.countAnsweredStudentsByQuestionIds(
    questionIds,
    { handedInOnly: true },
  );

  const questionList = (
    <QuestionList
      questions={questions}
      courseId={courseId}
      answeredCounts={answeredCounts}
      handedInCounts={handedInCounts}
      isPractice={test.isPractice}
    />
  );

  return (
    <QuestionsPageProvider>
      <section className="w-full max-w-5xl space-y-6">
        <QuestionsToolbar
          testId={testId}
          courseId={courseId}
          questionCount={questions.length}
        />

        {questions.length === 0 ? (
          <EmptyTest testId={testId} courseId={courseId} />
        ) : (
          <TestQuestionsView
            teacherView={
              <>
                <QuestionReadinessStrip
                  testTitle={test.title}
                  questions={questions.map((question) => ({
                    order: question.order,
                    typeWord: questionTypeWord(question.type),
                    readiness: questionReadiness(question),
                  }))}
                  summary={summarizeReadiness(questions)}
                />
                {questionList}
              </>
            }
            studentQuestions={questions.map((question) =>
              toStudentCard(resolveQuestionLinks(question)),
            )}
          />
        )}
      </section>
    </QuestionsPageProvider>
  );
}
