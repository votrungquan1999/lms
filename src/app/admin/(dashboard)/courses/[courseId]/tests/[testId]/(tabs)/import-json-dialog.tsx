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
          <DialogTitle>Import a JSON file</DialogTitle>
          <DialogDescription>
            Upload a .json file with format:{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              {'[{ "title": "...", "content": "..." }]'}
            </code>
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
      </DialogContent>
    </Dialog>
  );
}
