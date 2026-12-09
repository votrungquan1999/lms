import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthService } from "src/lib/auth-singleton";
import { getPageGuard } from "src/lib/services-singleton";
import { isSchoolAdminSession } from "src/lib/session";

export const metadata = {
  title: "Not part of a school — STEM Venture",
  description: "This account isn't part of any school yet",
};

/**
 * Shown to a staff account with no school membership — `requireSchoolAdmin`
 * redirects here from every school-scoped page. Guards with
 * `requireAdminLogin()` ONLY, never `requireSchoolAdmin()`: calling that
 * here would redirect a school-less admin back to this same page.
 */
export default async function NoSchoolPage() {
  const guard = await getPageGuard();
  const adminSession = await guard.requireAdminLogin();
  // Once added to a school, reloading this page goes into the app.
  if (isSchoolAdminSession(adminSession)) {
    redirect("/admin/grading");
  }
  // A fresh install's owner has no school yet; point them at where to make one.
  const authService = await getAuthService();
  const isOwner = await authService.isAdminEmail(adminSession.email);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-2xl font-bold tracking-tight">
        You aren't part of any school yet
      </h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Ask the platform owner to add you as an admin of a school. Once you're
        added, reload this page.
      </p>
      {isOwner && (
        <Link
          href="/admin/schools"
          className="text-sm font-medium underline underline-offset-4"
        >
          Go to the schools console
        </Link>
      )}
    </div>
  );
}
