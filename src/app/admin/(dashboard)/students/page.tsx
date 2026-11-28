import { Users } from "lucide-react";
import {
  getCourseService,
  getEnrollmentService,
  getPageGuard,
  getStudentService,
} from "src/lib/services-singleton";
import { AddExistingStudentDialog } from "./add-existing-student-dialog";
import { BulkImportDialog } from "./bulk-import-dialog";
import { CreateStudentDialog } from "./create-student-dialog";
import { StudentsAddWays } from "./students-add-ways.ui";
import { StudentsTable } from "./students-table.ui";

export const metadata = {
  title: "Students — LMS Admin",
  description: "Manage student accounts",
};

export default async function StudentsPage() {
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

  const sorted = [...students].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  const counts = await enrollmentService.countEnrollmentsByStudents(
    sorted.map((student) => student.id),
  );
  const rows = sorted.map((student) => ({
    id: student.id,
    name: student.name,
    username: student.username,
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

      {rows.length > 0 ? (
        <StudentsTable title={`All students (${rows.length})`} rows={rows} />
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
