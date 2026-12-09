import type { Role } from "src/lib/session";

/** One row in the role-management list: a person and their current access. */
export interface UserRoleRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** A student profile exists for this account, in any school. */
  hasStudentProfile: boolean;
  /** Names of the schools this account administers, sorted. */
  schoolNames: string[];
  /** This row is the signed-in owner's own account. */
  isSelf: boolean;
}
