import { expect, test, type Page } from "@playwright/test";

/** Fail the test on any uncaught error in the page (the render loop has no unit tests). */
function watchErrors(page: Page, errors: string[]) {
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
}

test("creates a room, joins it from a second page, and starts a round", async ({ browser }) => {
  const errors: string[] = [];

  const host = await (await browser.newContext()).newPage();
  watchErrors(host, errors);
  await host.goto("/");
  await expect(host.locator("#panel h2")).toHaveText("Catch me if you can");
  await host.fill("#nick", "Host");
  await host.click("#host");
  await expect(host).toHaveURL(/#room=[A-HJKMNP-Z]{6}$/);
  const code = host.url().split("#room=")[1]!;
  await expect(host.locator("#count")).toHaveText("1");

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await guest.goto("/");
  await guest.fill("#nick", "Guest");
  await guest.fill("#code", code.toLowerCase()); // typed by hand, any case
  await guest.click("#join");

  for (const page of [host, guest]) {
    await expect(page.locator("#count")).toHaveText("2");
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
  await host.goto("/");
  await host.fill("#nick", "Host");
  await host.click("#host");
  await expect(host.locator("#count")).toHaveText("1");

  // Map choice lives on the dashboard window (opened by F near the console); show it directly here.
  await host.evaluate(() => (document.getElementById("dashboard")!.style.display = "block"));
  await expect(host.locator("#dashmap option")).toHaveText([/Map 1/, /Map 2/]);
  await host.selectOption("#dashmap", "map2");
  await expect(host.locator("#dashmap")).toHaveValue("map2");

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await guest.goto(host.url());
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
  await page.goto("/");
  await page.fill("#nick", "Remembered");
  await page.selectOption("#hat", "crown");
  // Remembered as soon as it is edited, before Host or Join is pressed.
  await page.reload();
  await expect(page.locator("#nick")).toHaveValue("Remembered");
  await expect(page.locator("#hat")).toHaveValue("crown");
  await page.fill("#code", "ZZZZZZ");
  await page.click("#join");
  await expect(page.locator("#error")).toContainText("No such room");
  await page.fill("#code", "nope");
  await page.click("#join");
  await expect(page.locator("#error")).toContainText("isn't a room code");

  await page.reload();
  await expect(page.locator("#nick")).toHaveValue("Remembered");
  await expect(page.locator("#hat")).toHaveValue("crown");
  expect(errors).toEqual([]);
});

test("Leave room returns to the start menu, hands host on, and the player can rejoin", async ({ browser }) => {
  const errors: string[] = [];
  const host = await (await browser.newContext()).newPage();
  watchErrors(host, errors);
  await host.goto("/?from=test");
  await host.fill("#nick", "Host");
  await host.click("#host");
  await expect(host).toHaveURL(/\?from=test#room=[A-HJKMNP-Z]{6}$/);
  const code = host.url().split("#room=")[1]!;

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await guest.goto("/");
  await guest.fill("#nick", "Guest");
  await guest.fill("#code", code);
  await guest.click("#join");
  await expect(guest.locator("#count")).toHaveText("2");
  await expect(guest.locator("#lobby #start")).toBeHidden();

  await host.click("#gear");
  await host.click('#settingstabs [data-tab="Room"]');
  await host.click("#leave");
  await expect(host.locator("#panel #host")).toBeVisible();
  await expect(host).not.toHaveURL(/room=/);
  await expect(host).toHaveURL(/\?from=test$/); // Leave keeps the rest of the address
  await expect(guest.locator("#count")).toHaveText("1");
  await expect(guest.locator("#list")).not.toContainText("Host");
  await expect(guest.locator("#lobby #start")).toBeVisible(); // host passed to the guest

  // The leaver can join again from the menu.
  await host.fill("#code", code);
  await host.click("#join");
  await expect(host.locator("#count")).toHaveText("2");
  expect(errors).toEqual([]);
});
