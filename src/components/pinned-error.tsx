"use client";

import { Button } from "src/components/ui/button";

/**
 * An error pinned to the bottom of the screen, for menu actions that leave no
 * form behind to show it in.
 * @param message - What went wrong, or null to show nothing.
 * @param onDismiss - Clears the message.
 */
export function PinnedError({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  if (message === null) return null;
  return (
    <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-lg bg-background shadow-lg">
      <div
        role="alert"
        className="flex items-center gap-3 rounded-md bg-destructive/10 p-3 text-sm text-destructive"
      >
        <span className="min-w-0 flex-1">{message}</span>
        <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
