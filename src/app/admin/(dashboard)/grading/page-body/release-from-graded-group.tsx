"use client";

import { useGradedGroup } from "../graded-group.state";
import { ReleaseFromList } from "./release-from-list";

/** A To grade row's Release button: it tells the group's notice what was released. */
export function ReleaseFromGradedGroup({
  testId,
  courseId,
  testTitle,
}: {
  testId: string;
  courseId: string;
  testTitle: string;
}) {
  const { recordRelease } = useGradedGroup();
  return (
    <ReleaseFromList
      testId={testId}
      courseId={courseId}
      testTitle={testTitle}
      size="default"
      onReleased={({ count }) =>
        recordRelease({ testId, courseId, testTitle, count })
      }
    />
  );
}
