import { TooltipProvider } from "src/components/ui/tooltip";
import {
  getPageGuard,
  getSchoolDirectory,
  getSchoolService,
} from "src/lib/services-singleton";
import { StudentTopBar } from "./student-top-bar";

/** Shell for all student dashboard pages: the pinned top bar over the page. */
export default async function StudentDashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const guard = await getPageGuard();
  const session = await guard.requireStudentLogin();

  // The student's own schools feed the name menu.
  const schoolDirectory = await getSchoolDirectory();
  const student = await schoolDirectory.findByAuthUserId(session.userId);
  const schoolService = await getSchoolService();
  const schools = await schoolService.listSchoolsForStudent(
    student?.schoolIds ?? [],
  );
  const school = schools.find((s) => s.id === session.schoolId) ?? null;

  return (
    <TooltipProvider>
      <StudentTopBar
        name={student?.displayName ?? student?.name ?? session.username}
        username={session.username}
        school={school}
        schools={schools}
      />
      {children}
    </TooltipProvider>
  );
}
