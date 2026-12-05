// Real-browser tests of the system layer: the shell of each simulated OS (taskbar, Start / Launchpad / Activities, quick settings,
// clock and calendar, notification centre, desktop icons, wallpaper menu) and the seam for system apps, in light and dark.
// The apps themselves are another stream's work, so a tiny fake app registered here stands in for them.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

let browser, srv;
beforeAll(async () => { srv = await startServer(); browser = await chromium.launch(); });
afterAll(async () => { await browser?.close(); await new Promise((ok) => srv?.server.close(ok)); });

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="5" width="14" height="14" rx="3"/></svg>';

async function open(os, dark = false) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${srv.url}/?os=${os}${dark ? "&dark=1" : ""}`);
  await page.waitForFunction(() => globalThis.__ready === true);
  await page.evaluate((icon) => {
    const host = globalThis.__SHIPVO_DESKTOP_HOST__;
    globalThis.__probe = { mounts: 0, unmounts: 0, args: [] };
    const app = (id, name, pinned) => ({
      id, name, icon, pinned, width: 520, height: 360,
      mount(el, ctx, args) { globalThis.__probe.mounts++; globalThis.__probe.args.push(args ?? null); el.innerHTML = `<div class="sd-sys-app" data-probe="${id}"><div class="sd-sys-toolbar"><button class="sd-sys-btn">Go</button></div><p style="padding:12px">${name}</p></div>`; return () => { globalThis.__probe.unmounts++; }; },
    });
    host.system.register(app("probe", "Probe", false));
    host.system.register(app("pinned-one", "Pinned One", true));
    host.system.register(app("files", "Files", false));
    host.system.register(app("settings", "Settings", false));
  }, ICON);
  return { page, errors };
}
const part = (page, name) => page.locator(`[data-part="${name}"]`);
const E = {
  windows: { start: "start", qs: "status-cluster", panel: "quick-settings", cal: "calendar-flyout", search: "start-search", menu: "start-menu" },
  mac: { start: "launchpad-button", qs: null, panel: "control-centre", cal: "notification-flyout", search: "launchpad-search", menu: "launchpad" },
  linux: { start: "start", qs: "system-menu-button", panel: "system-menu", cal: "calendar-flyout", search: "activities-search", menu: "activities" },
};
const qsButton = (page, os) => (os === "mac" ? page.locator('[data-part="status-item"][data-item="control-centre"]') : part(page, E[os].qs));
const clock = (page) => part(page, "clock");
const inside = (box) => box && box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= 1280.5 && box.y + box.height <= 800.5;
const sysWindows = (page) => page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.windows.list({ system: true }).filter((w) => w.system).map((w) => w.id));

for (const [os] of [["windows"], ["mac"], ["linux"]]) {
  for (const dark of [false, true]) {
    describe(`${os} skin, ${dark ? "dark" : "light"}`, () => {
      test("the clock shows the browser's time and the calendar marks today", async () => {
        const { page, errors } = await open(os, dark);
        const now = await page.evaluate(() => { const d = new Date(); return { h: d.getHours(), m: d.getMinutes(), day: d.getDate(), month: d.getMonth(), year: d.getFullYear() }; });
        const fmt = (h, m) => (os === "linux" ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` : `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`);
        const ok = [fmt(now.h, now.m), fmt(now.m === 59 ? (now.h + 1) % 24 : now.h, (now.m + 1) % 60)];
        const text = await part(page, "clock-time").textContent();
        expect(ok).toContain(text);
        if (os === "mac") expect(await part(page, "clock-date").textContent()).toMatch(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{1,2}$/);
        await clock(page).click();
        const fly = part(page, E[os].cal);
        await fly.waitFor();
        expect(inside(await fly.boundingBox())).toBe(true);
        const today = fly.locator('[data-part="calendar-day"][data-today="true"]');
        expect(await today.count()).toBe(1);
        expect(await today.textContent()).toBe(String(now.day));
        expect(await today.getAttribute("aria-current")).toBe("date");
        const title = await fly.locator('[data-part="calendar-title"]').textContent();
        expect(title).toContain(String(now.year));
        await fly.locator('[data-part="calendar-next"]').click();
        expect(await fly.locator('[data-part="calendar-title"]').textContent()).not.toBe(title);
        expect(await fly.locator('[data-part="calendar-day"][data-today="true"]').count()).toBe(0);
        await fly.locator('[data-part="calendar-prev"]').click();
        expect(await fly.locator('[data-part="calendar-title"]').textContent()).toBe(title);
        expect(await fly.locator('[data-part="calendar-day"]').count()).toBe(42);
        expect(errors).toEqual([]);
        await page.close();
      });

      test("the clock ticks every second without moving anything", async () => {
        const { page } = await open(os, dark);
        const before = await clock(page).boundingBox();
        await page.waitForTimeout(2300);
        const after = await clock(page).boundingBox();
        expect(after).toEqual(before);
        await page.close();
      });

      test("quick settings: toggles change state, the app's online state and the real theme", async () => {
        const { page, errors } = await open(os, dark);
        await qsButton(page, os).click();
        const panel = part(page, E[os].panel);
        await panel.waitFor();
        expect(inside(await panel.boundingBox())).toBe(true);
        const tile = (id) => panel.locator(`[data-part="qs-tile"][data-tile="${id}"]`);
        expect(await tile("wifi").getAttribute("aria-pressed")).toBe("true");
        const appFrame = page.frames().find((f) => f.url().includes("/app/"));
        expect(await appFrame.evaluate(() => navigator.onLine)).toBe(true);
        await tile("wifi").click();
        expect(await tile("wifi").getAttribute("aria-pressed")).toBe("false");
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.online)).toBe(false);
        expect(await appFrame.evaluate(() => navigator.onLine)).toBe(false);
        await tile("wifi").click();
        expect(await appFrame.evaluate(() => navigator.onLine)).toBe(true);
        // airplane mode switches the radios off and back
        await tile("airplane").click();
        expect(await tile("wifi").getAttribute("aria-pressed")).toBe("false");
        expect(await tile("bluetooth").getAttribute("aria-pressed")).toBe("false");
        expect(await appFrame.evaluate(() => navigator.onLine)).toBe(false);
        await tile("airplane").click();
        expect(await tile("wifi").getAttribute("aria-pressed")).toBe("true");
        expect(await appFrame.evaluate(() => navigator.onLine)).toBe(true);
        // dark mode is the host's real theme
        const wasDark = dark;
        await tile("dark").click();
        expect(await part(page, "desktop").getAttribute("data-dark")).toBe(String(!wasDark));
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.dark)).toBe(!wasDark);
        await tile("dark").click();
        expect(await part(page, "desktop").getAttribute("data-dark")).toBe(String(wasDark));
        // focus and night light
        await tile("focus").click();
        expect(await part(page, "desktop").getAttribute("data-focus")).toBe("true");
        await tile("night-light").click();
        expect(await part(page, "desktop").getAttribute("data-night-light")).toBe("true");
        // sliders and mute
        const vol = panel.locator('[data-slider="volume"]');
        await vol.fill("25");
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("volume"))).toBe(25);
        await panel.locator('[data-slider="brightness"]').fill("40");
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("brightness"))).toBe(40);
        expect(Number(await page.evaluate(() => getComputedStyle(document.querySelector('[data-part="desktop"]')).getPropertyValue("--sd-screen-dim")))).toBeGreaterThan(0.3);
        await panel.locator('[data-part="qs-mute"]').click();
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("muted"))).toBe(true);
        // battery drains in the simulation only when asked; plug in toggles charging
        await panel.locator('[data-part="qs-plug"]').click();
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("charging"))).toBe(true);
        // every change is logged as simulated
        const log = await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log().filter((e) => e.kind.startsWith("system.")));
        expect(log.length).toBeGreaterThan(8);
        expect(log.every((e) => e.simulated === true)).toBe(true);
        expect(log.some((e) => e.kind === "system.toggle" && e.detail.id === "wifi")).toBe(true);
        expect(errors).toEqual([]);
        await page.close();
      });

      test("the app menu (Start, Launchpad, Activities) lists the apps, searches and launches one", async () => {
        const { page, errors } = await open(os, dark);
        await part(page, E[os].start).click();
        const menu = part(page, E[os].menu);
        await menu.waitFor();
        expect(inside(await menu.boundingBox())).toBe(true);
        expect(await menu.locator('[data-part="app-tile"][data-app-id="probe"]').count()).toBeGreaterThan(0);
        // the search box has focus; typing filters; Enter launches the first result
        await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-part"))).toBe(E[os].search);
        await page.keyboard.type("probe");
        const tiles = menu.locator('[data-part="app-tile"]');
        await expect.poll(() => tiles.count()).toBe(1);
        expect(await tiles.first().getAttribute("data-app-id")).toBe("probe");
        await page.keyboard.press("Enter");
        await expect.poll(() => sysWindows(page)).toContain("sys-probe");
        expect(await menu.count()).toBe(0);
        const win = page.locator('[data-part="window"][data-window-id="sys-probe"]');
        expect(await win.locator('[data-probe="probe"]').count()).toBe(1);
        expect(await win.locator('[data-part="window-title"]').textContent()).toBe("Probe");
        expect(await page.locator('[data-part="taskbar-item"][data-app-id="probe"], [data-part="dock"] [data-app-id="probe"]').count()).toBe(1);
        // the app's own window is not touched: it is still the only app window
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.windows.list().map((w) => w.id))).toEqual(["main"]);
        // launching again focuses the same window instead of opening a second
        await part(page, E[os].start).click();
        await page.keyboard.type("probe");
        await page.keyboard.press("Enter");
        expect((await sysWindows(page)).filter((id) => id === "sys-probe").length).toBe(1);
        expect(await page.evaluate(() => globalThis.__probe.mounts)).toBe(1);
        expect(errors).toEqual([]);
        await page.close();
      });

      test("keyboard: arrows move through the app grid, Enter launches, Escape closes", async () => {
        const { page } = await open(os, dark);
        await part(page, E[os].start).click();
        const menu = part(page, E[os].menu);
        await menu.waitFor();
        await page.keyboard.press("ArrowDown");
        const first = await page.evaluate(() => document.activeElement?.getAttribute("data-app-id"));
        expect(first).toBeTruthy();
        await page.keyboard.press("ArrowRight");
        const second = await page.evaluate(() => document.activeElement?.getAttribute("data-app-id"));
        expect(second).toBeTruthy();
        expect(second).not.toBe(first);
        await page.keyboard.press("Enter");
        await expect.poll(async () => (await sysWindows(page)).length).toBe(1);
        await part(page, E[os].start).click();
        await menu.waitFor();
        await page.keyboard.press("Escape");
        expect(await menu.count()).toBe(0);
        await page.close();
      });

      test("only one flyout is open at a time; Escape and an outside click close it", async () => {
        const { page } = await open(os, dark);
        await qsButton(page, os).click();
        await part(page, E[os].panel).waitFor();
        await clock(page).click();
        await part(page, E[os].cal).waitFor();
        expect(await part(page, E[os].panel).count()).toBe(0);
        expect(await page.locator(".sd-sys-flyout").count()).toBe(1);
        expect(await clock(page).getAttribute("aria-expanded")).toBe("true");
        await page.keyboard.press("Escape");
        expect(await page.locator(".sd-sys-flyout").count()).toBe(0);
        expect(await clock(page).getAttribute("aria-expanded")).toBe("false");
        await qsButton(page, os).click();
        await part(page, E[os].panel).waitFor();
        await page.mouse.click(300, 680);
        expect(await part(page, E[os].panel).count()).toBe(0);
        // a click inside the app's frame closes it too
        await qsButton(page, os).click();
        await part(page, E[os].panel).waitFor();
        await page.frameLocator('[data-part="window"][data-window-id="main"] iframe').locator("#text").click();
        expect(await part(page, E[os].panel).count()).toBe(0);
        await page.close();
      });

      test("a system window moves, minimises and closes, and its app is unmounted", async () => {
        const { page, errors } = await open(os, dark);
        await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.open("probe"));
        const win = page.locator('[data-part="window"][data-window-id="sys-probe"]');
        await win.waitFor();
        const bar = win.locator('[data-part="window-title-bar"]');
        const b0 = await win.boundingBox();
        const tb = await bar.boundingBox();
        await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
        await page.mouse.down();
        await page.mouse.move(tb.x + tb.width / 2 + 140, tb.y + tb.height / 2 + 90, { steps: 6 });
        await page.mouse.up();
        const b1 = await win.boundingBox();
        expect(Math.round(b1.x - b0.x)).toBe(140);
        expect(Math.round(b1.y - b0.y)).toBe(90);
        expect(await win.getAttribute("data-focused")).toBe("true");
        await win.locator('[data-action="maximize"]').click();
        expect(await win.getAttribute("data-maximized")).toBe("true");
        await win.locator('[data-action="maximize"]').click();
        await win.locator('[data-action="minimize"]').click();
        expect(await win.getAttribute("data-minimized")).toBe("true");
        await page.locator('[data-part="taskbar-item"][data-app-id="probe"], [data-part="dock"] [data-app-id="probe"]').click();
        expect(await win.getAttribute("data-minimized")).toBe("false");
        await win.locator('[data-action="close"]').click();
        expect(await win.count()).toBe(0);
        expect(await page.evaluate(() => globalThis.__probe.unmounts)).toBe(1);
        expect(await page.locator('[data-app-id="probe"][data-part="taskbar-item"]').count()).toBe(0);
        expect(errors).toEqual([]);
        await page.close();
      });

      test("a pinned system app has an item that becomes the running window's item", async () => {
        const { page } = await open(os, dark);
        const items = page.locator('[data-part="taskbar-item"][data-app-id="pinned-one"]');
        expect(await items.count()).toBe(1);
        expect(await items.getAttribute("data-running")).toBe("false");
        await items.click();
        await expect.poll(() => sysWindows(page)).toContain("sys-pinned-one");
        expect(await items.count()).toBe(1);
        expect(await items.getAttribute("data-running")).toBe("true");
        await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.windows.close("sys-pinned-one"));
        await expect.poll(() => items.count()).toBe(1);
        expect(await items.getAttribute("data-running")).toBe("false");
        await page.close();
      });

      test("notifications land in the notification centre; clear all empties it", async () => {
        const { page } = await open(os, dark);
        await page.evaluate(() => { const n = globalThis.__SHIPVO_DESKTOP_HOST__.notifications; n.show({ title: "Build finished", body: "All green" }); n.show({ title: "Backup", body: "Done" }); });
        await clock(page).click();
        const fly = part(page, E[os].cal);
        await fly.waitFor();
        expect(await fly.locator('[data-part="notification-item"]').count()).toBe(2);
        expect(await fly.locator('[data-part="notification-item"]').first().textContent()).toContain("Backup");
        await fly.locator('[data-part="notification-item"] [data-action="notif-dismiss"]').first().click();
        expect(await fly.locator('[data-part="notification-item"]').count()).toBe(1);
        await fly.locator('[data-part="clear-notifications"]').click();
        expect(await fly.locator('[data-part="notification-item"]').count()).toBe(0);
        expect(await fly.locator('[data-part="notifications-empty"]').count()).toBe(1);
        expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.notifications.list().length)).toBe(0);
        await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.notifications.show({ title: "Later", body: "A new one" }));
        await expect.poll(() => fly.locator('[data-part="notification-item"]').count()).toBe(1);
        await page.close();
      });

      test("desktop icons open Files; the wallpaper menu offers settings and sorting", async () => {
        const { page, errors } = await open(os, dark);
        const icons = part(page, "desktop-icon");
        expect(await icons.count()).toBe(os === "mac" ? 1 : 2);
        await icons.first().click();
        expect(await icons.first().getAttribute("aria-selected")).toBe("true");
        await icons.first().dblclick();
        await expect.poll(() => sysWindows(page)).toContain("sys-files");
        await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.windows.close("sys-files"));
        await page.mouse.click(1000, 300, { button: "right" });
        const menu = part(page, "menu");
        await menu.waitFor();
        const labels = (await menu.locator(".sd-menu-item").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
        expect(labels.some((l) => /wallpaper|background|personalize/i.test(l))).toBe(true);
        expect(labels.some((l) => /display settings/i.test(l)) || os === "linux").toBe(true);
        await menu.locator(".sd-menu-item", { hasText: /Display settings|Display Settings|Change Background|Personalize|Change Wallpaper/ }).first().click();
        await expect.poll(() => sysWindows(page)).toContain("sys-settings");
        expect(await page.evaluate(() => globalThis.__probe.args.at(-1))).toMatchObject({ page: expect.any(String) });
        expect(errors).toEqual([]);
        await page.close();
      });

      test("changing the wallpaper and accent in settings re-skins the desktop", async () => {
        const { page } = await open(os, dark);
        await page.evaluate(() => { const s = globalThis.__SHIPVO_DESKTOP_HOST__.system.settings; s.set("wallpaper", "aurora"); s.set("accent", "#d6457c"); });
        expect(await part(page, "desktop").getAttribute("data-wallpaper")).toBe("aurora");
        const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".sd-wallpaper")).backgroundImage);
        expect(bg).toContain("gradient");
        expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-part="desktop"]')).getPropertyValue("--sd-accent").trim())).toBe("#d6457c");
        await page.close();
      });
    });
  }
}

describe("the shell follows the OS switch", () => {
  test("switching the OS rebuilds the shell with no leftovers and no errors", async () => {
    const { page, errors } = await open("windows");
    await part(page, "start").click();
    await part(page, "start-menu").waitFor();
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.set({ os: "mac" }));
    await expect.poll(() => part(page, "launchpad-button").count()).toBe(1);
    expect(await part(page, "start-menu").count()).toBe(0);
    expect(await part(page, "taskbar-search").count()).toBe(0);
    expect(await part(page, "status-cluster").count()).toBe(0);
    expect(await part(page, "desktop-icon").count()).toBe(1);
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.set({ os: "linux" }));
    await expect.poll(() => part(page, "show-apps").count()).toBe(1);
    expect(await part(page, "launchpad-button").count()).toBe(0);
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.set({ os: "windows" }));
    await expect.poll(() => part(page, "taskbar-search").count()).toBe(1);
    expect(await part(page, "show-apps").count()).toBe(0);
    expect(await part(page, "start").count()).toBe(1);
    expect(await page.locator('[data-part="taskbar-item"][data-app-id="pinned-one"]').count()).toBe(1);
    expect(errors).toEqual([]);
    await page.close();
  });

  test("the Windows tray overflow, show desktop and power menu work", async () => {
    const { page } = await open("windows");
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.tray.create({ id: "sync", tooltip: "Sync is on" }));
    await part(page, "tray-overflow").click();
    await part(page, "tray-overflow-panel").waitFor();
    await page.keyboard.press("Escape");
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.open("probe"));
    await part(page, "show-desktop").click();
    expect(await page.locator('[data-part="window"][data-minimized="true"]').count()).toBe(2);
    await part(page, "show-desktop").click();
    expect(await page.locator('[data-part="window"][data-minimized="true"]').count()).toBe(0);
    await part(page, "start").click();
    await part(page, "start-power").click();
    await part(page, "power-menu").waitFor();
    await part(page, "power-menu").locator("button", { hasText: "Restart" }).click();
    await part(page, "lock-screen").waitFor();
    await expect.poll(() => part(page, "lock-screen").count(), { timeout: 4000 }).toBe(0);
    await page.close();
  });

  test("the system layer is off for a host made with system: false", async () => {
    const { page } = await open("linux");
    const off = await page.evaluate(`(async () => {
      const { createDesktopHost } = await import("/__shipvo/desktop/host/index.ts");
      const el = document.createElement("div"); document.body.appendChild(el);
      const h = createDesktopHost({ root: el, os: "linux", system: false });
      return { system: h.system, icons: el.querySelectorAll('[data-part="desktop-icon"]').length };
    })()`);
    expect(off).toEqual({ system: null, icons: 0 });
    await page.close();
  });
});
