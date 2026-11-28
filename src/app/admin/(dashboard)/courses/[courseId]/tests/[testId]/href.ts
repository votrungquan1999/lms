/**
 * Builds the test's Questions tab path, where the test page opens.
 * @param courseId - The course the test belongs to.
 * @param testId - The test to open.
 */
export function buildTestQuestionsHref(
  courseId: string,
  testId: string,
): string {
  return `/admin/courses/${courseId}/tests/${testId}`;
}

/**
 * Builds the test's Submissions tab path.
 * @param courseId - The course the test belongs to.
 * @param testId - The test whose hand-ins to list.
 */
export function buildTestSubmissionsHref(
  courseId: string,
  testId: string,
): string {
  return `${buildTestQuestionsHref(courseId, testId)}/submissions`;
}

/**
 * Builds the test's Settings tab path.
 * @param courseId - The course the test belongs to.
 * @param testId - The test whose settings to open.
 */
export function buildTestSettingsHref(
  courseId: string,
  testId: string,
): string {
  return `${buildTestQuestionsHref(courseId, testId)}/settings`;
}

/**
 * Builds the grading screen path of a test.
 * @param courseId - The course the test belongs to.
 * @param testId - The test to grade.
 */
export function buildTestGradingHref(courseId: string, testId: string): string {
  return `${buildTestQuestionsHref(courseId, testId)}/grading`;
}

/**
 * Builds the grading page path that opens one student's hand-in.
 * @param courseId - The course the test belongs to.
 * @param testId - The test being graded.
 * @param studentId - The student to open.
 */
export function buildStudentGradingHref(
  courseId: string,
  testId: string,
  studentId: string,
): string {
  return `${buildTestGradingHref(courseId, testId)}?studentId=${studentId}`;
}

/**
 * Builds the path of the Import with AI page of a test.
 * @param courseId - The course the test belongs to.
 * @param testId - The test to import questions into.
 */
export function buildImportAiHref(courseId: string, testId: string): string {
  return `${buildTestQuestionsHref(courseId, testId)}/import-ai`;
}

/**
 * Builds the path of the From question bank page of a test.
 * @param courseId - The course the test belongs to.
 * @param testId - The test to add questions to.
 */
export function buildFromBankHref(courseId: string, testId: string): string {
  return `${buildTestQuestionsHref(courseId, testId)}/from-bank`;
}
