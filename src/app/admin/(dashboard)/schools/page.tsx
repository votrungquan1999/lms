import { getPageGuard, getSchoolService } from "src/lib/services-singleton";
import { SchoolsColumns, SchoolsHeader } from "./schools-columns.ui";

export const metadata = {
  title: "Schools — STEM Venture",
  description: "Create schools and see every school on the platform",
};

/**
 * Schools console — the platform owner's view of every school on the
 * platform, plus the form to create a new one. Gated by its own Tier-2
 * guard, not just the layout's Tier-1 admin guard.
 */
export default async function SchoolsPage() {
  const guard = await getPageGuard();
  await guard.requireRoleManagerLogin();

  const schoolService = await getSchoolService();
  const schools = await schoolService.listSchools();

  return (
    <>
      <SchoolsHeader>
        <h1 className="text-3xl font-bold tracking-tight">Schools</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every school on the platform.
        </p>
      </SchoolsHeader>
      <SchoolsColumns schools={schools}>
        <p className="text-sm text-muted-foreground">
          Pick a school to see its admins
        </p>
      </SchoolsColumns>
    </>
  );
}
