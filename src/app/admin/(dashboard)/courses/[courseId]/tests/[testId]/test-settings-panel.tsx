"use client";

import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { useActionState, useState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Checkbox } from "src/components/ui/checkbox";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { RadioGroup } from "src/components/ui/radio-group";
import { catchFailedRequest } from "src/lib/failed-request";
import {
  ANSWER_REVEAL_MODE_HEADING,
  ANSWER_REVEAL_MODE_LABELS,
} from "src/lib/question-labels";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import type { AnswerRevealMode } from "src/lib/test-service";
import { setTestSettingsAction } from "./settings-actions";

const saveTestSettings = catchFailedRequest(
  setTestSettingsAction,
  "Not saved.",
);

interface TestSettingsPanelProps {
  courseId: string;
  testId: string;
  showGradeAfterSubmit: boolean;
  showCorrectAnswerAfterSubmit: boolean;
  timeLimitMinutes: number | null;
  isPractice: boolean;
  answerRevealMode: AnswerRevealMode;
}

/** One segment of the answer-display switch; the label sits inside the radio so its accessible name is the wording. */
function Segment({
  value,
  id,
  children,
}: {
  value: AnswerRevealMode;
  id: string;
  children: string;
}) {
  return (
    <RadioGroupPrimitive.Item
      value={value}
      id={id}
      className="flex-1 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-checked:bg-background aria-checked:text-foreground aria-checked:shadow-sm"
    >
      {children}
    </RadioGroupPrimitive.Item>
  );
}

/**
 * The test's settings in one form: what students see after they submit,
 * practice, how a written answer is revealed and the time limit. Practice and
 * a time limit are mutually exclusive: ticking Practice disables the
 * time-limit input so the forbidden pair can't be sent.
 */
export function TestSettingsPanel({
  courseId,
  testId,
  showGradeAfterSubmit,
  showCorrectAnswerAfterSubmit,
  timeLimitMinutes,
  isPractice,
  answerRevealMode,
}: TestSettingsPanelProps) {
  // Tracks edits made after the last submit so the "Settings saved" message
  // never sits next to values it doesn't describe. Cleared at submit time,
  // not on success: clearing only on success would miss a control changed
  // while that save is still pending, since the resolve would clear it a
  // second time and hide the fact that the form moved on since the submit.
  // The message also hides while a save is pending: until it settles, the
  // previous save's message doesn't describe the values being saved.
  const [changedSinceSave, setChangedSinceSave] = useState(false);
  const [state, formAction, isPending] = useActionState<
    Awaited<ReturnType<typeof setTestSettingsAction>> | null,
    FormData
  >(saveTestSettings, null);
  const handleFormSubmit = submitWithoutReset(formAction);
  const [practice, setPractice] = useState(isPractice);
  // Typed text of the time field; a new saved value from the server replaces it
  const [minutes, setMinutes] = useState(String(timeLimitMinutes ?? ""));
  const [savedMinutes, setSavedMinutes] = useState(timeLimitMinutes);
  if (savedMinutes !== timeLimitMinutes) {
    setSavedMinutes(timeLimitMinutes);
    setMinutes(String(timeLimitMinutes ?? ""));
  }

  return (
    <form
      action={formAction}
      aria-labelledby="test-settings-heading"
      onSubmit={(event) => {
        setChangedSinceSave(false);
        handleFormSubmit(event);
      }}
      onChange={() => setChangedSinceSave(true)}
      className="space-y-5 rounded-xl border bg-card p-5 text-card-foreground"
    >
      <h2 id="test-settings-heading" className="text-lg font-semibold">
        Test settings
      </h2>
      <input type="hidden" name="testId" value={testId} />
      <input type="hidden" name="courseId" value={courseId} />

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">After a student submits</h3>
        <div className="flex items-center gap-2">
          <Checkbox
            id="show-grade-after-submit"
            name="showGradeAfterSubmit"
            value="true"
            defaultChecked={showGradeAfterSubmit}
          />
          <Label htmlFor="show-grade-after-submit">
            Show grade after submit
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="show-correct-answer-after-submit"
            name="showCorrectAnswerAfterSubmit"
            value="true"
            defaultChecked={showCorrectAnswerAfterSubmit}
          />
          <Label htmlFor="show-correct-answer-after-submit">
            Show correct answer after submit
          </Label>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Practice</h3>
        <div className="flex items-center gap-2">
          <Checkbox
            id="is-practice"
            name="isPractice"
            value="true"
            checked={practice}
            onCheckedChange={(checked) => setPractice(checked === true)}
          />
          <Label htmlFor="is-practice">Practice test</Label>
        </div>
      </section>

      <fieldset className="min-w-0 space-y-2 border-0 p-0">
        <legend className="mb-2 text-sm font-semibold">
          {ANSWER_REVEAL_MODE_HEADING}
        </legend>
        <RadioGroup
          name="answerRevealMode"
          defaultValue={answerRevealMode}
          className="flex gap-1 rounded-lg bg-muted p-1"
        >
          <Segment value="diff" id="answer-reveal-diff">
            {ANSWER_REVEAL_MODE_LABELS.diff}
          </Segment>
          <Segment value="plain" id="answer-reveal-plain">
            {ANSWER_REVEAL_MODE_LABELS.plain}
          </Segment>
        </RadioGroup>
      </fieldset>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Time limit</h3>
        <div className="flex items-center gap-2">
          <Label htmlFor="time-limit-minutes" className="sr-only">
            Time limit in minutes
          </Label>
          <Input
            id="time-limit-minutes"
            name="timeLimitMinutes"
            type="number"
            min={1}
            step={1}
            placeholder="Untimed"
            // Blank under Practice, which stores no limit; unticking brings the typed text back
            value={practice ? "" : minutes}
            onChange={(event) => setMinutes(event.target.value)}
            disabled={practice}
            className="w-36"
          />
          <span className="text-sm text-muted-foreground">minutes</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Practice tests can't be timed.
        </p>
      </section>

      <Button type="submit" disabled={isPending}>
        {isPending ? "Saving..." : "Save settings"}
      </Button>

      {state?.success && !changedSinceSave && !isPending && (
        <output className="block text-sm text-emerald-600">
          {state.message}
        </output>
      )}
      {state &&
        !state.success &&
        (state.signedOut ? (
          <SignedOutMessage
            inline
            message={state.message}
            signInHref="/admin/login"
          />
        ) : (
          <div className="text-sm text-destructive" role="alert">
            {state.message}
          </div>
        ))}
    </form>
  );
}
