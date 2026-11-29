/** The student home, listed as "My courses" in the menus. */
export function studentDashboardHref(): string {
  return "/student/dashboard";
}

/** The All results page. */
export function studentResultsHref(): string {
  return "/student/results";
}

/** The "Your name" page. */
export function studentProfileHref(): string {
  return "/student/profile";
}

/** A course's page. */
export function studentCourseHref(courseId: string): string {
  return `/student/courses/${courseId}`;
}

/** A test's page inside its course. */
export function studentTestHref(courseId: string, testId: string): string {
  return `${studentCourseHref(courseId)}/tests/${testId}`;
}
