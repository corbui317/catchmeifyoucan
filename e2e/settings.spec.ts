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

test("settings: FOV, quality and interface options apply and survive a reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.keyboard.press("Space"); // past the welcome screen
  await expect(page.locator("#panel")).toBeVisible();
  await page.click("#gear");
  await page.click('#settingsmenu [data-tab="Video"]');
  await page.locator('[data-setting="video.fov"]').fill("90");
  await page.locator('[data-setting="video.quality"]').selectOption("low");
  await page.locator('[data-setting="video.showFps"]').check();
  await expect(page.locator("#fps")).toBeVisible();
  await page.click('#settingsmenu [data-tab="Interface"]');
  await page.locator('[data-setting="interface.hideChat"]').check();
  await expect(page.locator("#chat")).toBeHidden();
  await page.click('#settingsmenu [data-tab="Controls"]');
  await page.locator('[data-setting="controls.invertY"]').check();

  await page.reload();
  await page.keyboard.press("Space");
  await expect(page.locator("#panel")).toBeVisible();
  await page.click("#gear");
  await page.click('#settingsmenu [data-tab="Video"]');
  await expect(page.locator('[data-setting="video.fov"]')).toHaveValue("90");
  await expect(page.locator('[data-setting="video.quality"]')).toHaveValue("low");
  await expect(page.locator('[data-setting="video.showFps"]')).toBeChecked();
  await expect(page.locator("#fps")).toBeVisible();
  await page.click('#settingsmenu [data-tab="Interface"]');
  await expect(page.locator('[data-setting="interface.hideChat"]')).toBeChecked();
  await page.click('#settingsmenu [data-tab="Controls"]');
  await expect(page.locator('[data-setting="controls.invertY"]')).toBeChecked();
  expect(errors).toEqual([]);
});
