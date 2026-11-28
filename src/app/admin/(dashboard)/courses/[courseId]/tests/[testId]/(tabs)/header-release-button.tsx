"use client";

import { usePathname } from "next/navigation";
import { buildTestSettingsHref } from "../href";
import { ReleaseButton } from "./release-button";

/**
 * The header's grades Release… button. The Settings tab has its own in the
 * What students can see card, and two buttons there would each stamp a date.
 * @param courseId - The course the test belongs to.
 * @param testId - The test whose grades are released.
 */
export function HeaderReleaseButton({
  courseId,
  testId,
}: {
  courseId: string;
  testId: string;
}) {
  const pathname = usePathname();
  if (pathname === buildTestSettingsHref(courseId, testId)) return null;

  return <ReleaseButton kind="grades" courseId={courseId} testId={testId} />;
}
