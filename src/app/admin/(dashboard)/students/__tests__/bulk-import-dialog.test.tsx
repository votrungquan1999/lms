// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADD_EXISTING_HINT,
  ALREADY_EXISTS_LABEL,
  ImportOutcome,
  PreviewStatus,
} from "../bulk-import.types";
import {
  bulkImportStudentsAction,
  previewImportAction,
} from "../bulk-import-actions";
import { BulkImportDialog } from "../bulk-import-dialog";
import { ParseImportErrorKind, parseImportFile } from "../parse-import-file";

vi.mock("../parse-import-file", () => ({
  parseImportFile: vi.fn(),
  ParseImportErrorKind: {
    Unreadable: "unreadable",
    MissingHeader: "missing-header",
    NoRows: "no-rows",
    TooManyRows: "too-many-rows",
  },
}));
vi.mock("../bulk-import-actions", () => ({
  previewImportAction: vi.fn(),
  bulkImportStudentsAction: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
});

const courses = [{ id: "c1", title: "Math 101" }];

const parsedRows = [
  { name: "Alice", username: "alice", password: "secret123" },
  { name: "Taker", username: "taken", password: "secret123" },
];

function makeFile(): File {
  return new File(["name,username,password\n"], "roster.csv", {
    type: "text/csv",
  });
}

describe("Feature: Bulk import — teacher onboards a class via the Students page", () => {
  it("walks upload → preview → course-picker → confirm → report", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: true,
      rows: parsedRows,
    });
    vi.mocked(previewImportAction).mockResolvedValue({
      success: true,
      message: "Preview ready",
      rows: [
        { name: "Alice", username: "alice", status: PreviewStatus.Valid },
        {
          name: "Taker",
          username: "taken",
          status: PreviewStatus.AlreadyExists,
        },
      ],
      summary: { total: 2, valid: 1, skipped: 1 },
    });
    vi.mocked(bulkImportStudentsAction).mockResolvedValue({
      success: true,
      message: "Imported 1 student",
      report: [
        { username: "alice", outcome: ImportOutcome.Created },
        {
          username: "taken",
          outcome: ImportOutcome.Skipped,
          reason: PreviewStatus.AlreadyExists,
        },
      ],
      summary: { created: 1, skipped: 1, failed: 0 },
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);

    // Open the dialog
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    expect(
      screen.getByRole("heading", { name: "Import students from file" }),
    ).toBeInTheDocument();
    const description =
      "Upload a CSV or Excel file to create many students at once.";
    expect(screen.getByText(description)).toBeInTheDocument();

    // Upload a file → parse + preview run
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());

    // Preview rows appear with their statuses
    expect(await screen.findByText("@alice")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText(ALREADY_EXISTS_LABEL)).toBeInTheDocument();
    expect(screen.getByText(ADD_EXISTING_HINT)).toBeInTheDocument();

    // Pick the course to enroll into
    await user.click(screen.getByLabelText(/math 101/i));

    // Confirm import (button enabled because there is 1 valid row)
    const importButton = screen.getByRole("button", { name: /^import 1 /i });
    expect(importButton).toBeEnabled();
    await user.click(importButton);

    // The import action was called with parsed rows, the selected course and
    // the school the dialog was opened in
    expect(bulkImportStudentsAction).toHaveBeenCalledWith(
      parsedRows,
      ["c1"],
      "school-1",
    );

    // The per-student report is shown
    expect(await screen.findByText(/imported 1 student/i)).toBeInTheDocument();
    expect(screen.queryByText(description)).not.toBeInTheDocument();
    expect(
      screen.getByText(`Skipped: ${ALREADY_EXISTS_LABEL}`),
    ).toBeInTheDocument();
    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(screen.getByText(ADD_EXISTING_HINT)).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Taker")).toBeInTheDocument();
    expect(screen.getByText("Added to Math 101.")).toBeInTheDocument();
  });

  it("names each student on their own row when two rows share a username", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: true,
      rows: parsedRows,
    });
    vi.mocked(previewImportAction).mockResolvedValue({
      success: true,
      message: "Preview ready",
      rows: [
        { name: "An", username: "an", status: PreviewStatus.Valid },
        { name: "Chi", username: "twin", status: PreviewStatus.DupInFile },
        { name: "Dung", username: "twin", status: PreviewStatus.DupInFile },
      ],
      summary: { total: 3, valid: 1, skipped: 2 },
    });
    const twin = {
      username: "twin",
      outcome: ImportOutcome.Skipped,
      reason: PreviewStatus.DupInFile,
    } as const;
    vi.mocked(bulkImportStudentsAction).mockResolvedValue({
      success: true,
      message: "Imported 1 student",
      report: [{ username: "an", outcome: ImportOutcome.Created }, twin, twin],
      summary: { created: 1, skipped: 2, failed: 0 },
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());
    await user.click(
      await screen.findByRole("button", { name: /^import 1 /i }),
    );

    await screen.findByText(/imported 1 student/i);
    expect(screen.getByText("Chi")).toBeInTheDocument();
    expect(screen.getByText("Dung")).toBeInTheDocument();
  });

  it("does not say students were added to courses when every row already existed at import time", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: true,
      rows: parsedRows,
    });
    vi.mocked(previewImportAction).mockResolvedValue({
      success: true,
      message: "Preview ready",
      rows: [{ name: "Alice", username: "alice", status: PreviewStatus.Valid }],
      summary: { total: 1, valid: 1, skipped: 0 },
    });
    vi.mocked(bulkImportStudentsAction).mockResolvedValue({
      success: true,
      message: "Imported 0 students",
      report: [
        {
          username: "alice",
          outcome: ImportOutcome.Skipped,
          reason: PreviewStatus.AlreadyExists,
        },
      ],
      summary: { created: 0, skipped: 1, failed: 0 },
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());
    await screen.findByText("@alice");
    await user.click(screen.getByLabelText(/math 101/i));
    await user.click(screen.getByRole("button", { name: /^import 1 /i }));

    expect(await screen.findByText(/imported 0 students/i)).toBeInTheDocument();
    expect(screen.queryByText(/added to/i)).not.toBeInTheDocument();
  });

  it("shows a format error and does not preview when the file is unusable", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: false,
      error: ParseImportErrorKind.MissingHeader,
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());

    // A format error is shown and the preview action is never called
    expect(await screen.findByRole("alert")).toHaveTextContent(/column/i);
    expect(previewImportAction).not.toHaveBeenCalled();
  });

  it("shows the signed-out message with a Sign in link on the file picker when the login is lost", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: true,
      rows: parsedRows,
    });
    vi.mocked(previewImportAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to keep going.",
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());

    // The picker stays on screen, so the message and link show there
    expect(
      await screen.findByText(
        "You were signed out. Sign in again to keep going.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });

  it("disables the import button when no row is valid", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: true,
      rows: parsedRows,
    });
    vi.mocked(previewImportAction).mockResolvedValue({
      success: true,
      message: "Preview ready",
      rows: [
        {
          name: "Taker",
          username: "taken",
          status: PreviewStatus.AlreadyExists,
        },
      ],
      summary: { total: 1, valid: 0, skipped: 1 },
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());

    await screen.findByText("@taken");
    expect(screen.getByRole("button", { name: /^import 0 /i })).toBeDisabled();
  });

  it("says in plain words what to change for every kind of row it can't create", async () => {
    const user = userEvent.setup();
    vi.mocked(parseImportFile).mockResolvedValue({
      ok: true,
      rows: parsedRows,
    });
    const skipped = Object.values(PreviewStatus).filter(
      (status) => status !== PreviewStatus.Valid,
    );
    const rows = skipped.map((status) => ({
      name: "Phương Thảo",
      username: "phương thảo",
      status,
    }));
    vi.mocked(previewImportAction).mockResolvedValue({
      success: true,
      message: "Preview ready",
      rows: [
        { name: "An", username: "an", status: PreviewStatus.Valid },
        ...rows,
      ],
      summary: { total: rows.length + 1, valid: 1, skipped: rows.length },
    });
    vi.mocked(bulkImportStudentsAction).mockResolvedValue({
      success: true,
      message: "Imported 0 students",
      report: [
        { username: "an", outcome: ImportOutcome.Failed },
        ...skipped.map((reason) => ({
          username: "phương thảo",
          outcome: ImportOutcome.Skipped,
          reason,
        })),
      ],
      summary: { created: 0, skipped: rows.length, failed: 1 },
    });
    const advice = [
      "Fill in the name, username and password for this student in your file.",
      "Give this student a password of at least 8 characters.",
      "This password is only spaces. Give this student a real one.",
      "Another row in your file has this username. Give each student their own.",
      /no spaces or accents. Try “phuongthao”/,
      ADD_EXISTING_HINT,
    ];

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));
    await user.upload(screen.getByLabelText(/roster file/i), makeFile());

    await screen.findByText("@an");
    for (const line of advice) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
    for (const code of skipped) {
      expect(screen.queryByText(code)).not.toBeInTheDocument();
    }

    await user.click(screen.getByRole("button", { name: /^import 1 /i }));

    expect(await screen.findByText("Not created")).toBeInTheDocument();
    for (const line of advice) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
    for (const code of skipped) {
      expect(screen.queryByText(new RegExp(code))).not.toBeInTheDocument();
    }
  });

  it("names the Vietnamese columns it reads and downloads a sample file", async () => {
    const user = userEvent.setup();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });

    render(<BulkImportDialog courses={courses} schoolId="school-1" />);
    await user.click(screen.getByRole("button", { name: "Import from file" }));

    expect(
      screen.getByText(/họ và tên, tên đăng nhập, mật khẩu/),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Download a sample file" }),
    );
    await waitFor(() => expect(saved).toEqual(["student-import-sample.xlsx"]));
  });
});
