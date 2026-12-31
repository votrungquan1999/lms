"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PinnedError } from "src/components/pinned-error";
import { Button } from "src/components/ui/button";
import { signOutOrExplain } from "src/lib/sign-out";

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
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    const failed = await signOutOrExplain();
    setError(failed);
    if (failed) return;
    router.push(redirectTo);
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" className={className} onClick={handleLogout}>
        {label}
      </Button>
      <PinnedError message={error} onDismiss={() => setError(null)} />
    </>
  );
}
