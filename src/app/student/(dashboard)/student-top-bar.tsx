"use client";

import { usePathname } from "next/navigation";
import type { UserSchool } from "src/lib/school-service";
import {
  isMyCoursesCurrent,
  useStudentMenuActions,
} from "./student-menu-actions";
import { StudentTopBarUi } from "./student-top-bar.ui";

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
  const { switchSchool, signOut } = useStudentMenuActions(school?.id);

  return (
    <StudentTopBarUi
      name={name}
      username={username}
      school={school}
      schools={schools}
      myCoursesCurrent={isMyCoursesCurrent(pathname)}
      onSwitchSchool={switchSchool}
      onSignOut={signOut}
    />
  );
}
