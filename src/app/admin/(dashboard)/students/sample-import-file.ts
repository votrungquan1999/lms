/** The name the sample roster is saved under. */
export const SAMPLE_FILE_NAME = "student-import-sample.xlsx";

/**
 * Builds the Excel file a teacher can fill in with their class. Excel rather
 * than CSV: a Vietnamese Excel opens a comma-separated file in one column.
 */
export async function buildSampleImportFile(): Promise<File> {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Name", "Username", "Password"],
    ["Nguyễn Phương Thảo", "phuongthao", "change-me-1"],
    ["Trần Đức Anh", "ducanh", "change-me-2"],
  ]);
  sheet["!cols"] = [{ wch: 28 }, { wch: 20 }, { wch: 20 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Students");
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return new File([bytes], SAMPLE_FILE_NAME);
}
