"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { catchFailedRequest } from "src/lib/failed-request";
import { signOutOrExplain } from "src/lib/sign-out";
import { studentDashboardHref, studentResultsHref } from "./href";
import { switchSchoolAction } from "./switch-school-actions";

const switchSchoolRequest = catchFailedRequest(
  switchSchoolAction,
  "The school may not have been switched.",
);

/** The pages where "My courses" is the current place: home, All results and one course page (not its tests). */
export function isMyCoursesCurrent(pathname: string): boolean {
  return (
    pathname === studentDashboardHref() ||
    pathname === studentResultsHref() ||
    /^\/student\/courses\/[^/]+$/.test(pathname)
  );
}

/** The account actions behind the name menu, shared by the desktop menu and the phone sheet. */
export function useStudentMenuActions(activeSchoolId: string | undefined) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [menuError, setMenuError] = useState<string | null>(null);

  // Built here, not in a <form>: the menu unmounts on select, which would detach a form mid-submit.
  function switchSchool(schoolId: string) {
    if (schoolId === activeSchoolId) return;
    const formData = new FormData();
    formData.set("schoolId", schoolId);
    setMenuError(null);
    startTransition(async () => {
      // Only a failed request answers; a switch that worked redirects.
      const failed = await switchSchoolRequest(formData);
      if (failed) setMenuError(failed.message);
    });
  }

  async function signOut() {
    setMenuError(null);
    const failed = await signOutOrExplain();
    if (failed) {
      setMenuError(failed);
      return;
    }
    router.push("/student/login");
    router.refresh();
  }

  return {
    switchSchool,
    signOut,
    menuError,
    dismissMenuError: () => setMenuError(null),
  };
}
