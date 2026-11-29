import { ExplanationBox } from "./explanation-box";

interface BlankQuestionNoteProps {
  /** Explanation text; the caller passes it only once the reveal gate is open. */
  explanation: string | undefined;
}

/**
 * Note for a question the student left blank on a graded result: the zero it
 * counts as, with the explanation under it when there is one. Takes only the
 * explanation, never options or a model answer, so nothing else can leak.
 * @param props - See {@link BlankQuestionNoteProps}.
 */
export function BlankQuestionNote({ explanation }: BlankQuestionNoteProps) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-red-700 dark:text-red-400">No answer — 0</p>
      <ExplanationBox text={explanation} />
    </div>
  );
}
