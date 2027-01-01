"use client";

import { CrashMessage } from "src/components/crash-message";

/** A crash outside the teacher and student areas, or in their own bars. */
export default function RootError({ reset }: { reset: () => void }) {
  return <CrashMessage reset={reset} fullPage />;
}
