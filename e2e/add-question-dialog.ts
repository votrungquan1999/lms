import { expect, type Page } from "@playwright/test";
import { hydrated } from "./hydrated";

interface WrittenQuestion {
  title: string;
  content?: string;
  modelAnswer?: string;
}

/** Opens the Questions tab's "Add question" menu and picks one of its items. */
export async function chooseAddQuestionItem(
  page: Page,
  item:
    | "Write one"
    | "Import with AI"
    | "From question bank"
    | "Import a JSON file",
): Promise<void> {
  const trigger = page.getByRole("button", { name: "Add question" });
  await hydrated(trigger);
  await trigger.click();
  await page
    .getByRole("menu")
    .getByRole("menuitem", { name: new RegExp(`^${item}`) })
    .click();
}

/**
 * Writes one written-answer question through the Questions tab's New question
 * dialog and waits until its card is on the page.
 */
export async function addWrittenQuestion(
  page: Page,
  { title, content, modelAnswer }: WrittenQuestion,
): Promise<void> {
  await chooseAddQuestionItem(page, "Write one");
  const dialog = page.getByRole("dialog", { name: "New question" });
  await dialog.getByLabel("Title", { exact: true }).fill(title);
  if (content)
    await dialog.getByLabel("Question text (Markdown)").fill(content);
  if (modelAnswer) await dialog.getByLabel("Model answer").fill(modelAnswer);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 10000 });
  await expect(
    page.getByText(new RegExp(`^Question \\d+: ${title}$`)),
  ).toBeVisible({
    timeout: 10000,
  });
}
