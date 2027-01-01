"use client";

import { type ReactNode, useActionState, useState } from "react";
import { AnswerCodeText } from "src/components/answer-code-text";
import { ExpectedSchoolField } from "src/components/expected-school-field";
import { FormulaText } from "src/components/formula-text";
import { SignedOutMessage } from "src/components/signed-out-message";
import {
  FreeTextAnswerControl,
  ImageAnswerControl,
  McAnswerControls,
} from "src/components/student-answer-controls.ui";
import type { StudentOption } from "src/components/student-question-card.ui";
import { Button } from "src/components/ui/button";
import { catchFailedRequest } from "src/lib/failed-request";
import { answerMono } from "src/lib/fonts/answer-mono";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { type SubmitAnswerState, submitAnswerAction } from "./actions";
import { AnswerCardFooter } from "./answer-card-footer";
import {
  AnswerImagePickerProvider,
  AnswerPhotoUploadError,
  useAnswerImagePickerActions,
  useAnswerImagePickerState,
} from "./answer-image-picker.state";
import { useReportUnsaved } from "./test-taking.state";

const saveAnswer = catchFailedRequest(submitAnswerAction, "Not saved.");

// ── Types ────────────────────────────────────────────────────────────────────

interface BaseProps {
  testId: string;
  courseId: string;
  questionId: string;
  schoolId: string;
  /** Pinned to the right of the card's footer row (the flag button). */
  flagSlot?: ReactNode;
  /** Server-built answer reveal (practice tests), shown in the read-only view. */
  reveal?: ReactNode;
}

interface FreeTextProps extends BaseProps {
  questionType: "free_text";
  existingAnswer: string;
  options?: never;
}

interface McProps extends BaseProps {
  questionType: "single_select" | "multi_select";
  options: StudentOption[];
  /** IDs of options the student previously selected */
  existingSelectedIds: string[];
  existingAnswer?: never;
}

interface ImageProps extends BaseProps {
  questionType: "image_answer";
  /** Number of photos the student previously submitted (0 when none). */
  existingImageCount: number;
  /** The submitted photos, shown in the read-only view. */
  savedPhotos?: ReactNode;
  options?: never;
  existingAnswer?: never;
}

type AnswerFormProps = FreeTextProps | McProps | ImageProps;

/**
 * Whether two lists hold the same option ids, in any order.
 * @param a - One list of ids.
 * @param b - The other list of ids.
 * @returns True when they hold the same ids.
 */
function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

// Taller than the default button on phones so a thumb can hit it.
const FOOTER_BUTTON_CLASS = "h-11 md:h-10";

// ── Component ────────────────────────────────────────────────────────────────

/**
 * Student answer form. Wraps the body in the answer-image picker provider so
 * image-answer questions can upload photos before submitting.
 * @param props - Discriminated by `questionType`.
 */
export function AnswerForm(props: AnswerFormProps) {
  return (
    <AnswerImagePickerProvider>
      <AnswerFormInner {...props} />
    </AnswerImagePickerProvider>
  );
}

function AnswerFormInner(props: AnswerFormProps) {
  const {
    testId,
    courseId,
    questionId,
    schoolId,
    questionType,
    flagSlot,
    reveal,
  } = props;
  // Inline discriminant (not the isMcQuestionType helper): this exact aliased
  // form is what lets TS narrow the AnswerFormProps union to the MC variant.
  const isMC =
    questionType === "single_select" || questionType === "multi_select";
  const isImage = questionType === "image_answer";
  const isFreeText = questionType === "free_text";
  const imagePicker = useAnswerImagePickerState();
  const imageActions = useAnswerImagePickerActions();

  // For MC questions, track currently selected option IDs
  const [selectedIds, setSelectedIds] = useState<string[]>(
    isMC ? props.existingSelectedIds : [],
  );

  // Controlled so a refused submit can't silently revert it (React 19 resets
  // uncontrolled fields) and so canSubmit can read it below.
  const [text, setText] = useState<string>(
    isFreeText ? props.existingAnswer : "",
  );

  const [isEditing, setIsEditing] = useState(() => {
    if (isMC) return props.existingSelectedIds.length === 0;
    if (isImage) return props.existingImageCount === 0;
    return !props.existingAnswer;
  });

  const canSubmit = isMC
    ? selectedIds.length > 0
    : isImage
      ? imagePicker.selectedFiles.length > 0
      : text.trim() !== "";

  // Unsaved: being edited and different from what is saved (written answers
  // compare after the same trim the save applies).
  const isUnsaved =
    isEditing &&
    (isMC
      ? !sameIds(selectedIds, props.existingSelectedIds)
      : isImage
        ? imagePicker.selectedFiles.length > 0
        : isFreeText && text.trim() !== props.existingAnswer.trim());
  useReportUnsaved(questionId, isUnsaved);

  // The reveal was built from the saved answer; right after a save the page
  // has not refreshed yet, so a reveal for an older answer must stay hidden.
  const revealMatchesAnswer = isMC
    ? sameIds(selectedIds, props.existingSelectedIds)
    : isFreeText && text.trim() === props.existingAnswer.trim();
  const shownReveal = revealMatchesAnswer ? reveal : undefined;

  const [state, formAction, isPending] = useActionState<
    SubmitAnswerState | null,
    FormData
  >(async (_prevState, rawFormData) => {
    if (isMC) {
      rawFormData.set("selectedIds", JSON.stringify(selectedIds));
    }
    if (isImage) {
      // Upload the selected photos to S3, then attach their keys to the answer.
      // A failure here aborts the submit — the answer is never created.
      let mediaKeys: string[];
      try {
        mediaKeys = await imageActions.uploadSelectedFiles();
      } catch (err) {
        return {
          success: false,
          message: err instanceof Error ? err.message : "Photo upload failed",
          signedOut: err instanceof AnswerPhotoUploadError && err.signedOut,
        };
      }
      rawFormData.set("mediaKeys", JSON.stringify(mediaKeys));
    }
    const result = await saveAnswer(_prevState, rawFormData);
    if (result.success) {
      // The saved photos live on the server; the next edit starts empty.
      if (isImage) imageActions.reset();
      setIsEditing(false);
    }
    return result;
  }, null);

  // ── MC read-only view (after submission) ────────────────────────────────
  if (isMC && !isEditing) {
    const options = props.options;
    const saved = selectedIds;
    return (
      <div className="space-y-3">
        {shownReveal ?? (
          <ul
            aria-label="Your submitted answer"
            className="grid gap-2 md:grid-cols-2"
          >
            {options.map((opt) => {
              const picked = saved.includes(opt.id);
              return (
                <li
                  key={opt.id}
                  aria-current={picked}
                  className="flex min-h-[46px] items-center gap-2 rounded-[10px] border bg-muted/50 px-3 py-2 text-sm"
                >
                  <span
                    aria-hidden
                    className={`size-3 shrink-0 rounded-full ${
                      picked ? "bg-primary" : "border bg-muted-foreground/30"
                    }`}
                  />
                  <span
                    style={answerMono.style}
                    className={`min-w-0 wrap-anywhere ${picked ? "font-bold" : ""}`}
                  >
                    <FormulaText>{opt.text}</FormulaText>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <AnswerCardFooter end={flagSlot}>
          <Button
            variant="outline"
            className={FOOTER_BUTTON_CLASS}
            onClick={() => setIsEditing(true)}
          >
            Edit answer
          </Button>
        </AnswerCardFooter>
      </div>
    );
  }

  // ── Image-answer read-only view ──────────────────────────────────────────
  if (isImage && !isEditing) {
    return (
      <div className="space-y-3">
        <div className="space-y-2 rounded-md border bg-muted/50 p-3 text-sm">
          <p>
            {props.existingImageCount} photo
            {props.existingImageCount === 1 ? "" : "s"} submitted.
          </p>
          {props.savedPhotos}
        </div>
        <AnswerCardFooter end={flagSlot}>
          <Button
            variant="outline"
            className={FOOTER_BUTTON_CLASS}
            onClick={() => setIsEditing(true)}
          >
            Edit answer
          </Button>
        </AnswerCardFooter>
      </div>
    );
  }

  // ── Free-text read-only view ─────────────────────────────────────────────
  if (questionType === "free_text" && !isEditing) {
    return (
      <div className="space-y-3">
        <div className="rounded-md border bg-muted/50 p-3">
          <AnswerCodeText>{props.existingAnswer}</AnswerCodeText>
        </div>
        {shownReveal}
        <AnswerCardFooter end={flagSlot}>
          <Button
            variant="outline"
            className={FOOTER_BUTTON_CLASS}
            onClick={() => {
              // The box is controlled, so re-entering edit mode reseeds it
              // from the saved answer, which the save trimmed.
              setText(props.existingAnswer);
              setIsEditing(true);
            }}
          >
            Edit answer
          </Button>
        </AnswerCardFooter>
      </div>
    );
  }

  // ── Editing form ─────────────────────────────────────────────────────────
  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={submitWithoutReset(formAction)}
    >
      <input type="hidden" name="testId" value={testId} />
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="questionId" value={questionId} />
      <ExpectedSchoolField schoolId={schoolId} />

      {isMC ? (
        <McAnswerControls
          questionId={questionId}
          type={questionType}
          options={props.options}
          selectedIds={selectedIds}
          onChange={setSelectedIds}
        />
      ) : isImage ? (
        <>
          {props.existingImageCount > 0 && (
            <p className="text-sm text-muted-foreground">
              These photos replace the {props.existingImageCount} you submitted
            </p>
          )}
          <ImageAnswerControl
            questionId={questionId}
            photos={imagePicker.selectedFiles}
            error={imagePicker.validationError}
            onAddFiles={imageActions.addFiles}
            onRemoveFile={imageActions.removeFile}
          />
        </>
      ) : (
        <FreeTextAnswerControl value={text} onChange={setText} />
      )}

      <AnswerCardFooter end={flagSlot}>
        <Button
          type="submit"
          className={FOOTER_BUTTON_CLASS}
          disabled={isPending || !canSubmit}
        >
          {isPending ? "Saving…" : "Save answer"}
        </Button>

        {(isMC
          ? props.existingSelectedIds.length > 0
          : isImage
            ? props.existingImageCount > 0
            : !!props.existingAnswer) && (
          <Button
            type="button"
            variant="ghost"
            className={FOOTER_BUTTON_CLASS}
            onClick={() => {
              // Roll back to the saved answer: the read-only MC view renders
              // from these picks, and the practice reveal shows only while
              // the answer on screen equals the saved one.
              if (isMC) setSelectedIds(props.existingSelectedIds);
              if (isFreeText) setText(props.existingAnswer);
              if (isImage) imageActions.reset();
              setIsEditing(false);
            }}
          >
            Cancel
          </Button>
        )}

        {state?.signedOut && (
          <SignedOutMessage
            message={state.message}
            signInHref="/student/login"
          />
        )}
        {state?.message && !state.signedOut && (
          <p
            className={`text-sm ${state.success ? "text-green-600" : "text-destructive"}`}
          >
            {state.message}
          </p>
        )}
      </AnswerCardFooter>
    </form>
  );
}
