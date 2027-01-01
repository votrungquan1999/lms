"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { MessagePage } from "src/components/message-page.ui";
import { Button } from "src/components/ui/button";

/**
 * What a page that crashed shows.
 * @param reset - Next's own reset, which draws the page again.
 * @param fullPage - True where no top bar or sidebar is around it.
 */
export function CrashMessage({
  reset,
  fullPage,
}: {
  reset: () => void;
  fullPage?: boolean;
}) {
  const router = useRouter();

  function tryAgain() {
    // reset alone redraws the failed server result, so the page is fetched again with it.
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <MessagePage
      title="Something went wrong"
      text="This page could not be shown. Try again, or go back to the home page."
      fullPage={fullPage}
    >
      <Button type="button" onClick={tryAgain}>
        Try again
      </Button>
      <Button asChild variant="outline">
        <Link href="/">Return Home</Link>
      </Button>
    </MessagePage>
  );
}
