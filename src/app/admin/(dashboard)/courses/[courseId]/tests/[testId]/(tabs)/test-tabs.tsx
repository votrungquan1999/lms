"use client";

import { usePathname } from "next/navigation";
import { GuardedLink } from "../../../../../guarded-link";
import {
  buildTestQuestionsHref,
  buildTestSettingsHref,
  buildTestSubmissionsHref,
} from "../href";

interface TestTabsProps {
  courseId: string;
  testId: string;
}

/**
 * The test's tab strip. Each tab is its own URL; the current one comes from
 * the pathname because a server layout cannot see which tab page it wraps.
 * @param courseId - The course the test belongs to.
 * @param testId - The test whose tabs these are.
 */
export function TestTabs({ courseId, testId }: TestTabsProps) {
  const pathname = usePathname();
  const tabs = [
    { label: "Questions", href: buildTestQuestionsHref(courseId, testId) },
    { label: "Submissions", href: buildTestSubmissionsHref(courseId, testId) },
    { label: "Settings", href: buildTestSettingsHref(courseId, testId) },
  ];

  return (
    <nav aria-label="Test sections" className="flex gap-6 border-b">
      {tabs.map((tab) => {
        const current = pathname === tab.href;
        return (
          <GuardedLink
            key={tab.label}
            href={tab.href}
            aria-current={current ? "page" : undefined}
            className={`-mb-px border-b-2 px-0.5 py-2.5 text-sm ${
              current
                ? "border-primary font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </GuardedLink>
        );
      })}
    </nav>
  );
}
