import { notFound } from "next/navigation";
import { Initials } from "src/components/initials";
import { Card, CardDescription, CardTitle } from "src/components/ui/card";
import {
  getPageGuard,
  getSchoolDirectory,
  getSchoolService,
  getUserRoleService,
} from "src/lib/services-singleton";
import { SchoolsColumns } from "../schools-columns.ui";
import { AddSchoolAdminForm } from "./add-school-admin-form";
import { SchoolAdminRow } from "./school-admin-row";

/**
 * School detail — the owner's view of one school's admins, plus the form
 * to add another. Gated by the same Tier-2 guard as the console.
 */
export default async function SchoolDetailPage({
  params,
}: {
  params: Promise<{ schoolId: string }>;
}) {
  const { schoolId } = await params;
  const guard = await getPageGuard();
  await guard.requireRoleManagerLogin();

  const schoolService = await getSchoolService();
  const school = await schoolService.getSchool(schoolId);
  if (!school) {
    notFound();
  }

  const userRoleService = await getUserRoleService();
  const memberIds = await schoolService.listMembershipsForSchool(schoolId);
  const memberIdSet = new Set(memberIds);
  // Roster comes from the memberships themselves, not the capped picker
  // list below — an admin outside the first 100 accounts must still show.
  const [schools, admins, { users, totalCount, limit }] = await Promise.all([
    schoolService.listSchools(),
    userRoleService.findUsersByIds(memberIds),
    userRoleService.listUsers(),
  ]);
  // A student's account can't be an admin, so it is never offered.
  const studentAccountIds = new Set(
    await (await getSchoolDirectory()).findAuthUserIdsWithStudentProfile(
      users.map((user) => user.id),
    ),
  );
  const candidates = users.filter(
    (user) => !memberIdSet.has(user.id) && !studentAccountIds.has(user.id),
  );

  return (
    <SchoolsColumns
      schools={schools}
      currentSchoolId={school.id}
      showCreateSchool={false}
    >
      <header>
        <h1 className="text-3xl font-bold tracking-tight">{school.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{school.slug}</p>
        {totalCount > limit && (
          <p className="mt-1 text-sm text-muted-foreground">
            Showing first {limit} of {totalCount} accounts.
          </p>
        )}
      </header>

      <div className="mt-6">
        <AddSchoolAdminForm schoolId={school.id} candidates={candidates} />
      </div>

      <section className="mt-6 flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Admins ({admins.length})</h2>
        {admins.length === 0 && (
          <p className="text-sm text-muted-foreground">No admins yet.</p>
        )}
        {admins.map((admin) => (
          <Card key={admin.id} data-testid={`school-admin-row-${admin.id}`}>
            <SchoolAdminRow
              schoolId={school.id}
              schoolName={school.name}
              userId={admin.id}
              email={admin.email}
            >
              <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                <Initials name={admin.name} />
                <div className="min-w-0 wrap-anywhere">
                  <CardTitle className="text-base">{admin.name}</CardTitle>
                  <CardDescription>{admin.email}</CardDescription>
                </div>
              </div>
            </SchoolAdminRow>
          </Card>
        ))}
      </section>
    </SchoolsColumns>
  );
}
