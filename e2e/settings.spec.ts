import { expect, test } from "@playwright/test";

test("settings: open from the start menu, change a slider, keep it after reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.keyboard.press("Space"); // past the welcome screen
  await expect(page.locator("#panel")).toBeVisible();
  await expect(page.locator("#volume")).toHaveCount(0);

  await page.click("#gear");
  await expect(page.locator("#settingsmenu")).toBeVisible();
  await page.locator('#settingsmenu input[data-audio="music"]').fill("0.2");
  await page.locator('#settingsmenu input[data-audio="muteAll"]').check();
  await page.keyboard.press("Escape"); // Esc closes it
  await expect(page.locator("#settingsmenu")).toBeHidden();

  await page.reload();
  await page.keyboard.press("Space");
  await expect(page.locator("#panel")).toBeVisible();
  await page.keyboard.press("Escape"); // and opens it again
  await expect(page.locator("#settingsmenu")).toBeVisible();
  await expect(page.locator('#settingsmenu input[data-audio="music"]')).toHaveValue("0.2");
  await expect(page.locator('#settingsmenu input[data-audio="muteAll"]')).toBeChecked();

  expect(errors).toEqual([]);
});
