/**
 * Client-side parser for bulk-student-import roster files (`.csv` / `.xlsx`).
 *
 * Parses a selected file into trimmed `{ name, username, password }` rows, skipping
 * fully-empty rows. Returns a typed discriminated-union result so the UI can surface a
 * specific format error rather than throwing. `xlsx` (SheetJS) is lazy-imported so it stays
 * out of the server bundle and the initial client bundle.
 */

import { foldText } from "src/lib/search-text";
import type { WorkBook } from "xlsx";

/** A parsed roster row (all fields trimmed strings). */
export interface ImportRow {
  name: string;
  username: string;
  password: string;
}

/** The successful or failed outcome of parsing a roster file. */
export type ParseImportResult =
  | { ok: true; rows: ImportRow[] }
  | { ok: false; error: ParseImportErrorKind };

/** Why a roster file could not be turned into rows. */
export enum ParseImportErrorKind {
  Unreadable = "unreadable",
  MissingHeader = "missing-header",
  NoRows = "no-rows",
  TooManyRows = "too-many-rows",
}

/**
 * The first-row titles accepted for each column, in English and Vietnamese.
 * Written as `headerKey` leaves them: lowercase, no accents, no spaces.
 */
const HEADERS = {
  fullName: [
    "name",
    "fullname",
    "studentname",
    "hovaten",
    "hoten",
    "hovatenhocsinh",
    "hotenhocsinh",
    "tenhocsinh",
  ],
  familyName: ["hovatendem", "hotendem", "hovatenlot", "hodem", "holot", "ho"],
  givenName: ["ten"],
  username: [
    "username",
    "tendangnhap",
    "tentaikhoan",
    "taikhoan",
    "tennguoidung",
  ],
  password: ["password", "matkhau"],
};

/** Maximum number of data rows accepted per upload (bounds latency on the M0 tier). */
const MAX_ROWS = 200;

/**
 * Parses a roster `File` into trimmed student rows or a typed format error.
 * @param file - The selected `.csv` or `.xlsx` file.
 * @returns A discriminated-union result: rows on success, or an error kind.
 */
export async function parseImportFile(file: File): Promise<ParseImportResult> {
  const XLSX = await import("xlsx");
  let workbook: WorkBook;
  try {
    workbook = readWorkbook(XLSX, await file.arrayBuffer());
  } catch {
    // The library throws on a damaged or password-protected file.
    return { ok: false, error: ParseImportErrorKind.Unreadable };
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) {
    return { ok: false, error: ParseImportErrorKind.Unreadable };
  }

  const matrix = XLSX.utils.sheet_to_json<string[]>(sheet, {
    header: 1,
    blankrows: false,
    raw: false,
  });

  const columns = findColumns(matrix[0] ?? []);
  if (!columns) {
    return { ok: false, error: ParseImportErrorKind.MissingHeader };
  }

  const rows: ImportRow[] = [];
  for (const cells of matrix.slice(1)) {
    const cell = (index: number) => (cells[index] ?? "").trim();
    const row: ImportRow = {
      name: columns.name.map(cell).filter(Boolean).join(" "),
      username: cell(columns.username),
      password: cell(columns.password),
    };
    if (row.name === "" && row.username === "" && row.password === "") {
      continue;
    }
    rows.push(row);
  }

  if (rows.length === 0) {
    return { ok: false, error: ParseImportErrorKind.NoRows };
  }

  if (rows.length > MAX_ROWS) {
    return { ok: false, error: ParseImportErrorKind.TooManyRows };
  }

  return { ok: true, rows };
}

/**
 * Reads the file's cells. Text files are decoded here because the library reads
 * a UTF-8 file without a byte order mark as Latin-1, which breaks every accent.
 */
function readWorkbook(
  XLSX: typeof import("xlsx"),
  buffer: ArrayBuffer,
): WorkBook {
  // `raw` keeps CSV cells as typed; a password like 12/05/2010 is not a date.
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return XLSX.read(text, { type: "string", raw: true });
  } catch {
    return XLSX.read(buffer, { type: "array", raw: true });
  }
}

/** A column title without case, accents, spaces or punctuation. */
function headerKey(cell: string | undefined): string {
  return foldText(cell ?? "").replace(/[^a-z0-9]/g, "");
}

/**
 * Finds the column of each field from the titles in the first row.
 * @param headerRow - The first row of the sheet.
 * @returns The column indexes, or null when one is missing. `name` holds two
 *   when the family name and given name have a column each.
 */
function findColumns(
  headerRow: string[],
): { name: number[]; username: number; password: number } | null {
  const keys = Array.from(headerRow, headerKey);
  const find = (titles: string[]) =>
    keys.findIndex((key) => titles.includes(key));

  const fullName = find(HEADERS.fullName);
  const givenName = find(HEADERS.givenName);
  const name =
    fullName === -1 ? [find(HEADERS.familyName), givenName] : [fullName];
  const username = find(HEADERS.username);
  const password = find(HEADERS.password);

  const hasName = fullName !== -1 || givenName !== -1;
  if (!hasName || username === -1 || password === -1) return null;
  return { name: name.filter((index) => index !== -1), username, password };
}
