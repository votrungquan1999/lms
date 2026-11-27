import { expect, type Page } from "@playwright/test";

interface WrittenQuestion {
  title: string;
  content?: string;
  modelAnswer?: string;
}

/**
 * Writes one written-answer question through the Questions tab's New question
 * dialog and waits until its card is on the page.
 */
export async function addWrittenQuestion(
  page: Page,
  { title, content, modelAnswer }: WrittenQuestion,
): Promise<void> {
  await page.getByRole("button", { name: "Add question" }).click();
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
