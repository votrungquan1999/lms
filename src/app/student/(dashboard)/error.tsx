"use client";

import { CrashMessage } from "src/components/crash-message";

/** A crash in a student page; the top bar stays around it. */
export default function StudentError({ reset }: { reset: () => void }) {
  return <CrashMessage reset={reset} />;
}
