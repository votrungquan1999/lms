import Link from "next/link";
import { MessagePage } from "src/components/message-page.ui";
import { Button } from "src/components/ui/button";

/** What a link that leads nowhere shows; Home opens the signed-in person's own first page. */
export function NotFoundMessage({ fullPage }: { fullPage?: boolean }) {
  return (
    <MessagePage
      code="404"
      title="Page not found"
      text="This page may have been removed, or the link is wrong."
      fullPage={fullPage}
    >
      <Button asChild>
        <Link href="/">Return Home</Link>
      </Button>
    </MessagePage>
  );
}
