"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "src/components/ui/dialog";
import { ImportQuestionsForm } from "../import-questions-form";

/**
 * Dialog for importing questions from a JSON file; the form unmounts on close,
 * so a refusal never outlives the dialog.
 * @param testId - The test the questions are added to.
 * @param courseId - The owning course.
 * @param open - Whether the dialog is showing.
 * @param onOpenChange - Called with the next open state.
 * @param onImported - Called once with the result line after a successful import.
 */
export function ImportJsonDialog({
  testId,
  courseId,
  open,
  onOpenChange,
  onImported,
}: {
  testId: string;
  courseId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import a questions file</DialogTitle>
          <DialogDescription>
            Add questions saved in a file. Each one needs a title and content.
          </DialogDescription>
        </DialogHeader>
        <ImportQuestionsForm
          testId={testId}
          courseId={courseId}
          onSuccess={(message) => {
            onImported(message);
            onOpenChange(false);
          }}
        />
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            How to write this file
          </summary>
          <p className="mt-2">
            Give it a name that ends in .json and write the questions like this:
          </p>
          <code className="mt-2 block rounded bg-muted px-2 py-1 text-xs">
            {'[{ "title": "...", "content": "..." }]'}
          </code>
        </details>
      </DialogContent>
    </Dialog>
  );
}
