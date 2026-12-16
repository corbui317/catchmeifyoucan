import { expect, test, type Page } from "@playwright/test";

/** Fail the test on any uncaught error in the page (the render loop has no unit tests). */
function watchErrors(page: Page, errors: string[]) {
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
}

/** Open the game and press a key to get past the welcome screen to the start menu. */
async function open(page: Page, url = "/") {
  await page.goto(url);
  await enter(page);
}

/** Press a key on the welcome screen. */
async function enter(page: Page) {
  await page.keyboard.press("Space");
  await expect(page.locator("#panel")).toBeVisible();
}

test("creates a room, joins it from a second page, and starts a round", async ({ browser }) => {
  const errors: string[] = [];

  const host = await (await browser.newContext()).newPage();
  watchErrors(host, errors);
  await open(host, "/");
  await expect(host.locator("#panel h2")).toHaveText("Catch me if you can");
  await host.fill("#nick", "Host");
  await host.click("#host");
  await expect(host).toHaveURL(/#room=[A-HJKMNP-Z]{6}$/);
  const code = host.url().split("#room=")[1]!;
  await expect(host.locator("#title")).toHaveText("Lobby 1/8");

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await open(guest, "/");
  await guest.fill("#nick", "Guest");
  await guest.fill("#code", code.toLowerCase()); // typed by hand, any case
  await guest.click("#join");

  for (const page of [host, guest]) {
    await expect(page.locator("#title")).toHaveText("Lobby 2/8");
    await expect(page.locator("#list")).toContainText("Host");
    await expect(page.locator("#list")).toContainText("Guest");
  }

  // Both stand in the walkable lobby room; the side panel is the slim lobby overlay with host controls.
  await expect(host.locator("#lobby #copy")).toHaveCount(0); // the code and invite live in settings now
  for (const page of [host, guest]) {
    await page.click("#gear");
    await page.click('#settingstabs [data-tab="Room"]');
    await expect(page.locator("#settingsmenu #roomcode")).toHaveText(code);
    await expect(page.locator("#settingsmenu #copy")).toBeVisible();
    await page.click("#settingsclose");
  }
  await expect(host.locator("#lobby #start")).toBeVisible();
  await expect(guest.locator("#lobby #start")).toBeHidden();

  // The host starts a round: both pages leave the lobby and show a role banner.
  await host.click("#start");
  for (const page of [host, guest]) {
    await expect(page.locator("#lobby")).toBeHidden();
    await expect(page.locator("#banner")).toHaveText(/CHASER|Run!/);
  }

  expect(errors).toEqual([]);
});

test("the host picks Map 2 in the lobby and the round starts on it", async ({ browser }) => {
  const errors: string[] = [];
  const host = await (await browser.newContext()).newPage();
  watchErrors(host, errors);
  await open(host, "/");
  await host.fill("#nick", "Host");
  await host.click("#host");
  await expect(host.locator("#title")).toHaveText("Lobby 1/8");

  // Map choice lives on the dashboard window (opened by F near the console); show it directly here.
  await host.evaluate(() => (document.getElementById("dashboard")!.style.display = "block"));
  await expect(host.locator("#dashmap option")).toHaveText([/Map 1/, /Map 2/]);
  await host.selectOption("#dashmap", "map2");
  await expect(host.locator("#dashmap")).toHaveValue("map2");

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await guest.goto(host.url());
  await expect(guest.locator("#welcome")).toBeVisible(); // an invite link shows the welcome screen first
  await enter(guest);
  await expect(guest.locator("#code")).toHaveValue(host.url().split("#room=")[1]!); // invite link prefills the code
  await guest.fill("#nick", "Guest");
  await guest.click("#join");
  await expect(guest.locator("#settings")).toContainText("Map 2");

  await host.click("#start");
  for (const page of [host, guest]) {
    await expect(page.locator("#lobby")).toBeHidden();
    await expect(page.locator("#banner")).toHaveText(/CHASER|Run!/);
  }
  expect(errors).toEqual([]);
});

test("the menu remembers the profile and reports an unknown code", async ({ browser }) => {
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  watchErrors(page, errors);
  await open(page, "/");
  await page.fill("#nick", "Remembered");
  await page.selectOption("#hat", "crown");
  // Remembered as soon as it is edited, before Host or Join is pressed.
  await page.reload();
  await enter(page);
  await expect(page.locator("#nick")).toHaveValue("Remembered");
  await expect(page.locator("#hat")).toHaveValue("crown");
  await page.fill("#code", "ZZZZZZ");
  await page.click("#join");
  await expect(page.locator("#error")).toContainText("No such room");
  await page.fill("#code", "nope");
  await page.click("#join");
  await expect(page.locator("#error")).toContainText("isn't a room code");

  await page.reload();
  await enter(page);
  await expect(page.locator("#nick")).toHaveValue("Remembered");
  await expect(page.locator("#hat")).toHaveValue("crown");
  expect(errors).toEqual([]);
});

test("Leave room returns to the start menu, hands host on, and the player can rejoin", async ({ browser }) => {
  const errors: string[] = [];
  const host = await (await browser.newContext()).newPage();
  watchErrors(host, errors);
  await open(host, "/?from=test");
  await host.fill("#nick", "Host");
  await host.click("#host");
  await expect(host).toHaveURL(/\?from=test#room=[A-HJKMNP-Z]{6}$/);
  const code = host.url().split("#room=")[1]!;

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await open(guest, "/");
  await guest.fill("#nick", "Guest");
  await guest.fill("#code", code);
  await guest.click("#join");
  await expect(guest.locator("#title")).toHaveText("Lobby 2/8");
  await expect(guest.locator("#lobby #start")).toBeHidden();

  await host.click("#gear");
  await host.click('#settingstabs [data-tab="Room"]');
  await host.click("#leave");
  await expect(host.locator("#panel #host")).toBeVisible({ timeout: 20_000 }); // the page reloads
  await expect(host).not.toHaveURL(/room=/);
  await expect(host).toHaveURL(/\?from=test$/); // Leave keeps the rest of the address
  await expect(guest.locator("#title")).toHaveText("Lobby 1/8");
  await expect(guest.locator("#list")).not.toContainText("Host");
  await expect(guest.locator("#lobby #start")).toBeVisible(); // host passed to the guest

  // The leaver can join again from the menu.
  await host.fill("#code", code);
  await host.click("#join");
  await expect(host.locator("#title")).toHaveText("Lobby 2/8");
  expect(errors).toEqual([]);
});

// This one runs with the full motion (flyover, bobbing letters, bounce out).
test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

test("the welcome screen shows first, any key enters, and Leave room skips it", async ({ browser }) => {
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  watchErrors(page, errors);
  await page.goto("/");
  await expect(page.locator("#welcome")).toContainText("Press any button");
  await expect(page.locator("#welcome")).toContainText("Catch Me If You Can");
  await expect(page.locator("#panel")).toBeHidden();
  await page.keyboard.press("KeyQ");
  await expect(page.locator("#panel #host")).toBeVisible();
  await expect(page.locator("#welcome")).toHaveCount(0);

  // Reloading shows the welcome screen again; an invite link keeps the code in the join box.
  await page.goto("/#room=ABCDEF");
  await page.reload(); // a hash-only goto does not load the page again
  await expect(page.locator("#welcome")).toBeVisible();
  await page.mouse.click(100, 100); // a click enters too, without locking the pointer
  await expect(page.locator("#panel")).toBeVisible();
  expect(await page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  await expect(page.locator("#code")).toHaveValue("ABCDEF");

  expect(errors).toEqual([]);
});

});

test("Leave room skips the welcome screen", async ({ browser }) => {
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  watchErrors(page, errors);
  await open(page, "/");
  await page.fill("#nick", "Leaver");
  await page.click("#host");
  await page.click("#gear");
  await page.click('#settingstabs [data-tab="Room"]');
  await page.click("#leave");
  await expect(page.locator("#panel #host")).toBeVisible({ timeout: 20_000 }); // the page reloads
  await expect(page.locator("#welcome")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("lobby panel collapses to a tab by click and by L, and remembers it after a reload", async ({ browser }) => {
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  watchErrors(page, errors);
  await open(page, "/");
  await page.fill("#nick", "Host");
  await page.click("#host");
  await expect(page.locator("#title")).toHaveText("Lobby 1/8");
  await expect(page.locator("#lobby #start")).toBeVisible();
  await expect(page.locator("#lobbytab")).toBeHidden();

  await page.click("#lobbytitle"); // collapse by click
  await expect(page.locator("#lobbytab")).toBeVisible();
  await expect(page.locator("#lobbytab")).toHaveText("◂");
  await expect(page.locator("#lobby #start")).toBeHidden();
  await page.click("#lobbytab"); // and back
  await expect(page.locator("#lobby #start")).toBeVisible();

  await page.keyboard.press("KeyL"); // collapse by key
  await expect(page.locator("#lobbytab")).toBeVisible();
  await page.reload();
  await page.keyboard.press("Space");
  await page.fill("#nick", "Host");
  await page.click("#host");
  await expect(page.locator("#title")).toHaveText("Lobby 1/8");
  await expect(page.locator("#lobbytab")).toBeVisible(); // remembered
  await page.keyboard.press("KeyL");
  await expect(page.locator("#lobby #start")).toBeVisible();
  expect(errors).toEqual([]);
});

test("a gamepad collapses and reopens the lobby panel with the D-pad and A", async ({ browser }) => {
  const errors: string[] = [];
  const context = await browser.newContext();
  // A fake standard gamepad the test presses through window.__pad.
  await context.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { id: "test pad", index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons, timestamp: 0 };
    (window as unknown as { __pad: (i: number, on: boolean) => void }).__pad = (i, on) => {
      buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 };
    };
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  const page = await context.newPage();
  watchErrors(page, errors);
  await open(page, "/");
  await page.fill("#nick", "Host");
  await page.click("#host");
  await expect(page.locator("#title")).toHaveText("Lobby 1/8");
  // Hold a button until its effect shows (the page polls the pad every 50 ms, slower under load), then let go.
  const setPad = (i: number, on: boolean) => page.evaluate(([b, v]) => (window as unknown as { __pad: (i: number, on: boolean) => void }).__pad(b as number, v as boolean), [i, on]);
  const press = async (i: number, effect: () => Promise<void>) => {
    await setPad(i, true);
    await effect();
    await setPad(i, false);
    await page.waitForTimeout(300);
  };
  // D-pad right: the cursor lands on the panel's title row (the only control there with one player).
  await press(15, () => expect(page.locator("#lobbytitle")).toHaveClass(/nav-focus/));
  await press(0, () => expect(page.locator("#lobbytab")).toBeVisible()); // A collapses it
  await expect(page.locator("#lobby #start")).toBeHidden();
  await press(15, () => expect(page.locator("#lobbytab")).toHaveClass(/nav-focus/)); // D-pad again: onto the tab
  await press(0, () => expect(page.locator("#lobby #start")).toBeVisible()); // A reopens
  expect(errors).toEqual([]);
});
