import { Users } from "lucide-react";
import { matchesSearch } from "src/lib/search-text";
import {
  getCourseService,
  getEnrollmentService,
  getPageGuard,
  getStudentService,
} from "src/lib/services-singleton";
import { setByYouName } from "src/lib/set-by-you";
import { AddExistingStudentDialog } from "./add-existing-student-dialog";
import { BulkImportDialog } from "./bulk-import-dialog";
import { CreateStudentDialog } from "./create-student-dialog";
import { StudentsAddWays } from "./students-add-ways.ui";
import { StudentsPager } from "./students-pager.ui";
import { StudentsSearch } from "./students-search.ui";
import { StudentsTable } from "./students-table.ui";

const PAGE_SIZE = 50;

// Vietnamese alphabet order: Đ sorts as its own letter after D.
const nameCollator = new Intl.Collator("vi");

/** The page the URL asks for: its leading digits, or page 1 when missing, unparsable or below 1. */
function resolvePage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = value ? Number.parseInt(value, 10) : 1;
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return parsed;
}

export const metadata = {
  title: "Students — STEM Venture",
  description: "Manage student accounts",
};

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = await getPageGuard();
  const session = await guard.requireSchoolAdmin();
  const studentService = await getStudentService(session.school.id);
  const enrollmentService = await getEnrollmentService(session.school.id);
  const courseService = await getCourseService(session.school.id);

  const students = await studentService.listStudents();
  const courses = await courseService.listCourses();
  const courseOptions = courses.map((course) => ({
    id: course.id,
    title: course.title,
  }));

  const params = await searchParams;
  const rawQ = Array.isArray(params.q) ? params.q[0] : params.q;
  const q = rawQ?.trim() ?? "";

  const matching = students
    // The raw query is tried against "@username" too, so a typed "@" narrows to usernames.
    .filter(
      (student) =>
        matchesSearch(student.name, q) ||
        matchesSearch(student.storedName, q) ||
        matchesSearch(`@${student.username}`, q),
    )
    .sort(
      (a, b) =>
        nameCollator.compare(a.name, b.name) || a.id.localeCompare(b.id),
    );
  // The requested page is clamped to the last page of the matches.
  const totalPages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(resolvePage(params.page), totalPages);
  const shown = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const counts = await enrollmentService.countEnrollmentsByStudents(
    shown.map((student) => student.id),
  );
  const rows = shown.map((student) => ({
    id: student.id,
    name: student.name,
    username: student.username,
    setByYou: setByYouName(student, session.school.id),
    courseCount: counts.get(student.id) ?? 0,
  }));

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Students</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {students.length} student{students.length !== 1 ? "s" : ""}{" "}
            registered in {session.school.name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <BulkImportDialog
            courses={courseOptions}
            schoolId={session.school.id}
          />
          <AddExistingStudentDialog schoolId={session.school.id} />
          <CreateStudentDialog schoolId={session.school.id} />
        </div>
      </header>

      <StudentsAddWays />

      <StudentsSearch q={q} />

      {rows.length > 0 ? (
        <>
          <StudentsTable
            title={`All students (${matching.length})`}
            rows={rows}
          />
          <StudentsPager
            q={q}
            page={page}
            pageSize={PAGE_SIZE}
            total={matching.length}
          />
          <p className="text-[13px] text-muted-foreground">
            Each student's name is the one they set under 'Your name', or the
            one you typed if they haven't set one. Where they differ, the name
            you typed shows as 'Set by you'. Students sign in with their
            @username or Google.
          </p>
        </>
      ) : students.length > 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No students match
        </p>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-12 text-center">
          <Users className="size-10 text-muted-foreground" />
          <div>
            <p className="font-medium">No students yet</p>
            <p className="text-sm text-muted-foreground">
              Create your first student account to get started.
            </p>
          </div>
          <CreateStudentDialog schoolId={session.school.id} />
        </div>
      )}
    </div>
  );
}
