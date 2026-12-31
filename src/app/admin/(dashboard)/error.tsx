"use client";

import { CrashMessage } from "src/components/crash-message";

/** A crash in a teacher page; the sidebar stays around it. */
export default function AdminError({ reset }: { reset: () => void }) {
  return <CrashMessage reset={reset} />;
}
