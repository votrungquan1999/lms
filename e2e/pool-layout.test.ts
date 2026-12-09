import { expect, test } from "@playwright/test";
import {
  expectNoPageOverflow,
  insertPool,
  insertPoolQuestion,
  withDb,
} from "./seed";

test.describe("Pool layout", () => {
  test("an unbroken pool name or description never forces the page to scroll sideways", async ({
    page,
  }) => {
    // No hyphens: browsers treat "-" as a soft break point even without a
    // wrap utility, so a hyphenated string would not reproduce the overflow.
    const unbrokenName = `[layout] averylongunbrokenpoolnamethatshouldwrapinsteadofoverflowingthepage1234567890@example.com`;
    // ~190 characters: wider than the content column even at the description's small size.
    const unbrokenDescription = "averylongunbrokenpooldescription".repeat(6);
    const poolId = await withDb((db) =>
      insertPool(db, { name: unbrokenName, description: unbrokenDescription }),
    );

    await page.goto(`/admin/pools/${poolId}`);
    await expect(
      page.getByRole("heading", { name: unbrokenName }),
    ).toBeVisible();
    await expect(page.getByText(unbrokenDescription)).toBeVisible();

    await expectNoPageOverflow(page);
  });

  test("the Add Question success message sits below the form as a full-width line, not beside it", async ({
    page,
  }) => {
    const poolId = await withDb(async (db) => insertPool(db));

    await page.goto(`/admin/pools/${poolId}`);
    const formPanel = page
      .locator("form")
      .filter({ has: page.getByLabel("Question Title") });
    const widthBefore = (await formPanel.boundingBox())?.width;

    await page.getByLabel("Question Title").fill("[layout] Q1");
    await page.getByRole("button", { name: "Add Question" }).click();

    const banner = page.getByRole("status");
    await expect(banner).toBeVisible();
    // The saved question moves the add form's promised number, the count and the strip on by one
    await expect(
      page.getByText("It becomes Question 2 in [layout] Pool."),
    ).toBeVisible();
    await expect(page.getByText("1 question", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Question outline" }),
    ).toContainText("No model answer 1");
    // Row and banner boxes are both read here, after the click's own
    // auto-scroll has settled — comparing a pre-scroll box against a
    // post-scroll one would compare two different coordinate systems.
    const widthAfter = (await formPanel.boundingBox())?.width;
    const rowBox = await formPanel.locator("xpath=../..").boundingBox();
    const bannerBox = await banner.boundingBox();

    // The form panel's own width never changes because a message showing...
    expect(
      Math.abs((widthAfter ?? 0) - (widthBefore ?? 0)),
    ).toBeLessThanOrEqual(1);
    // ...and the banner renders below the sidebar+form row, as wide as it,
    // not as a full-height column squeezed in beside it.
    expect(bannerBox?.y).toBeGreaterThanOrEqual(
      (rowBox?.y ?? 0) + (rowBox?.height ?? 0) - 1,
    );
    expect(bannerBox?.width).toBeGreaterThanOrEqual((rowBox?.width ?? 0) - 1);
  });

  test("a box in the pool's question strip jumps to its question, and the pinned row says Back to top", async ({
    page,
  }) => {
    // Given a pool of 14 questions: 3 with no model answer, the rest complete
    const poolName = "[layout] Strip pool";
    const poolId = await withDb(async (db) => {
      const id = await insertPool(db, { name: poolName });
      for (let order = 1; order <= 14; order++) {
        await insertPoolQuestion(db, id, {
          title: `[layout] Strip Q${order}`,
          content: "A prompt long enough to take some room on the page.",
          order,
          ...(order <= 3
            ? {}
            : { referenceAnswer: "A model answer.", explanation: "Because." }),
        });
      }
      return id;
    });

    // When the teacher opens the pool on a short window
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto(`/admin/pools/${poolId}`);
    const outline = page.getByRole("region", { name: "Question outline" });
    await expect(outline).toContainText("No model answer 3");
    await expect(outline).toContainText("Ready 11");

    // And clicks box 12
    await outline.getByRole("link", { name: /^Question 12,/ }).click();

    // Then that question's card is in view and its box is the current one
    await expect(page.locator("#question-12")).toBeInViewport();
    await expect(
      outline.getByRole("link", { name: /^Question 12, .*, in view$/ }),
    ).toHaveAttribute("aria-current", "location");

    // And the pinned row names the pool and takes the teacher back to the top
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, -200);
    await expect(outline.getByText(poolName)).toBeVisible();
    await outline.getByRole("link", { name: "Back to top" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: poolName }),
    ).toBeInViewport();
  });
});
