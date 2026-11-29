import { Initials } from "src/components/initials";
import { Card, CardHeader, CardTitle } from "src/components/ui/card";

export interface StudentRow {
  id: string;
  name: string;
  username: string;
  /** The name the teacher typed, when it differs from the nickname shown; else null. */
  setByYou: string | null;
  courseCount: number;
}

/**
 * The students as table-card rows: initials, name and @username, and how many
 * of this school's courses each is enrolled in.
 * @param title - The card title, naming how many students are listed.
 */
export function StudentsTable({
  title,
  rows,
}: {
  title: string;
  rows: StudentRow[];
}) {
  return (
    // overflow-clip, not overflow-hidden: hidden makes the card a scroll container and the header could never stick to the page
    <Card className="gap-0 overflow-clip py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <div className="hidden border-b bg-muted px-4 py-2 md:sticky md:top-0 md:z-10 text-xs font-medium text-muted-foreground md:grid md:grid-cols-[1fr_auto]">
        <span>Student</span>
        <span>Courses</span>
      </div>
      <ul>
        {rows.map((student) => (
          <li
            key={student.id}
            data-testid={`student-row-${student.id}`}
            className="flex min-h-14 items-center gap-3 border-b px-4 py-2 last:border-b-0"
          >
            <Initials name={student.name} />
            <div className="min-w-0 flex-1">
              <p
                data-testid="student-name"
                className="min-w-0 wrap-anywhere text-[15px] font-semibold"
              >
                {student.name}
              </p>
              <p className="min-w-0 wrap-anywhere text-[13px] text-muted-foreground">
                @{student.username}
                {student.setByYou !== null && (
                  <span className="text-muted-foreground/70">
                    {" · "}
                    <span data-testid="student-set-by">
                      Set by you: {student.setByYou}
                    </span>
                  </span>
                )}
              </p>
            </div>
            <p className="shrink-0 text-sm text-muted-foreground">
              {student.courseCount} course{student.courseCount === 1 ? "" : "s"}{" "}
              enrolled
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
