/**
 * Shared types for the bulk student import flow (preview + confirm).
 * Kept out of the `"use server"` action module so non-function values (enums)
 * can be exported safely.
 */

import { usernameRefusal } from "src/lib/username";

/** A single parsed roster row submitted for preview/import. */
export interface ImportRowInput {
  name: string;
  username: string;
  password: string;
}

/** Why a row will or will not be created on import. */
export enum PreviewStatus {
  Valid = "valid",
  MissingField = "missing-field",
  PasswordTooShort = "password-too-short",
  PasswordBlank = "password-blank",
  InvalidUsername = "invalid-username",
  DupInFile = "dup-in-file",
  AlreadyExists = "already-exists",
}

/** Why a row was not created. */
export type SkipReason = Exclude<PreviewStatus, PreviewStatus.Valid>;

/** Readable label for a row skipped because the username already exists. */
export const ALREADY_EXISTS_LABEL = "Already exists";

/** Points an admin at the way to add a student who already has an account. */
export const ADD_EXISTING_HINT =
  'To add a student who already has an account, use "Add existing student".';

/** Short label for each row status. */
export const STATUS_LABEL: Record<PreviewStatus, string> = {
  [PreviewStatus.Valid]: "Ready",
  [PreviewStatus.MissingField]: "Something is missing",
  [PreviewStatus.PasswordTooShort]: "Password too short",
  [PreviewStatus.PasswordBlank]: "Password is blank",
  [PreviewStatus.InvalidUsername]: "Username not allowed",
  [PreviewStatus.DupInFile]: "Username used twice",
  [PreviewStatus.AlreadyExists]: ALREADY_EXISTS_LABEL,
};

/** What the teacher should change so a skipped row can be created. */
export const SKIP_ADVICE: Record<SkipReason, (username: string) => string> = {
  [PreviewStatus.MissingField]: () =>
    "Fill in the name, username and password for this student in your file.",
  [PreviewStatus.PasswordTooShort]: () =>
    "Give this student a password of at least 8 characters.",
  [PreviewStatus.PasswordBlank]: () =>
    "This password is only spaces. Give this student a real one.",
  [PreviewStatus.InvalidUsername]: usernameRefusal,
  [PreviewStatus.DupInFile]: () =>
    "Another row in your file has this username. Give each student their own.",
  [PreviewStatus.AlreadyExists]: () => ADD_EXISTING_HINT,
};

/** A row's preview classification (password is never echoed back). */
export interface PreviewRow {
  name: string;
  username: string;
  status: PreviewStatus;
}

/** Result of previewing a roster: per-row statuses plus summary counts. */
export interface PreviewState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
  rows?: PreviewRow[];
  summary?: { total: number; valid: number; skipped: number };
}

/** Outcome of attempting to import a single row. */
export enum ImportOutcome {
  Created = "created",
  Skipped = "skipped",
  Failed = "failed",
}

/** Label for each row's result. */
export const OUTCOME_LABEL: Record<ImportOutcome, string> = {
  [ImportOutcome.Created]: "Created",
  [ImportOutcome.Skipped]: "Skipped",
  [ImportOutcome.Failed]: "Not created",
};

/** Per-row result of a bulk import. */
export interface ImportReportRow {
  username: string;
  outcome: ImportOutcome;
  /** Set when the row was skipped. */
  reason?: SkipReason;
}

/** Result of a bulk import: per-row report plus summary counts. */
export interface ImportState {
  success: boolean;
  /** True when the login ended. */
  signedOut?: boolean;
  message: string;
  report?: ImportReportRow[];
  summary?: { created: number; skipped: number; failed: number };
}
