"use client";

import { ScreenSize, useScreenSize } from "src/hooks/use-screen-size";
import { SubmitTestTrigger } from "./submit-test-button";

/**
 * The phone's "Submit test" under the last question, where the pinned bar has
 * only "Questions"; wider screens keep the bar's own button in view.
 */
export function SubmitAfterLastQuestion() {
  const isPhone = useScreenSize() === ScreenSize.Phone;
  if (!isPhone) return null;
  return (
    <SubmitTestTrigger className="h-[52px] w-full text-[17px] font-semibold" />
  );
}
