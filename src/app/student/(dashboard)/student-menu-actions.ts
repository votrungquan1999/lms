"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { authClient } from "src/lib/auth-client";
import { switchSchoolAction } from "./switch-school-actions";

export const MY_COURSES_HREF = "/student/dashboard";
export const YOUR_NAME_HREF = "/student/profile";

/** The pages where "My courses" is the current place: home, All results and one course page (not its tests). */
export function isMyCoursesCurrent(pathname: string): boolean {
  return (
    pathname === MY_COURSES_HREF ||
    pathname === "/student/results" ||
    /^\/student\/courses\/[^/]+$/.test(pathname)
  );
}

/** The account actions behind the name menu, shared by the desktop menu and the phone sheet. */
export function useStudentMenuActions(activeSchoolId: string | undefined) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  // Built here, not in a <form>: the menu unmounts on select, which would detach a form mid-submit.
  function switchSchool(schoolId: string) {
    if (schoolId === activeSchoolId) return;
    const formData = new FormData();
    formData.set("schoolId", schoolId);
    startTransition(() => switchSchoolAction(formData));
  }

  async function signOut() {
    await authClient.signOut();
    router.push("/student/login");
    router.refresh();
  }

  return { switchSchool, signOut };
}
