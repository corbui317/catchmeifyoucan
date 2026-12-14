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

test("keybindings: rebind jump, reload, the new key jumps", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.keyboard.press("KeyQ"); // past the welcome screen
  await expect(page.locator("#panel")).toBeVisible();
  await page.click("#gear");
  await page.click('#settingstabs button[data-tab="Keybindings"]');
  await page.click('[data-slot="jump:0"]');
  await expect(page.locator('[data-slot="jump:0"]')).toHaveText("Press…");
  await page.keyboard.press("Escape"); // cancels, the menu stays open
  await expect(page.locator("#settingsmenu")).toBeVisible();
  await expect(page.locator('[data-slot="jump:0"]')).toHaveText("Space");
  await page.click('[data-slot="jump:0"]');
  await page.keyboard.press("KeyJ");
  await expect(page.locator('[data-slot="jump:0"]')).toHaveText("J");

  await page.reload();
  await page.keyboard.press("KeyQ");
  await expect(page.locator("#panel")).toBeVisible();
  await page.fill("#nick", "Rebinder");
  await page.click("#host");
  await expect(page.locator("#lobby #start")).toBeVisible();
  await page.keyboard.down("Space");
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.documentElement.dataset.jump)).toBe("0");
  await page.keyboard.up("Space");
  await page.keyboard.down("KeyJ");
  await expect(page.locator("html")).toHaveAttribute("data-jump", "1");
  await page.keyboard.up("KeyJ");

  expect(errors).toEqual([]);
});

test("menus: host a game using only the keyboard", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.keyboard.press("ArrowDown"); // any key enters the welcome screen
  await expect(page.locator("#panel")).toBeVisible();
  await expect(page.locator("#welcome")).toHaveCount(0);

  // First arrow press puts the cursor on the first control, the nickname box.
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#nick")).toHaveClass(/nav-focus/);
  await page.keyboard.type("Kay");
  await page.keyboard.press("ArrowDown"); // color dots
  await expect(page.locator("#colors span.nav-focus")).toHaveCount(1);
  await page.keyboard.press("ArrowRight");
  const next = await page.locator("#colors span.nav-focus").getAttribute("data-c");
  await page.keyboard.press("Enter"); // pick the color under the cursor
  await expect(page.locator("#colors span.sel")).toHaveAttribute("data-c", next!);
  await page.keyboard.press("ArrowDown"); // hat drop-down
  await expect(page.locator("#hat")).toHaveClass(/nav-focus/);
  await page.keyboard.press("ArrowRight"); // next hat
  await expect(page.locator("#hat")).not.toHaveValue("none");
  await page.keyboard.press("ArrowDown"); // Host game
  await expect(page.locator("#host")).toHaveClass(/nav-focus/);

  // A wrong code plays the error path: go to the code box and Join with nothing in it.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown"); // Join game
  await page.keyboard.press("Enter");
  await expect(page.locator("#error")).toContainText("isn't a room code");

  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp"); // back to Host game
  await page.keyboard.press("Enter");
  await expect(page.locator("#lobby")).toBeVisible();
  expect(errors).toEqual([]);
});

test("menus: settings reachable by keyboard, Esc backs out", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.keyboard.press("Space");
  await expect(page.locator("#panel")).toBeVisible();
  await expect(page.locator("#welcome")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("#settingsmenu")).toBeVisible();
  await page.keyboard.press("ArrowDown"); // first control: the close button
  await expect(page.locator("#settingsclose")).toHaveClass(/nav-focus/);
  await page.keyboard.press("ArrowDown"); // the tab row
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  await expect(page.locator('#settingsmenu [data-tab="Audio"]')).toHaveClass(/nav-focus/);
  await page.keyboard.press("ArrowDown"); // Master slider
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator('#settingsmenu input[data-audio="master"]')).toHaveValue("0.95");
  await page.keyboard.press("ArrowUp"); // back to the tab row, wherever the slider lines up
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight"); // Controls tab
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-setting="controls.invertY"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#settingsmenu")).toBeHidden();
  expect(errors).toEqual([]);
});
