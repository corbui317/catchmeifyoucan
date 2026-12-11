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
  await expect(host.locator("#panel h2")).toHaveText("Create a room");
  await host.fill("#nick", "Host");
  await host.click("#go");
  await expect(host).toHaveURL(/#room=/);
  await expect(host.locator("#count")).toHaveText("1");

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await guest.goto(host.url());
  await expect(guest.locator("#panel h2")).toHaveText("Join room");
  await guest.fill("#nick", "Guest");
  await guest.click("#go");

  for (const page of [host, guest]) {
    await expect(page.locator("#count")).toHaveText("2");
    await expect(page.locator("#list")).toContainText("Host");
    await expect(page.locator("#list")).toContainText("Guest");
  }

  // Both stand in the walkable lobby room; the side panel is the slim lobby overlay with host controls.
  await expect(host.locator("#lobby #copy")).toBeVisible();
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
  await host.click("#go");
  await expect(host.locator("#count")).toHaveText("1");

  // Map choice lives on the dashboard window (opened by F near the console); show it directly here.
  await host.evaluate(() => (document.getElementById("dashboard")!.style.display = "block"));
  await expect(host.locator("#dashmap option")).toHaveText([/Map 1/, /Map 2/]);
  await host.selectOption("#dashmap", "map2");
  await expect(host.locator("#dashmap")).toHaveValue("map2");

  const guest = await (await browser.newContext()).newPage();
  watchErrors(guest, errors);
  await guest.goto(host.url());
  await guest.fill("#nick", "Guest");
  await guest.click("#go");
  await expect(guest.locator("#settings")).toContainText("Map 2");

  await host.click("#start");
  for (const page of [host, guest]) {
    await expect(page.locator("#lobby")).toBeHidden();
    await expect(page.locator("#banner")).toHaveText(/CHASER|Run!/);
  }
  expect(errors).toEqual([]);
});
