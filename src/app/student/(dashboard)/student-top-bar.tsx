"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { PinnedError } from "src/components/pinned-error";
import { ScreenSize, useScreenSize } from "src/hooks/use-screen-size";
import type { UserSchool } from "src/lib/school-service";
import {
  isMyCoursesCurrent,
  useStudentMenuActions,
} from "./student-menu-actions";
import { StudentTopBarUi } from "./student-top-bar.ui";
import { useUnsavedAnswersGuard } from "./unsaved-answers-guard.state";

/** The pinned top bar of every student page: logo, My courses and the name menu. */
export function StudentTopBar({
  name,
  username,
  school,
  schools,
}: {
  name: string;
  username: string;
  school: UserSchool | null;
  schools: UserSchool[];
}) {
  const pathname = usePathname();
  const { switchSchool, signOut, menuError, dismissMenuError } =
    useStudentMenuActions(school?.id);
  const { requestSignOut } = useUnsavedAnswersGuard();
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const isPhone = useScreenSize() === ScreenSize.Phone;

  // The sheet belongs to the phone layout, so widening past it closes it.
  if (phoneMenuOpen && !isPhone) setPhoneMenuOpen(false);

  return (
    <>
      <StudentTopBarUi
        name={name}
        username={username}
        school={school}
        schools={schools}
        myCoursesCurrent={isMyCoursesCurrent(pathname)}
        phoneMenuOpen={phoneMenuOpen}
        onPhoneMenuOpenChange={setPhoneMenuOpen}
        // The switch and the sign-out redirect inside this same layout, so the sheet closes itself first
        onSwitchSchool={(schoolId) => {
          setPhoneMenuOpen(false);
          switchSchool(schoolId);
        }}
        onSignOut={() => {
          setPhoneMenuOpen(false);
          // The menu does not wait for sign-out to finish, so the dialog (or the sign-out) runs on its own.
          requestSignOut(() => void signOut());
        }}
      />
      <PinnedError message={menuError} onDismiss={dismissMenuError} />
    </>
  );
}
