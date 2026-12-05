// Real-browser tests: a Native SDK TypeScript-core app (the docs' counter) and a web page using window.zero, both inside a
// simulated desktop window, with a real desktop host.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { startNativeServer } from "./native-sdk-serve.e2e.mjs";

let browser, srv;
beforeAll(async () => { srv = await startNativeServer(); browser = await chromium.launch(); });
afterAll(async () => { await browser?.close(); await new Promise((ok) => srv?.server.close(ok)); });

async function open(app, os = "windows", dark = false) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${srv.url}/?os=${os}&app=${app}${dark ? "&dark=1" : ""}`);
  await page.waitForFunction(() => globalThis.__ready === true);
  const frame = page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
  return { page, frame, errors };
}
const hostLog = (page) => page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log().map((e) => ({ kind: e.kind, simulated: e.simulated })));
const snapshot = (page) => page.evaluate(() => document.querySelector('[data-part="window"][data-window-id="main"] iframe').contentWindow.__app.snapshot());

describe("Native SDK counter (shape B) in a simulated window", () => {
  for (const os of ["windows", "mac", "linux"]) {
    test(`+, -, Reset, ticking and Stamp on ${os}`, async () => {
      const { page, frame, errors } = await open("counter.html", os);
      const app = frame.locator('[data-part="native-app"]');
      await app.waitFor();
      const count = frame.locator('[data-ns="row"]').nth(1).locator('[data-ns="text"]');
      await expect.poll(() => count.textContent()).toBe("0");
      const plus = frame.getByRole("button", { name: "+", exact: true });
      await plus.click(); await plus.click(); await plus.click();
      await expect.poll(() => count.textContent()).toBe("3");
      await frame.getByRole("button", { name: "-", exact: true }).click();
      await expect.poll(() => count.textContent()).toBe("2");
      const status = frame.locator('[data-ns="status-bar"]');
      await expect.poll(() => status.textContent()).toBe("total: 2 | press Stamp for a timestamp");
      await frame.getByRole("button", { name: "Reset" }).click();
      await expect.poll(() => count.textContent()).toBe("0");

      const sw = frame.getByRole("switch", { name: "Tick every second" });
      await sw.click();
      await expect.poll(() => sw.getAttribute("aria-checked")).toBe("true");
      const ticks = frame.locator('[data-ns="text"]', { hasText: /^ticks / });
      await expect.poll(async () => Number((await ticks.textContent()).slice(6)), { timeout: 6000 }).toBeGreaterThanOrEqual(2);
      await sw.click();
      const stopped = Number((await ticks.textContent()).slice(6));
      await page.waitForTimeout(1300);
      expect(Number((await ticks.textContent()).slice(6))).toBeLessThanOrEqual(stopped + 1);

      await frame.getByRole("button", { name: "Stamp" }).click();
      await expect.poll(() => status.textContent()).toMatch(/^total: \d+ \| stamped: \d{13}ms$/);

      // the window title came from app.json; everything was logged as simulated
      expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.windows.get("main").title)).toBe("Lab Starter");
      const log = await hostLog(page);
      expect(log.some((e) => e.kind === "native-sdk.mount")).toBe(true);
      expect(log.filter((e) => e.kind.startsWith("native-sdk.")).every((e) => e.simulated === true)).toBe(true);
      const snap = await snapshot(page);
      expect(snap).toMatch(/role=button name="Reset"/);
      expect(snap).toMatch(/dispatch_errors=0/);
      expect(errors).toEqual([]);
      await page.close();
    });
  }

  test("dark desktop gives the dark token set; the counter area is laid out", async () => {
    const { page, frame } = await open("counter.html", "mac", true);
    const app = frame.locator('[data-part="native-app"]');
    await app.waitFor();
    await expect.poll(() => app.getAttribute("data-scheme")).toBe("dark");
    const bg = await app.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe("rgb(10, 10, 10)");
    const box = await frame.getByRole("button", { name: "+", exact: true }).boundingBox();
    expect(box.width).toBeGreaterThan(10);
    await page.close();
  });

  test("typing keeps focus and caret in the field (keyed reconciliation), Enter submits", async () => {
    const { page, frame, errors } = await open("todo.html", "linux");
    const field = frame.getByRole("textbox", { name: "New task" });
    await field.click();
    await field.pressSequentially("Buy milk", { delay: 15 });
    expect(await field.evaluate((el) => document.activeElement === el)).toBe(true);
    expect(await field.inputValue()).toBe("Buy milk");
    await field.press("ArrowLeft");
    await field.press("ArrowLeft");
    await field.pressSequentially("X");
    expect(await field.inputValue()).toBe("Buy miXlk");
    expect(await field.evaluate((el) => el.selectionStart)).toBe(7);
    await field.press("Enter");
    await expect.poll(() => frame.getByRole("checkbox", { name: "Done Buy miXlk" }).count()).toBe(1);
    expect(await field.inputValue()).toBe("");
    // a dropdown dismissed by Escape through the model
    await frame.getByRole("button", { name: "Filter: all" }).click();
    await frame.locator('[data-ns="dropdown-menu"]').waitFor();
    await page.keyboard.press("Escape");
    await expect.poll(() => frame.locator('[data-ns="dropdown-menu"]').count()).toBe(0);
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("window.zero (shape A) through a real desktop host", () => {
  test("showMessage is answered by the desktop's message box", async () => {
    const { page, frame } = await open("bridge.html", "windows");
    await frame.locator("#ask").click();
    const dlg = page.locator('[data-part="dialog"][data-kind="message"]');
    await dlg.waitFor();
    await dlg.getByRole("button", { name: "Delete" }).click();
    await expect.poll(() => frame.locator("#status").textContent()).toBe("primary");
    await frame.locator("#ask").click();
    await dlg.waitFor();
    await dlg.getByRole("button", { name: "Cancel" }).click();
    await expect.poll(() => frame.locator("#status").textContent()).toBe("secondary");
    await page.close();
  });

  test("openFile returns { count, paths } from the desktop's open dialog", async () => {
    const { page, frame } = await open("bridge.html", "linux");
    await page.evaluate(() => { const h = globalThis.__SHIPVO_DESKTOP_HOST__; h.fs.writeFile(h.paths.join(h.paths.get("documents"), "zero-note.txt"), "hi"); });
    await frame.locator("#open").click();
    const od = page.locator('[data-part="dialog"][data-kind="open"]');
    await od.waitFor();
    await od.locator('.sd-file-row[data-name="zero-note.txt"]').click();
    await od.locator(".sd-button-primary").click();
    await expect.poll(() => frame.locator("#status").textContent()).toMatch(/^\{"count":1,"paths":\[".*zero-note\.txt"\]\}$/);
    await page.close();
  });

  test("clipboard writeText and readText use the desktop clipboard; unknown commands say so", async () => {
    const { page, frame } = await open("bridge.html", "mac");
    await frame.locator("#copy").click();
    await expect.poll(() => frame.locator("#status").textContent()).toBe("copied");
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.clipboard.readText())).toBe("Copied from Native SDK");
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.clipboard.writeText("from the desktop"));
    await frame.locator("#paste").click();
    await expect.poll(() => frame.locator("#status").textContent()).toBe("from the desktop");
    await frame.locator("#ping").click();
    await expect.poll(() => frame.locator("#status").textContent()).toMatch(/^Error unknown_command: native\.ping is an app-defined native command and is not available in the Shipvo simulator/);
    const log = await hostLog(page);
    expect(log.some((e) => e.kind === "native-sdk.bridge.call")).toBe(true);
    await page.close();
  });
});
