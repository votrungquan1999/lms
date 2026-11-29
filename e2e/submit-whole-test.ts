import { expect, type Locator, type Page } from "@playwright/test";

/** Tailwind's md breakpoint: below it the bar shows "Questions" instead of "Submit test". */
const PHONE_MAX_WIDTH = 768;

export function isPhone(page: Page) {
  const width = page.viewportSize()?.width ?? PHONE_MAX_WIDTH;
  return width < PHONE_MAX_WIDTH;
}

/**
 * The pinned bar's control that leads to the submit check: "Questions" on a
 * phone, "Submit test" on a computer.
 * @param page - The student's test page.
 */
export function submitEntryPoint(page: Page): Locator {
  return isPhone(page)
    ? page
        .getByRole("navigation", { name: "Question navigator" })
        .getByRole("button", { name: "Questions" })
    : page.getByRole("button", { name: "Submit test", exact: true });
}

/**
 * Opens the submit check without confirming it. On a phone "Submit test" lives
 * in the Questions sheet, which closes as the check opens.
 * @param page - The student's test page, with answers already saved.
 * @returns The check dialog.
 */
export async function openSubmitCheck(page: Page): Promise<Locator> {
  await submitEntryPoint(page).click();
  if (isPhone(page)) {
    await page
      .getByRole("dialog", { name: "Questions" })
      .getByRole("button", { name: "Submit test" })
      .click();
  }
  const check = page.getByRole("alertdialog");
  await expect(check).toBeVisible();
  return check;
}

/**
 * Hands in the whole test from the page's pinned bar: opens the submit check
 * and confirms inside it. The bar and the check each have a "Submit test"
 * button, so the second one is looked up inside the dialog.
 * @param page - The student's test page, with answers already saved.
 */
export async function submitWholeTest(page: Page) {
  const check = await openSubmitCheck(page);
  await expect(
    check.getByRole("heading", { name: /^Submit test/ }),
  ).toBeVisible();
  await check.getByRole("button", { name: "Submit test", exact: true }).click();
}
