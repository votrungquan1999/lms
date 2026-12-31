"use client";

import "./globals.css";
import { MessagePage } from "src/components/message-page.ui";
import { Button } from "src/components/ui/button";
import { appSans } from "src/lib/fonts/app-sans";
import { cn } from "src/lib/utils";

/** A crash in the root layout itself; it replaces that layout, so it draws its own document. */
export default function GlobalError() {
  return (
    <html lang="en" className={cn("font-sans", appSans.variable)}>
      <body className="antialiased">
        <title>Something went wrong — STEM Venture</title>
        <MessagePage
          title="Something went wrong"
          text="This page could not be shown. Try again, or go back to the home page."
          fullPage
        >
          <Button type="button" onClick={() => window.location.reload()}>
            Try again
          </Button>
          <Button asChild variant="outline">
            {/* A full page load, since the app itself crashed. */}
            <a href="/">Return Home</a>
          </Button>
        </MessagePage>
      </body>
    </html>
  );
}
