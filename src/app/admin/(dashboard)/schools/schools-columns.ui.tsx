import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "src/lib/utils";
import { CreateSchoolForm } from "./create-school-form";

interface ListedSchool {
  id: string;
  name: string;
  slug: string;
}

/**
 * The two-column Schools layout: Create school card and school list on the
 * left, whatever the page passes as `children` on the right. A page that
 * already has a school open leaves the Create school card out.
 */
export function SchoolsColumns({
  schools,
  currentSchoolId,
  showCreateSchool = true,
  children,
}: {
  schools: ListedSchool[];
  currentSchoolId?: string;
  showCreateSchool?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid flex-1 items-start gap-6 p-6 lg:grid-cols-[22rem_1fr]">
      <div className="flex flex-col gap-6">
        {showCreateSchool && <CreateSchoolForm />}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">
            All schools ({schools.length})
          </h2>
          {schools.length === 0 && (
            <p className="text-sm text-muted-foreground">No schools yet.</p>
          )}
          <nav aria-label="Schools" className="flex flex-col gap-2">
            {schools.map((school) => (
              <Link
                key={school.id}
                href={`/admin/schools/${school.id}`}
                aria-current={
                  school.id === currentSchoolId ? "page" : undefined
                }
                data-testid={`school-row-${school.id}`}
                className={cn(
                  "rounded-lg border px-4 py-3 hover:bg-muted",
                  school.id === currentSchoolId && "border-primary bg-muted",
                )}
              >
                <div className="font-medium">{school.name}</div>
                <div className="text-sm text-muted-foreground">
                  {school.slug}
                </div>
              </Link>
            ))}
          </nav>
        </section>
      </div>
      <div>{children}</div>
    </div>
  );
}

/**
 * Page title row shown above the Schools columns, across their full width.
 */
export function SchoolsHeader({ children }: { children: ReactNode }) {
  return <header className="px-6 pt-6">{children}</header>;
}
