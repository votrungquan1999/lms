"use client";

import type * as React from "react";
import {
  type RefObject,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { OptionalTextField } from "src/components/optional-text-field";
import { PictureReferenceWarning } from "src/components/picture-reference-warning.ui";
import { QuestionEditModal } from "src/components/question-edit-modal.state";
import { SignedOutMessage } from "src/components/signed-out-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "src/components/ui/alert-dialog";
import { Button } from "src/components/ui/button";
import { Checkbox } from "src/components/ui/checkbox";
import { Input } from "src/components/ui/input";
import { Label } from "src/components/ui/label";
import { RadioGroup, RadioGroupItem } from "src/components/ui/radio-group";
import { Textarea } from "src/components/ui/textarea";
import { catchFailedRequest } from "src/lib/failed-request";
import {
  heldPictureNumbers,
  linksToMarkers,
  mapQuestionTexts,
  markerKeysFor,
  markersToLinks,
  pictureNumbersByKey,
  storedTextIfUnchanged,
} from "src/lib/picture-links";
import {
  missingPictureMessage,
  missingPictureReference,
} from "src/lib/picture-references";
import {
  ANSWER_REVEAL_MODE_HEADING,
  ANSWER_REVEAL_MODE_INHERIT_LABEL,
  ANSWER_REVEAL_MODE_LABELS,
  MC_GRADING_STRATEGY_HINTS,
  MC_GRADING_STRATEGY_LABELS,
  QUESTION_TEXT_HINT,
  QUESTION_TYPE_LABELS,
} from "src/lib/question-labels";
import { MAX_MEDIA_PER_QUESTION } from "src/lib/question-media-merge";
import {
  isMcQuestion,
  isMcQuestionType,
  type Question,
  type QuestionMedia,
  type QuestionType,
} from "src/lib/question-service";
import { submitWithoutReset } from "src/lib/submit-without-reset";
import { cn } from "src/lib/utils";
import { useClearImportResult } from "./(tabs)/questions-page.state";
import {
  type AddQuestionState,
  addQuestionAction,
  deleteQuestionAction,
  type UpdateQuestionState,
  updateQuestionAction,
} from "./actions";
import { KeptMediaList } from "./question-kept-media.ui";
import {
  QuestionMediaPickerProvider,
  QuestionPictureUploadError,
  useQuestionMediaPickerActions,
  useQuestionMediaPickerState,
} from "./question-media-picker.state";
import {
  QuestionMediaFileInput,
  QuestionMediaFileList,
} from "./question-media-picker.ui";

/** How urgent the missing part of a question looks on its card. */
export enum MissingPartTone {
  Warning = "warning",
  Destructive = "destructive",
}

interface AddMissingPartButtonProps
  extends Pick<
    QuestionEditButtonProps,
    "question" | "courseId" | "answeredCount" | "isPractice"
  > {
  /** The link's words; defaults to "Add explanation". */
  label?: string;
  tone?: MissingPartTone;
}

interface TypeChoice {
  value: QuestionType;
  /** Part of the radio's DOM id. */
  idPart: string;
}

interface RevealChoice {
  value: "inherit" | "diff" | "plain";
  label: string;
}

const TYPE_CHOICES: TypeChoice[] = [
  { value: "free_text", idPart: "free-text" },
  { value: "single_select", idPart: "single-select" },
  { value: "multi_select", idPart: "multi-select" },
  { value: "image_answer", idPart: "image-answer" },
];

const REVEAL_CHOICES: RevealChoice[] = [
  { value: "inherit", label: ANSWER_REVEAL_MODE_INHERIT_LABEL },
  { value: "diff", label: ANSWER_REVEAL_MODE_LABELS.diff },
  { value: "plain", label: ANSWER_REVEAL_MODE_LABELS.plain },
];

interface QuestionEditButtonProps {
  question: Question;
  courseId: string;
  /** Distinct answered-student count for this question (Step 23) — gates the D50 confirmation. */
  answeredCount: number;
  /** Practice tests are never graded at hand-in, so saving a key change offers no re-mark there. */
  isPractice?: boolean;
  /** Controlled open state of the Edit modal; omitted lets the button manage it. */
  open?: boolean;
  /** Notified when the modal opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** `null` renders the modal without its own Edit button. */
  trigger?: React.ReactNode | null;
}

interface QuestionEditPanelProps
  extends Pick<
    QuestionEditButtonProps,
    "question" | "courseId" | "answeredCount" | "isPractice"
  > {
  /** `create` adds a new question; `edit` (the default) changes the given one. */
  mode?: "create" | "edit";
  /** Called after a successful save with the action's result (the modal closes itself here). */
  onSaved?: (result?: AddQuestionState) => void;
  /** When given, the form shows a Cancel button that calls it. */
  requestClose?: () => void;
  /** The form registers its "has unsaved changes" check here. */
  dirtyCheckRef?: RefObject<(() => boolean) | null>;
  /** Raised while a save runs, so the modal cannot be closed meanwhile. */
  savingRef?: RefObject<boolean>;
}

interface QuestionEditFormProps extends QuestionEditPanelProps {
  /** Each picture key's `[image N]` number when the modal opened. */
  openNumbers: ReadonlyMap<string, number>;
  /** The pictures and videos the question keeps so far (removals applied). */
  keptMedia: QuestionMedia[];
  /** Drops one kept picture or video by key. */
  onRemoveKept: (key: string) => void;
  /** The question with its texts exactly as stored (links, not markers). */
  storedQuestion: Question;
}

/** One row of the options editor. `id` absent means a genuinely new option (Step 27 / D53). */
export interface OptionDraft {
  id?: string;
  text: string;
  isCorrect: boolean;
}

/**
 * Stable string of a question's persisted option ids. It changes when a
 * successful save mints an id for a newly added option (or drops one), which
 * is how `QuestionEditPanel` knows to re-derive its option rows from the
 * refreshed props — otherwise it would keep the pre-save, id-less row, mint a
 * new id for it on every later save, and detach a student's recorded pick.
 * @param question - The question to derive a key from.
 * @returns The question's id joined with its options' ids, in order.
 */
function questionOptionsKey(question: Question): string {
  return isMcQuestion(question)
    ? `${question.id}:${question.options.map((o) => o.id).join(",")}`
    : question.id;
}

/**
 * A question's stored options, or none for a non-MC question.
 * @param question - Any question.
 * @returns The options with their ids.
 */
function optionsOf(question: Question): { id: string; text: string }[] {
  return isMcQuestion(question) ? question.options : [];
}

/**
 * The options editor's starting rows for a question: its stored options with
 * their ids, or none for a non-MC question.
 * @param question - The question whose options seed the editor.
 * @returns One draft row per stored option, in order.
 */
function optionDraftsOf(question: Question): OptionDraft[] {
  return isMcQuestion(question)
    ? question.options.map((o) => ({
        id: o.id,
        text: o.text,
        isCorrect: o.isCorrect,
      }))
    : [];
}

/**
 * D69: true when the editor rows still match the stored options exactly.
 * A keyless MC question (D32/D44) is only editable while an unrelated save
 * leaves `options` out of the payload — the service re-runs the answer-key
 * check whenever the field is supplied, so sending untouched rows would make
 * the "Needs an answer key" badge point at a question nothing can save.
 * Order is part of the comparison: reordering options is a real change.
 */
function optionsUnchanged(
  rows: OptionDraft[],
  stored: { id: string; text: string; isCorrect: boolean }[],
): boolean {
  return (
    rows.length === stored.length &&
    rows.every(
      (row, i) =>
        row.id === stored[i].id &&
        row.text === stored[i].text &&
        row.isCorrect === stored[i].isCorrect,
    )
  );
}

/** Severity wording shown when the options field is among the changed ones — the D29 hazard this step names plainly. */
const OPTIONS_CHANGED_LABEL =
  "the answer options — students who already answered will show as having chosen nothing";

/** Severity wording for a type switch (Step 28 / D46) — a blanket statement, since no saved answer survives it. */
const TYPE_CHANGED_LABEL =
  "the question type — this invalidates every answer already given for it";

/** Wording for a grading-rule-only change: names that the rule, not the scoring of past submissions, is what changes. */
const GRADING_STRATEGY_CHANGED_LABEL =
  "the grading rule — applies to future submissions; existing scores stay";

/**
 * Reads the panel's current (uncontrolled) field values from `formData` and
 * names which ones actually differ from `question`'s stored values — the
 * words the D50 confirmation shows. `selectedType`/`currentOptions` are the
 * type switcher's and options editor's live state (Steps 27-28) — neither is
 * a plain uncontrolled input, so they can't be diffed from `formData` the way
 * every other field is. When the type is changing, every other type-specific
 * comparison (reveal mode, model answer, explanation, options) is skipped:
 * D28 wants ONE blanket warning naming that every answer is invalidated,
 * not a pile of now-meaningless per-field diffs against a type that no
 * longer applies. Title/content are unrelated to type, so they still show.
 */
function deriveChangedFieldLabels(
  question: Question,
  formData: FormData,
  selectedType: QuestionType,
  currentOptions: OptionDraft[],
  picturesChanged: boolean,
): string[] {
  const labels: string[] = [];

  if (picturesChanged) {
    labels.push("the pictures and videos");
  }

  const typeChanged = selectedType !== question.type;
  if (typeChanged) {
    labels.push(TYPE_CHANGED_LABEL);
  }

  const title = formData.get("title")?.toString().trim();
  if (title !== undefined && title !== question.title) {
    labels.push("the title");
  }

  const content = formData.get("content")?.toString();
  if (content !== undefined && content !== question.content) {
    labels.push("the question body");
  }

  if (!typeChanged && question.type === "free_text") {
    const rawReveal = formData.get("answerRevealMode")?.toString();
    const reveal = rawReveal === "inherit" ? undefined : rawReveal;
    if (reveal !== question.answerRevealMode) {
      labels.push("how the answer is shown");
    }

    const referenceAnswer =
      formData.get("referenceAnswer")?.toString().trim() || undefined;
    if (referenceAnswer !== question.referenceAnswer) {
      labels.push("the model answer");
    }
  }

  if (
    !typeChanged &&
    (question.type === "free_text" || isMcQuestion(question))
  ) {
    const explanation =
      formData.get("explanation")?.toString().trim() || undefined;
    if (explanation !== question.explanation) {
      labels.push("the explanation");
    }
  }

  if (!typeChanged && isMcQuestion(question)) {
    const before = question.options.map((o) => ({
      id: o.id,
      text: o.text,
      isCorrect: o.isCorrect,
    }));
    const after = currentOptions.map((o) => ({
      id: o.id ?? null,
      text: o.text,
      isCorrect: o.isCorrect,
    }));
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      labels.push(OPTIONS_CHANGED_LABEL);
    }
  }

  if (!typeChanged && question.type === "multi_select") {
    const mcGradingStrategy = formData.get("mcGradingStrategy")?.toString();
    if (
      mcGradingStrategy !== undefined &&
      mcGradingStrategy !== question.mcGradingStrategy
    ) {
      labels.push(GRADING_STRATEGY_CHANGED_LABEL);
    }
  }

  return labels;
}

/**
 * True when saving would change which options are correct or how a multiple
 * choice question is scored, so already-given scores may no longer match.
 * Text edits, reorders and new incorrect options leave scores valid.
 * @param question - The question as stored.
 * @param selectedType - The type chosen in the editor.
 * @param currentOptions - The editor's option rows.
 * @param formData - The form's current values, for the grading rule.
 * @returns Whether the answer key or its grading rule changed.
 */
export function choiceKeyChanged(
  question: Question,
  selectedType: QuestionType,
  currentOptions: OptionDraft[],
  formData: FormData,
): boolean {
  if (!isMcQuestion(question) || !isMcQuestionType(selectedType)) return false;
  if (selectedType !== question.type) return true;

  // A new option has no id yet, so a correct one never matches a stored id
  const correctNow = currentOptions
    .map((o, i) => (o.isCorrect ? (o.id ?? `new-${i}`) : null))
    .filter((id) => id !== null)
    .sort();
  const correctBefore = question.options
    .filter((o) => o.isCorrect)
    .map((o) => o.id)
    .sort();
  if (JSON.stringify(correctNow) !== JSON.stringify(correctBefore)) return true;

  return (
    selectedType === "multi_select" &&
    formData.get("mcGradingStrategy")?.toString() !== question.mcGradingStrategy
  );
}

/**
 * Edit form for one question, hosted in the Edit modal (`QuestionEditButton`).
 * Title/content are always editable (Step 26 — no question type is
 * exempt). The reveal-mode override and model answer render only for
 * free_text questions (D8); explanation is a column shared by MC and
 * free_text, so both branches get it. Grows with Steps 27-28 (options, type).
 *
 * D29/D50: when at least one student has already answered AND the save
 * would actually change something, Save opens a confirmation naming the
 * specific change instead of submitting directly. The form keeps its normal
 * `action={formAction}` — confirming calls `formRef.current.requestSubmit()`
 * (a real DOM submit, so `useActionState` sees it exactly like a direct
 * click) rather than moving the form itself inside the confirmation, since
 * the confirmation's content is portaled and the form's fields must stay
 * visible in the Edit modal behind it.
 */
function QuestionEditForm({
  question,
  courseId,
  answeredCount,
  isPractice = false,
  mode = "edit",
  onSaved,
  requestClose,
  dirtyCheckRef,
  savingRef,
  keptMedia,
  onRemoveKept,
  openNumbers,
  storedQuestion,
}: QuestionEditFormProps) {
  const { selectedFiles } = useQuestionMediaPickerState();
  const { uploadSelectedFiles } = useQuestionMediaPickerActions();
  const isCreate = mode === "create";
  // A new question has no id to name its fields by
  const reactId = useId();
  const idKey = question.id || reactId;

  // The teacher's live type selection — starts at the question's stored type
  // (Written answer for a new question); switching it reshapes which fields
  // render below.
  const [selectedType, setSelectedType] = useState<QuestionType>(question.type);
  const isFreeText = selectedType === "free_text";
  const isMc = isMcQuestionType(selectedType);

  // The panel may render a field set that doesn't match `question`'s own
  // stored type mid-session (a type switch in progress, not yet saved) — TS
  // narrows `question` by ITS OWN `type`, not `selectedType`, so these reads
  // must be guarded against the union member the field actually lives on.
  const originalReferenceAnswer =
    question.type === "free_text" ? question.referenceAnswer : undefined;
  const originalAnswerRevealMode =
    question.type === "free_text" ? question.answerRevealMode : undefined;
  const originalExplanation =
    question.type === "free_text" || isMcQuestion(question)
      ? question.explanation
      : undefined;
  const originalMcGradingStrategy =
    question.type === "multi_select" ? question.mcGradingStrategy : undefined;

  // Options aren't plain uncontrolled inputs (rows can be added/removed), so
  // they're tracked as component state, prefilled from the stored question,
  // and injected into FormData just before the real action runs.
  const [options, setOptions] = useState<OptionDraft[]>(() =>
    optionDraftsOf(question),
  );

  // A page refresh while the form is open can bring fresh option ids.
  // Re-derive the rows in place rather than remounting, so every other
  // field the teacher typed survives the refresh.
  const optionsKey = questionOptionsKey(question);
  const [syncedOptionsKey, setSyncedOptionsKey] = useState(optionsKey);
  if (syncedOptionsKey !== optionsKey) {
    setSyncedOptionsKey(optionsKey);
    setOptions(optionDraftsOf(question));
  }

  // Kept pictures are only ever removed, so a shorter list means a change
  const picturesChanged =
    keptMedia.length !== question.media.length || selectedFiles.length > 0;

  const [state, formAction, isPending] = useActionState<
    UpdateQuestionState | AddQuestionState | null,
    FormData
  >(async (prevState, formData) => {
    if (savingRef) savingRef.current = true;
    try {
      return await saveQuestion(prevState, formData);
    } finally {
      if (savingRef) savingRef.current = false;
    }
  }, null);

  /** Uploads new files, then sends the one save. */
  async function saveQuestion(
    prevState: UpdateQuestionState | AddQuestionState | null,
    formData: FormData,
  ): Promise<UpdateQuestionState | AddQuestionState> {
    // Omit the field entirely when nothing about the options changed, so the
    // service's answer-key check stays skipped for an unrelated edit (D69).
    // A new question always sends its options.
    const storedOptions = isMcQuestion(question) ? question.options : [];
    if (isMc && (isCreate || !optionsUnchanged(options, storedOptions))) {
      formData.set("options", JSON.stringify(options));
    }
    // New files upload first so the one save below carries the final list
    let uploaded: Awaited<ReturnType<typeof uploadSelectedFiles>> = [];
    if (picturesChanged) {
      try {
        uploaded = await uploadSelectedFiles();
        // A diff, so a picture added meanwhile by another teacher survives
        const keptKeys = new Set(keptMedia.map(({ key }) => key));
        formData.set(
          "media",
          JSON.stringify(
            isCreate
              ? uploaded
              : {
                  removedKeys: storedQuestion.media
                    .map(({ key }) => key)
                    .filter((key) => !keptKeys.has(key)),
                  added: uploaded,
                },
          ),
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Upload failed";
        return {
          success: false,
          message,
          signedOut:
            error instanceof QuestionPictureUploadError && error.signedOut,
        };
      }
    }
    // Typed [image N] markers become links; untouched fields keep their stored text
    const keysByNumber = markerKeysFor(openNumbers, uploaded);
    formData.set(
      "title",
      storedTextIfUnchanged(
        formData.get("title")?.toString() ?? "",
        question.title,
        storedQuestion.title,
        keysByNumber,
      ),
    );
    formData.set(
      "content",
      storedTextIfUnchanged(
        formData.get("content")?.toString() ?? "",
        question.content,
        storedQuestion.content,
        keysByNumber,
      ),
    );
    const optionsField = formData.get("options");
    if (optionsField) {
      const shownById = new Map(
        optionsOf(question).map((o) => [o.id, o.text] as const),
      );
      const storedById = new Map(
        optionsOf(storedQuestion).map((o) => [o.id, o.text] as const),
      );
      formData.set(
        "options",
        JSON.stringify(
          (JSON.parse(optionsField.toString()) as OptionDraft[]).map((o) => ({
            ...o,
            text:
              o.id !== undefined && shownById.has(o.id)
                ? storedTextIfUnchanged(
                    o.text,
                    shownById.get(o.id) as string,
                    storedById.get(o.id) as string,
                    keysByNumber,
                  )
                : markersToLinks(o.text, keysByNumber),
          })),
        ),
      );
    }
    if (isCreate) {
      const created = await catchFailedRequest(
        addQuestionAction,
        "The question may not have been added.",
        "look at the question list before trying again",
      )(prevState, formData);
      if (created.success) onSaved?.(created);
      return created;
    }
    const result = await catchFailedRequest(updateQuestionAction, "Not saved.")(
      prevState,
      formData,
    );
    if (result.success) onSaved?.();
    return result;
  }
  const formRef = useRef<HTMLFormElement>(null);
  // Title and content are uncontrolled, so their typed text is mirrored for the warning
  const [typed, setTyped] = useState({
    title: question.title,
    content: question.content,
  });
  const missingPicture = missingPictureReference(
    { ...typed, options: isMc ? options : [] },
    heldPictureNumbers(
      keptMedia.map((entry) => entry.key),
      openNumbers,
      selectedFiles.filter(({ file }) => !file.type.startsWith("video/"))
        .length,
    ),
  );

  // Lets the modal ask, on a close request, whether anything differs from the stored question.
  useEffect(() => {
    if (!dirtyCheckRef) return;
    dirtyCheckRef.current = () =>
      formRef.current !== null &&
      deriveChangedFieldLabels(
        question,
        new FormData(formRef.current),
        selectedType,
        options,
        picturesChanged,
      ).length > 0;
    return () => {
      dirtyCheckRef.current = null;
    };
  }, [dirtyCheckRef, question, selectedType, options, picturesChanged]);
  const [pendingChangeLabels, setPendingChangeLabels] = useState<
    string[] | null
  >(null);
  // Whether the pending change moves the answer key; only then is a re-mark offered
  const [pendingKeyChanged, setPendingKeyChanged] = useState(false);
  const [remarkTicked, setRemarkTicked] = useState(false);
  const remarkId = useId();
  // Confirming re-submits the same form; this ref tells handleSubmit to let
  // that resubmission through instead of re-opening the dialog.
  const bypassGateRef = useRef(false);

  /**
   * Switching type is an event, not an effect — seeding two blank option
   * rows the moment a non-MC question is switched INTO an MC type is a
   * direct response to that click, not a sync with an external resource.
   */
  function handleTypeSelect(newType: QuestionType) {
    setSelectedType(newType);
    if (isMcQuestionType(newType)) {
      setOptions((prev) =>
        prev.length > 0
          ? prev
          : [
              { text: "", isCorrect: false },
              { text: "", isCorrect: false },
            ],
      );
    }
  }

  const addOption = () =>
    setOptions((prev) => [...prev, { text: "", isCorrect: false }]);

  const removeOption = (idx: number) =>
    setOptions((prev) => prev.filter((_, i) => i !== idx));

  const updateOptionText = (idx: number, text: string) =>
    setOptions((prev) => prev.map((o, i) => (i === idx ? { ...o, text } : o)));

  const toggleOptionCorrect = (idx: number) =>
    setOptions((prev) =>
      prev.map((o, i) =>
        selectedType === "single_select"
          ? { ...o, isCorrect: i === idx }
          : i === idx
            ? { ...o, isCorrect: !o.isCorrect }
            : o,
      ),
    );

  // Both the post-confirm resubmit (below) and the no-confirmation-needed
  // fallthrough go through this — only the dialog-opening branch is a pure
  // gate with no submit of its own.
  const submitAction = submitWithoutReset(formAction);

  /**
   * Gates on the form's actual submit event, not just a Save click — this is
   * also what fires when Enter is pressed inside a lone text field (HTML's
   * implicit submission), which a click-only gate would miss entirely.
   */
  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    if (bypassGateRef.current) {
      bypassGateRef.current = false;
      submitAction(event);
      return;
    }

    const changed = deriveChangedFieldLabels(
      question,
      new FormData(event.currentTarget),
      selectedType,
      options,
      picturesChanged,
    );
    if (answeredCount > 0 && changed.length > 0) {
      event.preventDefault();
      setPendingChangeLabels(changed);
      setPendingKeyChanged(
        !isPractice &&
          choiceKeyChanged(
            question,
            selectedType,
            options,
            new FormData(event.currentTarget),
          ),
      );
      // Each confirm starts unticked, so a re-mark is always a fresh decision
      setRemarkTicked(false);
      return;
    }

    submitAction(event);
  }

  function handleConfirm() {
    setPendingChangeLabels(null);
    bypassGateRef.current = true;
    formRef.current?.requestSubmit();
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      onChange={(event) => {
        const data = new FormData(event.currentTarget);
        setTyped({
          title: data.get("title")?.toString() ?? "",
          content: data.get("content")?.toString() ?? "",
        });
      }}
      className="space-y-3 border-t pt-3"
    >
      {!isCreate && (
        <input type="hidden" name="questionId" value={question.id} />
      )}
      <input type="hidden" name="testId" value={question.testId} />
      <input type="hidden" name="courseId" value={courseId} />
      {/* The confirm dialog is portaled, so its checkbox is not one of the form's controls */}
      {remarkTicked && (
        <input type="hidden" name="remarkChoiceAnswers" value="1" />
      )}

      {answeredCount > 0 && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
          {answeredCount === 1
            ? "1 student has"
            : `${answeredCount} students have`}{" "}
          answered this question. Saving a change asks you to confirm first.
        </p>
      )}

      {/* Locks every field while a save runs, so the saved values match what is on screen. */}
      <fieldset disabled={isPending} className="min-w-0 space-y-3">
        <div className="space-y-1">
          <Label htmlFor={`title-${idKey}`}>Title</Label>
          <Input
            id={`title-${idKey}`}
            name="title"
            type="text"
            required={isCreate}
            defaultValue={question.title}
          />
        </div>

        <div className="space-y-1">
          <Label id={`type-label-${idKey}`}>Question type</Label>
          <RadioGroup
            name="type"
            aria-labelledby={`type-label-${idKey}`}
            className="flex flex-wrap gap-2"
            value={selectedType}
            onValueChange={(value) => handleTypeSelect(value as QuestionType)}
          >
            {TYPE_CHOICES.map((choice) => (
              <div
                key={choice.value}
                className="flex items-center gap-2 rounded-md border px-3 py-1.5"
              >
                <RadioGroupItem
                  value={choice.value}
                  id={`type-${choice.idPart}-${idKey}`}
                />
                <Label htmlFor={`type-${choice.idPart}-${idKey}`}>
                  {QUESTION_TYPE_LABELS[choice.value]}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`content-${idKey}`}>Question text</Label>
          <Textarea
            id={`content-${idKey}`}
            name="content"
            rows={4}
            className="font-mono text-sm"
            defaultValue={question.content}
            aria-describedby={`content-hint-${idKey}`}
          />
          <p
            id={`content-hint-${idKey}`}
            className="text-xs text-muted-foreground"
          >
            {QUESTION_TEXT_HINT}
          </p>
        </div>

        <div className="space-y-2">
          <KeptMediaList
            media={keptMedia}
            numbers={openNumbers}
            onRemove={onRemoveKept}
          />
          <QuestionMediaFileInput
            id={`media-files-${idKey}`}
            label="Pictures and video (up to 3)"
            hint="PNG, JPG, WebP or MP4. Type [image 1] in the text to place a picture."
          />
          <QuestionMediaFileList
            firstNumber={Math.max(0, ...openNumbers.values()) + 1}
          />
          <PictureReferenceWarning
            message={
              missingPicture ? missingPictureMessage(missingPicture) : null
            }
          />
        </div>

        {isFreeText && (
          <OptionalTextField
            id={`reference-answer-${idKey}`}
            name="referenceAnswer"
            label="Model answer"
            placeholder="Write a sample correct answer…"
            defaultValue={originalReferenceAnswer}
          />
        )}

        {isMc && (
          <div className="space-y-3">
            <Label>
              Options{" "}
              <span className="text-xs text-muted-foreground">
                (
                {selectedType === "single_select"
                  ? "pick one correct"
                  : "tick every correct one"}
                )
              </span>
            </Label>

            {options.map((opt, idx) => (
              <div
                key={opt.id ?? `new-${idx}`}
                className="flex items-center gap-2"
              >
                {selectedType === "single_select" ? (
                  <input
                    type="radio"
                    checked={opt.isCorrect}
                    onChange={() => toggleOptionCorrect(idx)}
                    className="shrink-0"
                    aria-label={`Mark option ${idx + 1} correct`}
                  />
                ) : (
                  <input
                    type="checkbox"
                    checked={opt.isCorrect}
                    onChange={() => toggleOptionCorrect(idx)}
                    className="shrink-0"
                    aria-label={`Mark option ${idx + 1} correct`}
                  />
                )}

                <Input
                  id={`option-text-${idKey}-${idx}`}
                  value={opt.text}
                  onChange={(e) => updateOptionText(idx, e.target.value)}
                  placeholder={`Option ${idx + 1}`}
                  aria-label={`Option ${idx + 1}`}
                  className="flex-1 font-mono"
                />

                {options.length > 2 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeOption(idx)}
                    aria-label={`Remove option ${idx + 1}`}
                    className="text-destructive hover:text-destructive px-2"
                  >
                    ✕
                  </Button>
                )}
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addOption}
            >
              + Add option
            </Button>
          </div>
        )}

        {selectedType === "multi_select" && (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Grading</legend>
            <RadioGroup
              name="mcGradingStrategy"
              defaultValue={originalMcGradingStrategy ?? "all_or_nothing"}
            >
              {(["all_or_nothing", "partial"] as const).map((strategy) => (
                <div key={strategy} className="flex items-start gap-2">
                  <RadioGroupItem
                    value={strategy}
                    id={`grading-${strategy.replaceAll("_", "-")}-${idKey}`}
                    aria-describedby={`grading-hint-${strategy}-${idKey}`}
                    className="mt-0.5"
                  />
                  <div>
                    <Label
                      htmlFor={`grading-${strategy.replaceAll("_", "-")}-${idKey}`}
                    >
                      {MC_GRADING_STRATEGY_LABELS[strategy]}
                    </Label>
                    <p
                      id={`grading-hint-${strategy}-${idKey}`}
                      className="text-xs text-muted-foreground"
                    >
                      {MC_GRADING_STRATEGY_HINTS[strategy]}
                    </p>
                  </div>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
        )}

        {(isFreeText || isMc) && (
          <OptionalTextField
            id={`explanation-${idKey}`}
            name="explanation"
            label="Explanation"
            placeholder="Explain what makes a good answer…"
            defaultValue={originalExplanation}
          />
        )}

        {isFreeText && (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">
              {ANSWER_REVEAL_MODE_HEADING}
            </legend>
            <RadioGroup
              name="answerRevealMode"
              defaultValue={originalAnswerRevealMode ?? "inherit"}
              className="flex flex-wrap gap-2"
            >
              {REVEAL_CHOICES.map((choice) => (
                <div
                  key={choice.value}
                  className="flex items-center gap-2 rounded-md border px-3 py-1.5"
                >
                  <RadioGroupItem
                    value={choice.value}
                    id={`reveal-${choice.value}-${idKey}`}
                  />
                  <Label htmlFor={`reveal-${choice.value}-${idKey}`}>
                    {choice.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
        )}

        <div className="flex gap-2">
          <Button type="submit" disabled={isPending} size="sm">
            {isPending ? "Saving..." : "Save"}
          </Button>
          {requestClose && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={requestClose}
            >
              Cancel
            </Button>
          )}
        </div>
      </fieldset>

      {state?.success && (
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

      <AlertDialog
        open={pendingChangeLabels !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingChangeLabels(null);
            // A tick the teacher walked away from must not ride a later save
            setRemarkTicked(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm your change</AlertDialogTitle>
            <AlertDialogDescription>
              You're about to change {pendingChangeLabels?.join(", ")} on a
              question{" "}
              {answeredCount === 1
                ? "1 student has"
                : `${answeredCount} students have`}{" "}
              already answered.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pendingKeyChanged && (
            <div className="flex items-start gap-2">
              <Checkbox
                id={remarkId}
                checked={remarkTicked}
                onCheckedChange={(checked) => setRemarkTicked(checked === true)}
                aria-describedby={`${remarkId}-hint`}
                className="mt-0.5"
              />
              <div>
                <Label htmlFor={remarkId}>
                  Re-mark students' answers with the new key
                </Label>
                <p
                  id={`${remarkId}-hint`}
                  className="text-xs text-muted-foreground"
                >
                  This replaces every student's score on this question.
                </p>
              </div>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={isPending} onClick={handleConfirm}>
              {isPending ? "Saving..." : "Save anyway"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

/**
 * Edit form plus picture controls for one question. Owns the kept-media list
 * so the new-file picker can be capped at what the question has room for.
 * @param props - The question, its answered count and the modal hooks.
 */
export function QuestionEditPanel(props: QuestionEditPanelProps) {
  const [keptMedia, setKeptMedia] = useState<QuestionMedia[]>(
    props.question.media,
  );
  // Fixed at open so a typed [image N] keeps its meaning while pictures change
  const [openNumbers] = useState(() =>
    pictureNumbersByKey(props.question.media),
  );
  const [markerQuestion] = useState(() =>
    mapQuestionTexts(props.question, (text) =>
      linksToMarkers(text, openNumbers),
    ),
  );

  return (
    <QuestionMediaPickerProvider
      maxFiles={MAX_MEDIA_PER_QUESTION - keptMedia.length}
    >
      <QuestionEditForm
        {...props}
        question={markerQuestion}
        storedQuestion={props.question}
        openNumbers={openNumbers}
        keptMedia={keptMedia}
        onRemoveKept={(key) =>
          setKeptMedia((prev) => prev.filter((entry) => entry.key !== key))
        }
      />
    </QuestionMediaPickerProvider>
  );
}

/**
 * New-question form: the edit form over a blank written-answer draft, so a
 * title typed and deleted again counts as untouched.
 * @param props - The test and course the question is added to, plus the modal hooks.
 */
export function QuestionCreatePanel({
  testId,
  ...props
}: { testId: string } & Pick<
  QuestionEditPanelProps,
  "courseId" | "onSaved" | "requestClose" | "dirtyCheckRef" | "savingRef"
>) {
  const [blank] = useState<Question>(() => ({
    id: "",
    testId,
    order: 0,
    type: "free_text",
    title: "",
    content: "",
    createdAt: new Date(),
    weight: 1,
    media: [],
  }));

  return (
    <QuestionEditPanel
      {...props}
      mode="create"
      question={blank}
      answeredCount={0}
    />
  );
}

interface DeleteQuestionButtonProps {
  questionId: string;
  testId: string;
  courseId: string;
  /** Distinct answered-student count for this question (Step 23) — wording depends on it. */
  answeredCount: number;
}

/**
 * Delete control for a question (Step 29 / D37/D47). Rendered unconditionally
 * for every question type in `question-list.tsx`, including `image_answer`.
 * The delete is soft; the confirmation names the real consequence
 * (D33 vs this step's own hazard are NOT the same): a deleted question leaves
 * both halves of `getAverageScore`, so an affected student's overall score
 * CHANGES — it does not reset to zero.
 */
export function DeleteQuestionButton({
  questionId,
  testId,
  courseId,
  answeredCount,
}: DeleteQuestionButtonProps) {
  const [state, formAction, isPending] = useActionState(
    catchFailedRequest(
      deleteQuestionAction,
      "The question may not have been deleted.",
    ),
    null,
  );
  const clearImportResult = useClearImportResult();
  const deleted = state?.success === true;

  // The import result line's count no longer matches the list
  useEffect(() => {
    if (deleted) clearImportResult();
  }, [deleted, clearImportResult]);

  return (
    <>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Delete question"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            Delete
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this question?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the question from the test; it can't be restored.
              {answeredCount > 0 &&
                ` ${
                  answeredCount === 1
                    ? "1 student has"
                    : `${answeredCount} students have`
                } already answered it — deleting it changes their overall score; it does not become zero.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <form action={formAction}>
            <input type="hidden" name="questionId" value={questionId} />
            <input type="hidden" name="testId" value={testId} />
            <input type="hidden" name="courseId" value={courseId} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                type="submit"
                variant="destructive"
                disabled={isPending}
              >
                {isPending ? "Deleting..." : "Delete"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>

      {state?.success && (
        <output className="mt-2 block text-sm text-emerald-600">
          {state.message}
        </output>
      )}
      {state &&
        !state.success &&
        (state.signedOut ? (
          <SignedOutMessage
            inline
            className="mt-2 text-sm"
            message={state.message}
            signInHref="/admin/login"
          />
        ) : (
          <div className="mt-2 text-sm text-destructive" role="alert">
            {state.message}
          </div>
        ))}
    </>
  );
}

/**
 * Edit button for one test question: opens the shared Edit modal around
 * `QuestionEditPanel`.
 * @param props - The question being edited and its answered-student count.
 */
export function QuestionEditButton({
  question,
  courseId,
  answeredCount,
  isPractice,
  open,
  onOpenChange,
  trigger,
}: QuestionEditButtonProps) {
  return (
    <QuestionEditModal
      open={open}
      onOpenChange={onOpenChange}
      trigger={trigger}
    >
      {({ onSaved, requestClose, dirtyCheckRef, savingRef }) => (
        <QuestionEditPanel
          question={question}
          courseId={courseId}
          answeredCount={answeredCount}
          isPractice={isPractice}
          onSaved={onSaved}
          requestClose={requestClose}
          dirtyCheckRef={dirtyCheckRef}
          savingRef={savingRef}
        />
      )}
    </QuestionEditModal>
  );
}

/**
 * Link-styled button for a card with something missing, such as an
 * explanation or an answer key; it opens that question's Edit modal, which has
 * no Edit button of its own here.
 * @param props - The question to edit, its answered-student count, the link's
 * words and whether the missing piece is a warning or an error.
 */
export function AddMissingPartButton({
  question,
  courseId,
  answeredCount,
  isPractice,
  label = "Add explanation",
  tone = MissingPartTone.Warning,
}: AddMissingPartButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="link"
        size="sm"
        className={cn(
          "h-auto p-0",
          tone === MissingPartTone.Destructive
            ? "text-destructive"
            : "text-warning",
        )}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <QuestionEditButton
        question={question}
        courseId={courseId}
        answeredCount={answeredCount}
        isPractice={isPractice}
        open={open}
        onOpenChange={setOpen}
        trigger={null}
      />
    </>
  );
}
