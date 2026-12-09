"use client";

import { useRouter } from "next/navigation";
import { Button } from "src/components/ui/button";
import { authClient } from "src/lib/auth-client";

export function LogoutButton({
  label = "Sign Out",
  redirectTo = "/",
  className,
}: {
  label?: string;
  redirectTo?: string;
  className?: string;
}) {
  const router = useRouter();

  async function handleLogout() {
    await authClient.signOut();
    router.push(redirectTo);
    router.refresh();
  }

  return (
    <Button variant="outline" className={className} onClick={handleLogout}>
      {label}
    </Button>
  );
}
