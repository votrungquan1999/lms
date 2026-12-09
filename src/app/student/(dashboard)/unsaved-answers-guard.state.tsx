"use client";

import { createContext, useCallback, useContext, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "src/components/ui/alert-dialog";

interface UnsavedAnswersGuardValue {
  /** Tells the layout whether the page holds answers that are not saved. */
  setHasUnsaved: (hasUnsaved: boolean) => void;
  /** Runs `onSignOut` now, or after the student confirms when answers are unsaved. */
  requestSignOut: (onSignOut: () => void) => void;
}

const UnsavedAnswersGuardContext = createContext<UnsavedAnswersGuardValue>({
  setHasUnsaved: () => {},
  requestSignOut: (onSignOut) => onSignOut(),
});

/**
 * Lets the test page register unsaved answers, and asks before the name menu's
 * Sign out throws them away.
 */
export function UnsavedAnswersGuardProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [hasUnsaved, setHasUnsaved] = useState(false);
  // Held in an object so a function can be stored without React calling it.
  const [pending, setPending] = useState<{ onSignOut: () => void } | null>(
    null,
  );

  const requestSignOut = useCallback(
    (onSignOut: () => void) => {
      if (hasUnsaved) setPending({ onSignOut });
      else onSignOut();
    },
    [hasUnsaved],
  );

  return (
    <UnsavedAnswersGuardContext.Provider
      value={{ setHasUnsaved, requestSignOut }}
    >
      {children}
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out?</AlertDialogTitle>
            <AlertDialogDescription>
              You have answers you haven't saved. Signing out loses them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep working</AlertDialogCancel>
            <AlertDialogAction onClick={() => pending?.onSignOut()}>
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </UnsavedAnswersGuardContext.Provider>
  );
}

/** Safe outside a provider: nothing is guarded and `requestSignOut` signs out at once. */
export function useUnsavedAnswersGuard(): UnsavedAnswersGuardValue {
  return useContext(UnsavedAnswersGuardContext);
}
