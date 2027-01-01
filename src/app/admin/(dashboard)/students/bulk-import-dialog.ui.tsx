"use client";

import { Download } from "lucide-react";
import { SignedOutMessage } from "src/components/signed-out-message";
import { Badge } from "src/components/ui/badge";
import { Button } from "src/components/ui/button";
import { Checkbox } from "src/components/ui/checkbox";
import { DialogDescription } from "src/components/ui/dialog";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import {
  ImportOutcome,
  OUTCOME_LABEL,
  PreviewStatus,
  SKIP_ADVICE,
  STATUS_LABEL,
} from "./bulk-import.types";
import { useBulkImport } from "./bulk-import-dialog.state";
import { ImportStage } from "./bulk-import-dialog.type";
import { buildSampleImportFile } from "./sample-import-file";

/** Saves the sample roster to the teacher's computer. */
async function downloadSampleFile(): Promise<void> {
  const file = await buildSampleImportFile();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // Safari starts reading the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/**
 * File picker stage: choose a roster file; shows a format error if unusable.
 */
export function BulkImportFilePicker(): React.ReactNode {
  const { selectFile, formatError, actionError, actionSignedOut, isBusy } =
    useBulkImport();

  return (
    <div className="space-y-3">
      <Label htmlFor="bulk-import-file">Roster file (.csv or .xlsx)</Label>
      <Input
        id="bulk-import-file"
        type="file"
        accept=".csv,.xlsx"
        disabled={isBusy}
        // Browsers skip the change event when a corrected file has the same name.
        onClick={(event) => {
          event.currentTarget.value = "";
        }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) selectFile(file);
          // Without this, choosing the same file again after a failure does nothing.
          event.target.value = "";
        }}
      />
      <p className="text-sm text-muted-foreground">
        Name the columns in the first row: name, username, password, or họ và
        tên, tên đăng nhập, mật khẩu. Up to 200 students.
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => downloadSampleFile()}
      >
        <Download />
        Download a sample file
      </Button>
      {formatError && (
        <div
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {formatError}
        </div>
      )}
      {actionError && actionSignedOut && (
        <SignedOutMessage message={actionError} signInHref="/admin/login" />
      )}
      {actionError && !actionSignedOut && (
        <div
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {actionError}
        </div>
      )}
    </div>
  );
}

/**
 * Preview stage: per-row statuses, summary, optional course picker, confirm.
 */
export function BulkImportPreview(): React.ReactNode {
  const {
    preview,
    previewSummary,
    courses,
    selectedCourseIds,
    toggleCourse,
    confirmImport,
    isBusy,
    actionError,
    actionSignedOut,
  } = useBulkImport();

  const validCount = previewSummary?.valid ?? 0;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {validCount} to create · {previewSummary?.skipped ?? 0} to skip
      </p>

      <div className="grid gap-2">
        {preview.map((row, index) => (
          <div
            key={`${row.username}-${index}`}
            className="flex items-center justify-between gap-3 rounded-md border p-2"
          >
            <div className="min-w-0 wrap-anywhere">
              <p className="text-sm font-medium">{row.name || "—"}</p>
              {row.username && (
                <p className="text-xs text-muted-foreground">@{row.username}</p>
              )}
              {row.status !== PreviewStatus.Valid && (
                <p className="text-xs text-muted-foreground">
                  {SKIP_ADVICE[row.status](row.username)}
                </p>
              )}
            </div>
            <Badge variant="outline">{STATUS_LABEL[row.status]}</Badge>
          </div>
        ))}
      </div>

      {courses.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Enroll into courses (optional)</p>
          {courses.map((course) => (
            <label
              key={course.id}
              htmlFor={`course-${course.id}`}
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <Checkbox
                id={`course-${course.id}`}
                checked={selectedCourseIds.includes(course.id)}
                onCheckedChange={() => toggleCourse(course.id)}
              />
              {course.title}
            </label>
          ))}
        </div>
      )}

      {actionError && actionSignedOut && (
        <SignedOutMessage message={actionError} signInHref="/admin/login" />
      )}

      {actionError && !actionSignedOut && (
        <div
          className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {actionError}
        </div>
      )}

      <Button
        type="button"
        className="w-full"
        disabled={validCount === 0 || isBusy}
        onClick={() => confirmImport()}
      >
        {isBusy
          ? "Importing…"
          : `Import ${validCount} student${validCount === 1 ? "" : "s"}`}
      </Button>
    </div>
  );
}

/**
 * Report stage: per-student outcomes and a summary line.
 */
export function BulkImportReport(): React.ReactNode {
  const { report, reportSummary, preview, courses, selectedCourseIds } =
    useBulkImport();
  const created = reportSummary?.created ?? 0;
  const addedCourseTitles = courses
    .filter((course) => selectedCourseIds.includes(course.id))
    .map((course) => course.title);

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">
        Imported {created} student{created === 1 ? "" : "s"}
      </p>
      {created > 0 && addedCourseTitles.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Added to {addedCourseTitles.join(", ")}.
        </p>
      )}
      <div className="grid gap-2">
        {report.map((row, index) => (
          <div
            key={`${row.username}-${index}`}
            className="flex items-center justify-between gap-3 rounded-md border p-2 text-sm"
          >
            <div className="min-w-0 wrap-anywhere">
              <p className="font-medium">
                {/* The report keeps the file's row order; usernames can repeat. */}
                {preview[index]?.name || "—"}
              </p>
              {row.username && (
                <p className="text-xs text-muted-foreground">@{row.username}</p>
              )}
              {row.reason && (
                <p className="text-xs text-muted-foreground">
                  {SKIP_ADVICE[row.reason](row.username)}
                </p>
              )}
              {row.outcome === ImportOutcome.Failed && (
                <p className="text-xs text-muted-foreground">
                  Something went wrong. Import this student again.
                </p>
              )}
            </div>
            <Badge variant="outline">
              {OUTCOME_LABEL[row.outcome]}
              {row.reason ? `: ${STATUS_LABEL[row.reason]}` : ""}
            </Badge>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The dialog's intro line; hidden once the import has finished. */
export function BulkImportDescription(): React.ReactNode {
  const { stage } = useBulkImport();
  if (stage === ImportStage.Done) return null;
  return (
    <DialogDescription>
      Upload a CSV or Excel file to create many students at once.
    </DialogDescription>
  );
}

/**
 * Renders the body for the current stage of the import flow.
 */
export function BulkImportBody(): React.ReactNode {
  const { stage } = useBulkImport();

  if (stage === ImportStage.Done) return <BulkImportReport />;
  if (stage === ImportStage.Previewed) return <BulkImportPreview />;
  return <BulkImportFilePicker />;
}
