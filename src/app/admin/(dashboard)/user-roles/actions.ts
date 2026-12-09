"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { STUDENT_ACCOUNT_CANNOT_BE_ADMIN } from "src/lib/account-kind-refusals";
import { OwnerRequiredError } from "src/lib/auth-service";
import { getAuthService } from "src/lib/auth-singleton";
import { withSpan } from "src/lib/observability/with-span";
import {
  getSchoolDirectory,
  getSchoolService,
  getUserRoleService,
} from "src/lib/services-singleton";
import { Role } from "src/lib/session";
import { signedOutReply } from "src/lib/signed-out";
import { z } from "zod";

const setRoleSchema = z.object({
  userId: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{24}$/, "userId is required")
    // ObjectId hex is case-insensitive; normalize so the self-demotion
    // compare below can't be dodged with an uppercase form of the same id.
    .transform((v) => v.toLowerCase()),
});

export interface SetRoleState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
}

/**
 * Every refusal below returns before withSpan runs, which would otherwise
 * leave an attempted privilege operation with no trace at all — on the
 * branch whose entire subject is authorization. Ids/enums only, matching the
 * attribute keys withSpan already records on the success path.
 */
function logRefusal(action: string, attributes: Record<string, string>): void {
  console.warn(`${action}.refused`, attributes);
}

/** A signed-in non-owner admin is logged by id; anyone else as unauthenticated. */
function ownerRefusalAttributes(error: unknown): Record<string, string> {
  if (error instanceof OwnerRequiredError) {
    return { "lms.reason": "not-owner", "lms.owner.id": error.userId };
  }
  return { "lms.reason": "unauthenticated" };
}

/**
 * Server action: grants administrator access to the given user.
 * Re-checks Tier 2 itself — never trusts the page guard alone.
 */
export async function grantAdminAction(
  _prevState: SetRoleState | null,
  formData: FormData,
): Promise<SetRoleState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let ownerUserId: string;
  try {
    const session = await authService.requireOwnerSession(requestHeaders);
    ownerUserId = session.userId;
  } catch (error) {
    logRefusal("action.grantAdminAction", ownerRefusalAttributes(error));
    return (
      signedOutReply(error, "make them a teacher") ?? {
        success: false,
        message: "Unauthorized: owner access required",
      }
    );
  }

  const parsed = setRoleSchema.safeParse({ userId: formData.get("userId") });
  if (!parsed.success) {
    logRefusal("action.grantAdminAction", {
      "lms.reason": "invalid-user-id",
      "lms.owner.id": ownerUserId,
    });
    return { success: false, message: parsed.error.issues[0].message };
  }

  try {
    return await withSpan(
      "action.grantAdminAction",
      {
        "lms.action.name": "grantAdminAction",
        "lms.user.id": parsed.data.userId,
        "lms.owner.id": ownerUserId,
      },
      async () => {
        // No account is both a student and an admin; refuse before any write.
        const schoolDirectory = await getSchoolDirectory();
        if (await schoolDirectory.findByAuthUserId(parsed.data.userId)) {
          logRefusal("action.grantAdminAction", {
            "lms.reason": "has-student-profile",
            "lms.owner.id": ownerUserId,
            "lms.user.id": parsed.data.userId,
          });
          return { success: false, message: STUDENT_ACCOUNT_CANNOT_BE_ADMIN };
        }
        const userRoleService = await getUserRoleService();
        await userRoleService.setRole(parsed.data.userId, Role.Admin);
        revalidatePath("/admin/user-roles");
        return { success: true, message: "Administrator access granted." };
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to update role";
    return { success: false, message };
  }
}

/**
 * Server action: revokes administrator access from the given user.
 * Re-checks Tier 2 itself — never trusts the page guard alone. Shares
 * `requireOwnerSession` with grantAdminAction, one check exercised by every
 * owner-only action.
 */
export async function revokeAdminAction(
  _prevState: SetRoleState | null,
  formData: FormData,
): Promise<SetRoleState> {
  const requestHeaders = await headers();
  const authService = await getAuthService();

  let ownerUserId: string;
  try {
    const session = await authService.requireOwnerSession(requestHeaders);
    ownerUserId = session.userId;
  } catch (error) {
    logRefusal("action.revokeAdminAction", ownerRefusalAttributes(error));
    return (
      signedOutReply(error, "remove their teacher access") ?? {
        success: false,
        message: "Unauthorized: owner access required",
      }
    );
  }

  const parsed = setRoleSchema.safeParse({ userId: formData.get("userId") });
  if (!parsed.success) {
    logRefusal("action.revokeAdminAction", {
      "lms.reason": "invalid-user-id",
      "lms.owner.id": ownerUserId,
    });
    return { success: false, message: parsed.error.issues[0].message };
  }

  // An owner can correct someone else's wrong grant, but never their
  // own — that would risk locking the whole school out of the app.
  if (parsed.data.userId === ownerUserId) {
    logRefusal("action.revokeAdminAction", {
      "lms.reason": "self-demotion",
      "lms.owner.id": ownerUserId,
    });
    return {
      success: false,
      message: "You cannot remove your own administrator access.",
    };
  }

  try {
    return await withSpan(
      "action.revokeAdminAction",
      {
        "lms.action.name": "revokeAdminAction",
        "lms.user.id": parsed.data.userId,
        "lms.owner.id": ownerUserId,
      },
      async () => {
        const userRoleService = await getUserRoleService();
        await userRoleService.setRole(parsed.data.userId, Role.Student);
        // Revoke drops every school; a re-grant restores only the one it names.
        const schoolService = await getSchoolService();
        await schoolService.deleteMembershipsForUser(parsed.data.userId);
        revalidatePath("/admin/user-roles");
        return { success: true, message: "Administrator access revoked." };
      },
    );
  } catch (error) {
    console.error(error instanceof Error ? error.stack : JSON.stringify(error));
    const message =
      error instanceof Error ? error.message : "Failed to update role";
    return { success: false, message };
  }
}
