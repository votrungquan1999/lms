import type { Student } from "./student-service";

/**
 * The typed name a teacher sees muted beside a student's nickname, or null
 * when the line must not show.
 * @param student - The student as read for the teacher's school.
 * @param schoolId - The school the teacher is looking at.
 */
export function setByYouName(
  student: Pick<
    Student,
    "createdBy" | "displayName" | "storedName" | "schoolIds"
  >,
  schoolId: string,
): string | null {
  // Only the school whose teacher typed the name may call it theirs
  if (student.createdBy !== "admin" || student.schoolIds[0] !== schoolId) {
    return null;
  }
  const nickname = student.displayName?.trim();
  if (!nickname || nickname === student.storedName.trim()) return null;
  return student.storedName.trim();
}
