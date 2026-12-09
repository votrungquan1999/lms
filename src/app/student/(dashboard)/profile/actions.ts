"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getAuthService } from "src/lib/auth-singleton";
import { getStudentService } from "src/lib/services-singleton";
import type { StudentSession } from "src/lib/session";
import { signedOutReply } from "src/lib/signed-out";
import { displayNameSchema } from "./profile.schema";

export interface SaveDisplayNameResult {
  success: boolean;
  message: string;
  /** True when the login ended. */
  signedOut?: boolean;
  /** The name as stored (whitespace collapsed), present on success. */
  savedName?: string;
}

/**
 * Saves the signed-in student's own display name. The student comes from the
 * session only; a student id carried by the form is never read.
 * @param _previous - The last result, unused (form-state signature).
 * @param formData - Carries the `displayName` field.
 */
export async function saveDisplayNameAction(
  _previous: SaveDisplayNameResult | null,
  formData: FormData,
): Promise<SaveDisplayNameResult> {
  const authService = await getAuthService();
  let session: StudentSession;
  try {
    session = await authService.requireStudentSession(await headers());
  } catch (error) {
    const signedOut = signedOutReply(error, "save your name");
    if (signedOut) return signedOut;
    throw error;
  }

  const parsed = displayNameSchema.safeParse(formData.get("displayName") ?? "");
  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0].message };
  }

  const studentService = await getStudentService(session.schoolId);
  await studentService.setDisplayName(
    session.studentId,
    parsed.data,
    session.userId,
  );
  // The top bar in the layout shows the saved name.
  revalidatePath("/student", "layout");
  return { success: true, message: "Saved", savedName: parsed.data };
}
