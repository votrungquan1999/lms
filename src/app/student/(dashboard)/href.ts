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

/** The pages a student opens a test from; a test link carries one as `?from=`. */
export enum StudentOrigin {
  Home = "home",
  Results = "results",
}

/**
 * Reads the `from` query value. Anything but one known origin is no origin.
 * @param value - The raw query value.
 * @returns The origin, or undefined.
 */
export function parseStudentOrigin(
  value: string | string[] | undefined,
): StudentOrigin | undefined {
  return Object.values(StudentOrigin).find((origin) => origin === value);
}

/** A test's page inside its course, remembering the page it was opened from. */
export function studentTestHref(
  courseId: string,
  testId: string,
  from?: StudentOrigin,
): string {
  const href = `${studentCourseHref(courseId)}/tests/${testId}`;
  return from ? `${href}?from=${from}` : href;
}

/**
 * Where a test page's back link goes: the page the student came from, else the course.
 * @param courseId - The test's course.
 * @param from - The origin the test was opened from, if any.
 * @returns The link's address and its name.
 */
export function studentBackLink(
  courseId: string,
  from?: StudentOrigin,
): { href: string; label: string } {
  if (from === StudentOrigin.Home) {
    return { href: studentDashboardHref(), label: "Back to My courses" };
  }
  if (from === StudentOrigin.Results) {
    return { href: studentResultsHref(), label: "Back to All results" };
  }
  return { href: studentCourseHref(courseId), label: "Back to course" };
}
