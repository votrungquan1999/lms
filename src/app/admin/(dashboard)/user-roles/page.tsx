import { Initials } from "src/components/initials";
import { Badge } from "src/components/ui/badge";
import {
  getPageGuard,
  getSchoolDirectory,
  getSchoolService,
  getUserRoleService,
} from "src/lib/services-singleton";
import { RoleRow } from "./role-row";
import type { UserRoleRow } from "./user-roles-page.type";

export const metadata = {
  title: "User Roles — STEM Venture",
  description: "See who can sign in and manage administrator access",
};

/**
 * Role management — an owner's view of everyone who can sign in and what
 * access each of them currently has. Gated by its own Tier-2 guard,
 * not just the layout's Tier-1 admin guard.
 */
export default async function UserRolesPage() {
  const guard = await getPageGuard();
  const session = await guard.requireRoleManagerLogin();

  const userRoleService = await getUserRoleService();
  const { users, totalCount, limit } = await userRoleService.listUsers();

  // One lookup across every school for the whole page of accounts.
  const studentAccountIds = new Set(
    await (await getSchoolDirectory()).findAuthUserIdsWithStudentProfile(
      users.map((user) => user.id),
    ),
  );

  // One lookup for every account's schools, not one per row.
  const schoolsByUser = await (await getSchoolService()).listSchoolsForUsers(
    users.map((user) => user.id),
  );

  const rows: UserRoleRow[] = users.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    hasStudentProfile: studentAccountIds.has(user.id),
    schoolNames: (schoolsByUser.get(user.id) ?? []).map((s) => s.name),
    isSelf: user.id.toLowerCase() === session.userId.toLowerCase(),
  }));

  return (
    <div className="flex flex-1 flex-col gap-6 p-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">User Roles</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Everyone who can sign in, and their current access. Sorted by email.
        </p>
        {totalCount > limit && (
          <p className="mt-1 text-sm text-muted-foreground">
            Showing first {limit} of {totalCount} accounts.
          </p>
        )}
      </header>

      <section className="overflow-hidden rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 text-base font-semibold">
          Accounts ({rows.length})
        </h2>
        <div className="flex items-center justify-between gap-3 border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground">
          <span>Account</span>
          <span className="flex items-center gap-3">
            <span>Access</span>
            <span className="w-32 shrink-0" aria-hidden="true" />
          </span>
        </div>
        {rows.map((row) => (
          <div
            key={row.id}
            data-testid={`user-role-row-${row.id}`}
            className="border-b last:border-b-0"
          >
            <RoleRow
              userId={row.id}
              email={row.email}
              role={row.role}
              hasStudentProfile={row.hasStudentProfile}
              isSelf={row.isSelf}
              schoolNames={row.schoolNames}
            >
              <Initials name={row.name} />
              <div className="min-w-0 flex-1 wrap-anywhere">
                <div className="flex items-center gap-2">
                  <p className="min-w-0 text-[15px] font-semibold">
                    {row.name}
                  </p>
                  {row.isSelf && <Badge variant="outline">You</Badge>}
                </div>
                <p className="text-[13px] text-muted-foreground">{row.email}</p>
              </div>
            </RoleRow>
          </div>
        ))}
      </section>
    </div>
  );
}
