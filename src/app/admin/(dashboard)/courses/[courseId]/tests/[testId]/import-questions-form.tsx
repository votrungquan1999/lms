"use client";

import { useActionState, useState } from "react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { catchFailedRequest } from "src/lib/failed-request";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type ImportQuestionsState, importQuestionsAction } from "./actions";

const importQuestions = catchFailedRequest(
  importQuestionsAction,
  "The questions may not have been added.",
  "look at the question list before trying again",
);

/**
 * Client component: form for importing questions from a JSON file.
 * Expected JSON format: [{ "title": "Q1", "content": "## markdown..." }, ...]
 * @param testId - The test the questions are added to.
 * @param courseId - The owning course.
 * @param onSuccess - Called once with the result line after a successful import.
 */
export function ImportQuestionsForm({
  testId,
  courseId,
  onSuccess,
}: {
  testId: string;
  courseId: string;
  onSuccess?: (message: string) => void;
}) {
  const [formKey, setFormKey] = useState(0);
  // Reporting from the action, not an effect, so it fires exactly once even if the form unmounts on success
  const [state, formAction, isPending] = useActionState<
    ImportQuestionsState | null,
    FormData
  >(async (prevState, formData) => {
    const result = await importQuestions(prevState, formData);
    if (result.success) {
      // A new key empties the file input after an import; a refusal keeps the file.
      setFormKey((k) => k + 1);
      onSuccess?.(result.message);
    }
    return result;
  }, null);

  return (
    <form
      key={formKey}
      action={formAction}
      onSubmit={submitWithoutReset(formAction)}
      className="space-y-4"
    >
      <input type="hidden" name="testId" value={testId} />
      <input type="hidden" name="courseId" value={courseId} />

      <div className="space-y-2">
        <Label htmlFor="import-file">Questions file</Label>
        <Input
          id="import-file"
          name="file"
          type="file"
          accept=".json"
          required
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? "Importing…" : "Import Questions"}
      </Button>

      {state?.signedOut && (
        <SignedOutMessage message={state.message} signInHref="/admin/login" />
      )}

      {state && !state.success && !state.signedOut && (
        <div
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {state.message}
        </div>
      )}
    </form>
  );
}
