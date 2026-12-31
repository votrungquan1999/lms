/**
 * Shared types for the bulk student import flow (preview + confirm).
 * Kept out of the `"use server"` action module so non-function values (enums)
 * can be exported safely.
 */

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
