import Link from "next/link";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "src/components/ui/breadcrumb";
import { getPageGuard } from "src/lib/services-singleton";
import {
  getStudentTestOverview,
  resultsList,
} from "src/lib/student-test-overview";
import { PageHeader } from "../_ui/page-header.ui";
import { studentDashboardHref } from "../href";
import { PhoneBackLink, ResultList, ResultRow } from "./result-row.ui";

export const metadata = {
  title: "All results — STEM Venture",
  description: "Every released result",
};

/**
 * All results: every released result the student has, newest release first,
 * from the same read and the same list the home's Recent results uses.
 */
export default async function StudentResultsPage() {
  const guard = await getPageGuard();
  const session = await guard.requireStudentLogin();

  const overview = await getStudentTestOverview(
    session.schoolId,
    session.studentId,
  );
  const results = resultsList(overview);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={
          <>
            <PhoneBackLink />
            <Breadcrumb className="hidden md:block">
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link href={studentDashboardHref()}>My courses</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>All results</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </>
        }
        title="All results"
      />

      {results.length > 0 ? (
        <ResultList>
          {results.map(({ entry, score, redoOpen }) => (
            <ResultRow
              key={entry.test.testId}
              row={{
                testId: entry.test.testId,
                courseId: entry.test.courseId,
                title: entry.test.title,
                courseTitle: entry.courseTitle,
                score,
                redoOpen,
              }}
            />
          ))}
        </ResultList>
      ) : (
        <p className="text-sm text-muted-foreground">No results yet</p>
      )}
    </div>
  );
}
