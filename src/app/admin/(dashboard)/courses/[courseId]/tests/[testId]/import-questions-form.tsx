"use client";

import { useActionState } from "react";
import { Button } from "src/components/ui/button";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { type ImportQuestionsState, importQuestionsAction } from "./actions";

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
  // Reporting from the action, not an effect, so it fires exactly once even if the form unmounts on success
  const [state, formAction, isPending] = useActionState<
    ImportQuestionsState | null,
    FormData
  >(async (prevState, formData) => {
    const result = await importQuestionsAction(prevState, formData);
    if (result.success) onSuccess?.(result.message);
    return result;
  }, null);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="testId" value={testId} />
      <input type="hidden" name="courseId" value={courseId} />

      <div className="space-y-2">
        <Label htmlFor="import-file">JSON File</Label>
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

      {state && !state.success && (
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
