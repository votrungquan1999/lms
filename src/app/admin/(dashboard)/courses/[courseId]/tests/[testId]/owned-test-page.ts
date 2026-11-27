import { notFound } from "next/navigation";
import { getPageGuard, getTestService } from "src/lib/services-singleton";
import type { SchoolAdminSession } from "src/lib/session";
import type { Test } from "src/lib/test-service";

/**
 * What every page under a test starts with: the school admin guard, then the
 * test through the school-bound service, which must sit under the course in
 * the URL. A layout's `notFound` does not stop its pages, so each page runs this.
 * @param params - The route params of the page.
 * @returns The admin's session and the test.
 * @throws `notFound()` when the test is missing, another school's, or under another course.
 */
export async function loadOwnedTestPage(
  params: Promise<{ courseId: string; testId: string }>,
): Promise<{ session: SchoolAdminSession; test: Test }> {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();
  const { courseId, testId } = await params;

  const testService = await getTestService(session.school.id);
  const test = await testService.getTest(testId);
  if (!test || test.courseId !== courseId) {
    notFound();
  }
  return { session, test };
}
