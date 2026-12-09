import { headers } from "next/headers";
import Link from "next/link";
import { Button } from "src/components/ui/button";
import { LoginEntryState } from "src/lib/auth-service";
import { getAuthService } from "src/lib/auth-singleton";
import { LogoutButton } from "./logout-button";

/** Sign-in page of the role that is signed in, so signing out lands where they started. */
async function signOutLanding(): Promise<string> {
  const authService = await getAuthService();
  const entryState = await authService.resolveLoginEntryState(await headers());
  if (entryState === LoginEntryState.Admin) return "/admin/login";
  if (entryState === LoginEntryState.Student) return "/student/login";
  return "/";
}

export default async function Forbidden() {
  const redirectTo = await signOutLanding();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8">
      <div className="text-center space-y-4">
        <h1 className="text-6xl font-bold text-muted-foreground">403</h1>
        <h2 className="text-2xl font-semibold tracking-tight">Access Denied</h2>
        <p className="text-muted-foreground max-w-md">
          You don't have permission to access this page. Please sign in with an
          account that has the required role.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button asChild>
            <Link href="/">Return Home</Link>
          </Button>
          <LogoutButton redirectTo={redirectTo} />
        </div>
      </div>
    </main>
  );
}
