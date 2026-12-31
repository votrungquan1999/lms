"use client";

import { Camera, ImagePlus, X } from "lucide-react";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import { FormulaText } from "src/components/formula-text";
import type { StudentOption } from "src/components/student-question-card.ui";
import { Button } from "src/components/ui/button";
import { Textarea } from "src/components/ui/textarea";
import {
  MAX_ANSWER_IMAGE_SIZE_BYTES,
  MAX_ANSWER_IMAGES,
} from "src/lib/answer-photo-rules";
import { answerMono } from "src/lib/fonts/answer-mono";

/**
 * Radio (single answer) or checkbox (several answers) list for a multiple
 * choice question. Controlled: the caller owns the selection.
 * @param questionId - The question these options belong to.
 * @param type - Whether one or several options may be picked.
 * @param options - The choices, in display order.
 * @param selectedIds - Ids of the currently picked options.
 * @param onChange - Called with the full next selection.
 */
export function McAnswerControls({
  questionId,
  type,
  options,
  selectedIds,
  onChange,
}: {
  questionId: string;
  type: "single_select" | "multi_select";
  options: StudentOption[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
}) {
  return (
    // min-w-0: a fieldset's min-content width would let a long option widen the card.
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-medium">
        {type === "single_select"
          ? "Choose one answer"
          : "Choose all that apply"}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((opt) => {
          const checked = selectedIds.includes(opt.id);
          return (
            <label
              key={opt.id}
              htmlFor={`opt-${opt.id}`}
              className="flex min-h-[46px] min-w-0 cursor-pointer items-center gap-3 rounded-[10px] border p-3 transition-colors hover:bg-muted/50 has-[:checked]:border-2 has-[:checked]:border-primary has-[:checked]:bg-primary/10"
            >
              <input
                id={`opt-${opt.id}`}
                type={type === "single_select" ? "radio" : "checkbox"}
                // A per-question group name: without a surrounding form, a shared
                // name would make every question's radios one native group.
                name={`mc-option-${questionId}`}
                checked={checked}
                onChange={() => {
                  if (type === "single_select") {
                    onChange([opt.id]);
                  } else {
                    onChange(
                      checked
                        ? selectedIds.filter((id) => id !== opt.id)
                        : [...selectedIds, opt.id],
                    );
                  }
                }}
                className="shrink-0"
              />
              <span
                style={answerMono.style}
                className="min-w-0 text-sm wrap-anywhere"
              >
                <FormulaText>{opt.text}</FormulaText>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const INDENT = "    ";
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

/**
 * Replaces a range of a textarea's text. Goes through the browser's edit
 * command so Ctrl+Z undoes it; where that is missing (jsdom) it edits the
 * value directly and fires an input event.
 * @param box - The textarea to edit.
 * @param from - Start of the range to replace.
 * @param to - End of the range to replace.
 * @param text - The text that takes its place.
 */
function replaceRange(
  box: HTMLTextAreaElement,
  from: number,
  to: number,
  text: string,
) {
  box.setSelectionRange(from, to);
  if (document.execCommand?.("insertText", false, text)) return;
  box.setRangeText(text, from, to, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Indents, or with `outdent` unindents, every line the selection touches by
 * one level, and keeps the same text selected.
 * @param box - The textarea to edit.
 * @param outdent - Remove one level instead of adding one.
 */
function shiftLines(box: HTMLTextAreaElement, outdent: boolean) {
  const { value, selectionStart: start, selectionEnd: end } = box;
  const blockStart = value.lastIndexOf("\n", start - 1) + 1;
  // A selection ending at the start of a line does not touch that line.
  const lastTouched = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const newline = value.indexOf("\n", lastTouched);
  const blockEnd = newline === -1 ? value.length : newline;

  const lines = value.slice(blockStart, blockEnd).split("\n");
  const starts: number[] = [];
  const changes: number[] = [];
  let at = blockStart;
  const shifted = lines.map((line) => {
    starts.push(at);
    at += line.length + 1;
    if (!outdent) {
      changes.push(INDENT.length);
      return INDENT + line;
    }
    const removed = /^( {1,4}|\t)/.exec(line)?.[0] ?? "";
    changes.push(-removed.length);
    return line.slice(removed.length);
  });

  // How far a position moves: each line before it shifts it by that line's change.
  const moved = (position: number) =>
    position +
    starts.reduce((total, lineStart, i) => {
      if (lineStart > position) return total;
      // A position inside the removed spaces moves only to the line's start.
      if (outdent) return total + Math.max(lineStart - position, changes[i]);
      return total + changes[i];
    }, 0);

  replaceRange(box, blockStart, blockEnd, shifted.join("\n"));
  box.setSelectionRange(moved(start), moved(end));
}

/**
 * Free-text answer box, named `answer` so a surrounding form can submit it.
 * Controlled when `value` is given, so a refused submit can't revert it
 * (React 19 resets uncontrolled fields); otherwise it starts from `defaultValue`.
 * @param value - The current text, when the caller owns it.
 * @param onChange - Called with the next text, when the caller owns it.
 * @param defaultValue - Text to start with, when uncontrolled.
 */
export function FreeTextAnswerControl({
  value,
  onChange,
  defaultValue,
}: {
  value?: string;
  onChange?: (nextText: string) => void;
  defaultValue?: string;
}) {
  // Set by Escape: the next Tab leaves the box instead of indenting.
  const escaped = useRef(false);
  const hintId = useId();
  return (
    <>
      <Textarea
        aria-describedby={hintId}
        onKeyDown={(event) => {
          // Composing text (e.g. Vietnamese input) owns its keys.
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            escaped.current = true;
            return;
          }
          if (event.key !== "Tab") {
            // A lone Shift keydown comes before Shift+Tab and must not re-arm indenting.
            if (!MODIFIER_KEYS.has(event.key)) escaped.current = false;
            return;
          }
          // After Escape the Tab moves focus as usual.
          if (escaped.current) return;
          event.preventDefault();
          const box = event.currentTarget;
          const selection = box.value.slice(
            box.selectionStart,
            box.selectionEnd,
          );
          if (event.shiftKey || selection.includes("\n")) {
            shiftLines(box, event.shiftKey);
          } else {
            replaceRange(box, box.selectionStart, box.selectionEnd, INDENT);
          }
        }}
        onBlur={() => {
          escaped.current = false;
        }}
        name="answer"
        placeholder="Type your answer here..."
        value={value}
        onChange={onChange && ((event) => onChange(event.target.value))}
        defaultValue={value === undefined ? defaultValue : undefined}
        rows={5}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        style={answerMono.style}
        // Indentation is kept and long lines scroll inside the box. 16px on a
        // phone so iOS does not zoom in on focus.
        className="min-h-[236px] resize-y overflow-x-auto whitespace-pre border-2 border-primary text-base leading-normal [font-variant-ligatures:none] [tab-size:4] md:min-h-16 md:text-[13px] md:leading-[1.5]"
      />
      <span id={hintId} className="sr-only">
        Press Escape, then Tab, to leave the box
      </span>
    </>
  );
}

/** A photo the student picked, identified so it can be removed again. */
export interface PickedPhoto {
  id: string;
  file: File;
}

const PHOTO_TYPES = "image/png,image/jpeg,image/webp";
const PICKER_LABEL_CLASS =
  "inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

/**
 * One picked photo as a thumbnail with its name and a remove button. The blob
 * URL lives only as long as the thumbnail does.
 * @param photo - The picked photo.
 * @param position - 1-based place in the list, used in the remove button's name.
 * @param onRemove - Called with the photo's id.
 */
function PhotoThumbnail({
  photo,
  position,
  onRemove,
}: {
  photo: PickedPhoto;
  position: number;
  onRemove: (id: string) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const blobUrl = URL.createObjectURL(photo.file);
    setUrl(blobUrl);
    return () => URL.revokeObjectURL(blobUrl);
  }, [photo.file]);

  return (
    <li className="relative min-w-0">
      {url && (
        // biome-ignore lint/performance/noImgElement: a local blob URL has nothing for next/image to optimise
        <img
          src={url}
          alt={photo.file.name}
          className="h-[196px] w-full rounded-lg border object-cover"
        />
      )}
      <Button
        type="button"
        variant="secondary"
        aria-label={`Remove photo ${position}`}
        className="absolute top-1 right-1 size-11"
        onClick={() => onRemove(photo.id)}
      >
        <X aria-hidden />
      </Button>
      <p className="mt-1 truncate text-xs text-muted-foreground">
        {photo.file.name}
      </p>
    </li>
  );
}

/**
 * Photo pickers for an image-answer question: "Take photo" opens the camera
 * (phone widths only) and "Choose photo" opens the gallery or file picker.
 * Controlled: the caller owns the picked files and any validation message.
 * @param questionId - Scopes the input ids so several photo questions can share a page.
 * @param photos - The photos picked so far.
 * @param error - Validation message to show, if any.
 * @param onAddFiles - Called with the files the student just chose.
 * @param onRemoveFile - Called with the id of the photo to drop.
 */
export function ImageAnswerControl({
  questionId,
  photos,
  error,
  onAddFiles,
  onRemoveFile,
}: {
  questionId: string;
  photos: PickedPhoto[];
  error: string | null;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
}) {
  // The input is cleared so picking the same file twice still fires a change.
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    onAddFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-2 md:flex">
        <label
          htmlFor={`answer-photo-camera-${questionId}`}
          className={`${PICKER_LABEL_CLASS} md:hidden`}
        >
          <Camera aria-hidden className="size-5" />
          Take photo
          <input
            id={`answer-photo-camera-${questionId}`}
            type="file"
            accept={PHOTO_TYPES}
            capture="environment"
            className="sr-only"
            onChange={pick}
          />
        </label>
        <label
          htmlFor={`answer-photos-${questionId}`}
          className={PICKER_LABEL_CLASS}
        >
          <ImagePlus aria-hidden className="size-5" />
          Choose photo
          <input
            id={`answer-photos-${questionId}`}
            type="file"
            accept={PHOTO_TYPES}
            multiple
            className="sr-only"
            onChange={pick}
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Up to {MAX_ANSWER_IMAGES} photos. PNG, JPEG or WebP,{" "}
        {MAX_ANSWER_IMAGE_SIZE_BYTES / (1024 * 1024)} MB each.
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {photos.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Your photos · {photos.length} of {MAX_ANSWER_IMAGES}
          </p>
          <ul aria-label="Your photos" className="grid grid-cols-2 gap-2">
            {photos.map((photo, index) => (
              <PhotoThumbnail
                key={photo.id}
                photo={photo}
                position={index + 1}
                onRemove={onRemoveFile}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
