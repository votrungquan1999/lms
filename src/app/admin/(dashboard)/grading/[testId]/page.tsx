import { notFound } from "next/navigation";
import { GradingRouteKind } from "src/app/admin/(dashboard)/grading/page-body/grading-page-body.type";
import { GradingPageShell } from "src/app/admin/(dashboard)/grading/page-body/grading-page-shell";
import { GradingMode } from "src/lib/grading-mode";
import { getPageGuard, getTestService } from "src/lib/services-singleton";

export const metadata = {
  title: "Grade Test — STEM Venture",
  description: "Grade student submissions",
};

// Forced dynamic so each render mints fresh presigned media URLs.
export const dynamic = "force-dynamic";

/**
 * Grading page reachable from the grading hub. Renders the grading shell:
 * a top bar over the focused student's or question's pane. Forwards selection
 * state (`studentId`, etc.) from the URL into the shell.
 */
export default async function GradingVariantPage({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();
  const { testId } = await params;
  const sp = (await searchParams) ?? {};
  const rawStudentId = sp.studentId;
  const studentId = typeof rawStudentId === "string" ? rawStudentId : undefined;
  const rawQuestionId = sp.questionId;
  const questionId =
    typeof rawQuestionId === "string" ? rawQuestionId : undefined;
  const mode =
    sp.mode === GradingMode.Question
      ? GradingMode.Question
      : GradingMode.Student;
  const needsOnly = sp.needsOnly === "1";
  const done = sp.done === "1";

  const testService = await getTestService(session.school.id);
  const test = await testService.getTest(testId);
  if (!test) {
    notFound();
  }

  const courseId = test.courseId;

  return (
    // Fills the screen below the phone menu bar so only the panes inside scroll.
    <div className="flex h-[calc(100svh-3.5rem)] min-h-0 flex-col gap-4 p-6 md:h-svh">
      <h1 className="sr-only">Grade: {test.title}</h1>
      {
        await GradingPageShell({
          test,
          courseId,
          schoolId: session.school.id,
          routeKind: GradingRouteKind.Hub,
          selection: { mode, studentId, questionId, needsOnly, done },
        })
      }
    </div>
  );
}
