import { ExplanationBox } from "./explanation-box";

interface BlankQuestionNoteProps {
  /** Whether grades are out; until then the note never says what a blank counts as. */
  gradesReleased: boolean;
  /** Explanation text; the caller passes it only once the reveal gate is open. */
  explanation: string | undefined;
}

/**
 * Note for a question the student left blank on a handed-in test: that it is
 * blank, or once grades are out the zero it counts as, with the explanation
 * under it when there is one. Takes only the explanation, never options or a
 * model answer, so nothing else can leak.
 * @param props - See {@link BlankQuestionNoteProps}.
 */
export function BlankQuestionNote({
  gradesReleased,
  explanation,
}: BlankQuestionNoteProps) {
  return (
    <div className="space-y-3">
      {gradesReleased ? (
        <p className="text-sm text-red-700 dark:text-red-400">No answer — 0</p>
      ) : (
        <p className="text-sm text-muted-foreground">Left blank</p>
      )}
      <ExplanationBox text={explanation} />
    </div>
  );
}
