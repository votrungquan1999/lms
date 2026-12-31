import { isSignInUsername } from "src/lib/auth-service";
import { describe, expect, it } from "vitest";
import { parseImportFile } from "../parse-import-file";
import { buildSampleImportFile } from "../sample-import-file";

describe("Feature: Bulk student import — sample file", () => {
  it("gives a file the import accepts, every row ready to create", async () => {
    const result = await parseImportFile(await buildSampleImportFile());

    if (!result.ok) throw new Error(`sample refused: ${result.error}`);
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) {
      expect(row.name).not.toBe("");
      expect(isSignInUsername(row.username)).toBe(true);
      expect(row.password.length).toBeGreaterThanOrEqual(8);
    }
  });
});
