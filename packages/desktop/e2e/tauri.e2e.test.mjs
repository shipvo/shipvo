// Real-browser tests: an app written against the Tauri v2 JavaScript API runs on the simulated
// desktop through the stand-ins in src/tauri, on each skin.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

let browser, srv;
beforeAll(async () => { srv = await startServer(); browser = await chromium.launch(); });
afterAll(async () => { await browser?.close(); await new Promise((ok) => srv?.server.close(ok)); });

async function open(os) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${srv.url}/?os=${os}&app=tauri.html`);
  await page.waitForFunction(() => globalThis.__ready === true);
  const app = page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
  await app.locator("#platform").waitFor();
  await expect.poll(() => app.locator("#platform").textContent()).not.toBe("");
  return { page, app, errors };
}
const status = (app) => app.locator("#status").textContent();

for (const [os, name] of [["windows", "windows"], ["mac", "macos"], ["linux", "linux"]]) {
  describe(`tauri app on ${os}`, () => {
    test("loads with no errors and reports the simulated OS", async () => {
      const { page, app, errors } = await open(os);
      expect(await app.locator("#platform").textContent()).toBe(`Running on ${name}`);
      expect(errors).toEqual([]);
      await page.close();
    });

    test("save and open dialogs round-trip a file, and an event reaches its listener", async () => {
      const { page, app } = await open(os);
      await app.locator("#text").fill("Net repairs on Friday");
      await app.locator("#save").click();
      const sd = page.locator('[data-part="dialog"][data-kind="save"]');
      await sd.waitFor(); await sd.locator(".sd-button-primary").click();
      await expect.poll(() => status(app)).toMatch(/^Saved .*tauri-note\.txt$/);
      await app.locator("#text").fill("");
      await app.locator("#open").click();
      const od = page.locator('[data-part="dialog"][data-kind="open"]');
      await od.waitFor(); await od.locator('.sd-file-row[data-name="tauri-note.txt"]').click(); await od.locator(".sd-button-primary").click();
      await expect.poll(() => app.locator("#text").inputValue()).toBe("Net repairs on Friday");
      await page.close();
    });

    test("ask() resolves true or false from the dialog", async () => {
      const { page, app } = await open(os);
      const dlg = page.locator('[data-part="dialog"][data-kind="message"]');
      await app.locator("#ask").click(); await dlg.waitFor();
      const buttons = dlg.getByRole("button");
      expect(await buttons.count()).toBe(2);
      await dlg.getByRole("button", { name: /^(Yes|OK)$/ }).click();
      await expect.poll(() => status(app)).toBe("Deleted");
      await app.locator("#ask").click(); await dlg.waitFor();
      await dlg.getByRole("button", { name: /^(No|Cancel)$/ }).click();
      await expect.poll(() => status(app)).toBe("Kept");
      await page.close();
    });

    test("a mocked Rust command answers, an unmocked one says what to add", async () => {
      const { page, app } = await open(os);
      await app.locator("#greet").click();
      await expect.poll(() => status(app)).toBe("Hello, Awing!");
      await app.locator("#missing").click();
      await expect.poll(() => status(app)).toBe('Error: Command "export_pdf" has no simulator mock. Add it to shipvo.desktop.mocks.ts.');
      const log = await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log().map((e) => e.kind));
      expect(log).toContain("invoke.call");
      expect(log).toContain("invoke.unmocked");
      await page.close();
    });

    test("notification, store, window title and clipboard reach the desktop", async () => {
      const { page, app } = await open(os);
      await app.locator("#notify").click();
      await page.locator('[data-part="toast"]').first().waitFor();
      await app.locator("#store").click();
      await expect.poll(() => status(app)).toBe("Stored dark, probe true");
      await app.locator("#title").click();
      await expect.poll(() => status(app)).toBe("Title is Renamed by Tauri");
      expect(await page.locator('[data-part="window"][data-window-id="main"] [data-part="window-title"]').textContent()).toBe("Renamed by Tauri");
      await app.locator("#text").fill("copy me");
      await app.locator("#copy").click();
      await expect.poll(() => status(app)).toBe("Clipboard has copy me");
      await page.close();
    });
  });
}
