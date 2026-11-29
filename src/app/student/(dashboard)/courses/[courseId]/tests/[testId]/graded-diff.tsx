"use client";

import { DiffViewer } from "src/components/diff-viewer";
import { ScreenSize, useScreenSize } from "src/hooks/use-screen-size";

/**
 * The diff between the student's answer and the correct text: two columns on
 * tablets and computers, one on a phone. The server render and the first
 * paint are wide, because the width is unknown until the browser reports it.
 * @param studentAnswer - The student's answer text.
 * @param solution - The correct text, already chosen and gated on the server.
 */
export function GradedDiff({
  studentAnswer,
  solution,
}: {
  studentAnswer: string;
  solution: string;
}) {
  const isPhone = useScreenSize() === ScreenSize.Phone;
  return (
    <DiffViewer
      studentAnswer={studentAnswer}
      solution={solution}
      leftTitle="Your answer"
      rightTitle="Correct answer"
      splitView={!isPhone}
    />
  );
}
