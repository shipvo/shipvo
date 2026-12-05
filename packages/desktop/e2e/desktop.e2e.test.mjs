// Real-browser tests: the simulated desktop (host + frame) and a small app, in headless Chromium,
// on each of the three skins. Run with: pnpm --filter @shipvo/desktop test:e2e
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

let browser, srv;
beforeAll(async () => { srv = await startServer(); browser = await chromium.launch(); });
afterAll(async () => { await browser?.close(); await new Promise((ok) => srv?.server.close(ok)); });

async function open(os, dark = false) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${srv.url}/?os=${os}${dark ? "&dark=1" : ""}`);
  await page.waitForFunction(() => globalThis.__ready === true);
  const app = page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
  await app.locator("#platform").waitFor();
  return { page, app, errors };
}
const part = (page, name) => page.locator(`[data-part="${name}"]`);

for (const [os, platform] of [["windows", "win32"], ["mac", "darwin"], ["linux", "linux"]]) {
  describe(`${os} skin`, () => {
    test("the app loads in a window and sees the simulated platform", async () => {
      const { page, app, errors } = await open(os);
      await expect.poll(() => app.locator("#platform").textContent()).toBe(`Running on ${platform}`);
      expect(await part(page, "desktop").getAttribute("data-os")).toBe(os);
      expect(await part(page, "window").count()).toBe(1);
      expect(await part(page, os === "mac" ? "dock" : "taskbar").count()).toBe(1);
      expect(errors).toEqual([]);
      await page.close();
    });

    test("window buttons sit on the platform's side and work", async () => {
      const { page } = await open(os);
      const win = part(page, "window").first();
      const box = await win.boundingBox();
      const close = win.locator('[data-part="window-button"][data-action="close"]');
      const cb = await close.boundingBox();
      const onLeft = cb.x - box.x < box.width / 2;
      expect(onLeft).toBe(os === "mac");
      await win.locator('[data-part="window-button"][data-action="maximize"]').click();
      expect(await win.getAttribute("data-maximized")).toBe("true");
      await close.click();
      expect(await part(page, "window").count()).toBe(0);
      await page.close();
    });

    test("the menu is where the platform puts it, and an item runs the app's handler", async () => {
      const { page, app } = await open(os);
      const bar = os === "mac" ? part(page, "menu-bar") : part(page, "window-menu");
      await bar.getByRole("menuitem", { name: "Edit" }).or(bar.getByText("Edit", { exact: true })).first().click();
      await part(page, "menu").getByText("Clear", { exact: true }).click();
      await expect.poll(() => app.locator("#status").textContent()).toBe("Cleared");
      expect(await app.locator("#text").inputValue()).toBe("");
      await page.close();
    });

    test("save dialog writes a file the open dialog can read back", async () => {
      const { page, app } = await open(os);
      await app.locator("#text").fill("Buy fish hooks");
      await app.locator("#save").click();
      const dlg = page.locator('[data-part="dialog"][data-kind="save"]');
      await dlg.waitFor();
      await dlg.locator(".sd-button-primary").click();
      await expect.poll(() => app.locator("#status").textContent()).toMatch(/^Saved .*note\.txt$/);
      const saved = (await app.locator("#status").textContent()).slice("Saved ".length);
      expect(saved.includes(os === "windows" ? "\\" : "/")).toBe(true);
      expect(saved.startsWith(os === "windows" ? "C:\\Users\\" : os === "mac" ? "/Users/" : "/home/")).toBe(true);

      await app.locator("#text").fill("");
      await app.locator("#open").click();
      const od = page.locator('[data-part="dialog"][data-kind="open"]');
      await od.waitFor();
      await od.locator('.sd-file-row[data-name="note.txt"]').click();
      await od.locator(".sd-button-primary").click();
      await expect.poll(() => app.locator("#text").inputValue()).toBe("Buy fish hooks");
      await page.close();
    });

    test("message box returns the button the user pressed", async () => {
      const { page, app } = await open(os);
      await app.locator("#ask").click();
      const dlg = page.locator('[data-part="dialog"][data-kind="message"]');
      await dlg.waitFor();
      await dlg.getByRole("button", { name: "Cancel" }).click();
      await expect.poll(() => app.locator("#status").textContent()).toBe("Kept");
      await app.locator("#ask").click();
      await dlg.getByRole("button", { name: "Delete" }).click();
      await expect.poll(() => app.locator("#status").textContent()).toBe("Deleted");
      await page.close();
    });

    test("a notification shows as a toast and is logged as simulated", async () => {
      const { page, app } = await open(os);
      await app.locator("#notify").click();
      await part(page, "toast").first().waitFor();
      expect(await part(page, "toast").first().textContent()).toContain("Reminder");
      const log = await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log());
      expect(log.some((e) => e.kind.startsWith("notification."))).toBe(true);
      expect(log.every((e) => e.simulated === true)).toBe(true);
      await page.close();
    });

    test("the save shortcut uses the platform's modifier", async () => {
      const { page, app } = await open(os);
      await app.locator("#text").click();
      await page.keyboard.press(os === "mac" ? "Meta+s" : "Control+s");
      await page.locator('[data-part="dialog"][data-kind="save"]').waitFor();
      await page.close();
    });
  });
}

test("switching the OS re-skins the desktop without reloading the app", async () => {
  const { page, app } = await open("windows");
  await app.locator("#text").fill("keep me");
  await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.set({ os: "mac" }));
  expect(await part(page, "desktop").getAttribute("data-os")).toBe("mac");
  expect(await part(page, "dock").count()).toBe(1);
  expect(await app.locator("#text").inputValue()).toBe("keep me");
  await page.close();
});

test("dark mode changes what is drawn", async () => {
  const light = await open("linux"), dark = await open("linux", true);
  const bg = (p) => p.page.evaluate(() => getComputedStyle(document.querySelector('[data-part="window"]')).backgroundColor);
  expect(await bg(light)).not.toBe(await bg(dark));
  await light.page.close(); await dark.page.close();
});
