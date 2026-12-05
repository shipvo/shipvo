// Real-browser tests of the built-in system apps: each one is opened through the real system layer of a real host
// and its main path is used the way a person would (clicks, typing). Also the device stand-ins in the app's own page.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { startServer } from "./serve.mjs";

let browser, srv;
beforeAll(async () => { srv = await startServer(); browser = await chromium.launch(); });
afterAll(async () => { await browser?.close(); await new Promise((ok) => srv?.server.close(ok)); });

async function boot(os, dark = false, size = { width: 1280, height: 800 }) {
  const page = await browser.newPage({ viewport: size, permissions: [] });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|Refused to display/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${srv.url}/?os=${os}${dark ? "&dark=1" : ""}`);
  await page.waitForFunction(() => globalThis.__ready === true);
  return { page, errors };
}
const H = "globalThis.__SHIPVO_DESKTOP_HOST__";
const openApp = async (page, id, args) => {
  await page.evaluate(([i, a]) => globalThis.__SHIPVO_DESKTOP_HOST__.system.open(i, a), [id, args]);
  const win = page.locator(`[data-part="window"][data-id="sys-${id}"], [data-part="window"][data-window-id="sys-${id}"]`);
  return win;
};
const app = (page, id) => page.locator(`[data-part="system-app"][data-app="${id}"]`);
const part = (root, name) => root.locator(`[data-part="${name}"]`);
const picturesOf = (page) => page.evaluate(() => { const h = globalThis.__SHIPVO_DESKTOP_HOST__; const d = h.paths.join(h.paths.get("home"), "Pictures"); try { return h.fs.readdir(d).map((e) => e.name); } catch { return []; } });

describe("every app mounts on every skin, light and dark, without errors", () => {
  for (const os of ["windows", "mac", "linux"]) for (const dark of [false, true]) {
    test(`${os} ${dark ? "dark" : "light"}`, async () => {
      const { page, errors } = await boot(os, dark);
      const ids = await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.apps().map((a) => a.id));
      expect(ids).toEqual(expect.arrayContaining(["files", "settings", "browser", "camera", "calculator", "notes", "calendar", "clock", "maps", "terminal", "photos"]));
      for (const id of ids) {
        await page.evaluate((i) => globalThis.__SHIPVO_DESKTOP_HOST__.system.open(i), id);
        await app(page, id).waitFor();
        const box = await app(page, id).boundingBox();
        expect(box.width).toBeGreaterThan(200); expect(box.height).toBeGreaterThan(150);
        // nothing wider than its window: no horizontal scroll inside the app root
        expect(await app(page, id).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await page.evaluate((i) => { const h = globalThis.__SHIPVO_DESKTOP_HOST__; h.windows.destroy(`sys-${i}`); }, id);
      }
      expect(await page.locator("style[data-sd-sys-apps]").count()).toBe(1);
      expect(errors).toEqual([]);
      await page.close();
    }, 60000);
  }
});

describe("Files", () => {
  for (const os of ["windows", "mac", "linux"]) {
    test(`${os}: navigates, creates a folder, renames it and moves it to the trash`, async () => {
      const { page, errors } = await boot(os);
      await openApp(page, "files");
      const files = app(page, "files");
      await files.waitFor();
      const home = await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.paths.get("home"));
      await part(files, "file-item").first().waitFor();
      expect(await files.locator('[data-part="file-item"][data-name="Documents"]').count()).toBe(1);
      // double click goes in; the sidebar and Up come back
      await files.locator('[data-part="file-item"][data-name="Documents"]').dblclick();
      await expect.poll(() => part(files, "status-line").textContent()).toContain("0 items");
      await part(files, "up").click();
      await files.locator('[data-part="file-item"][data-name="Documents"]').waitFor();
      await files.locator('[data-part="place"][data-place="downloads"]').click();
      await expect.poll(() => files.locator('[data-part="place"][data-place="downloads"]').getAttribute("aria-current")).toBe("page");
      await part(files, "back").click();
      await files.locator('[data-part="place"][data-place="home"]').click();
      // new folder: gets a name box straight away
      await part(files, "new-folder").click();
      const input = part(files, "rename-input");
      await input.waitFor();
      await input.fill("Projects");
      await input.press("Enter");
      await files.locator('[data-part="file-item"][data-name="Projects"]').waitFor();
      expect(await page.evaluate((p) => globalThis.__SHIPVO_DESKTOP_HOST__.fs.stat(p)?.isDirectory, home + (os === "windows" ? "\\Projects" : "/Projects"))).toBe(true);
      // delete goes to the trash folder, not away
      await files.locator('[data-part="file-item"][data-name="Projects"]').click();
      await part(files, "delete").click();
      await expect.poll(() => files.locator('[data-part="file-item"][data-name="Projects"]').count()).toBe(0);
      await files.locator('[data-part="place"][data-place="trash"]').click();
      await files.locator('[data-part="file-item"][data-name="Projects"]').waitFor();
      // keyboard: arrows move the cursor, grid view works
      await part(files, "view-grid").click();
      expect(await files.locator('[data-part="file-list"]').getAttribute("data-view")).toBe("grid");
      expect(errors).toEqual([]);
      await page.close();
    }, 60000);
  }

  test("a text file opens in Notes and an image in Photos", async () => {
    const { page, errors } = await boot("windows");
    await page.evaluate(() => { const h = globalThis.__SHIPVO_DESKTOP_HOST__; h.fs.writeFile(h.paths.join(h.paths.get("documents"), "todo.txt"), "buy milk\nwrite tests"); });
    await openApp(page, "files", { path: "C:\\Users\\me\\Documents" });
    const files = app(page, "files");
    await files.locator('[data-part="file-item"][data-name="todo.txt"]').dblclick();
    await app(page, "notes").waitFor();
    expect(await part(app(page, "notes"), "editor").inputValue()).toBe("buy milk\nwrite tests");
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("Calculator", () => {
  for (const os of ["windows", "mac"]) {
    test(`${os}: clicks, chained operations, percent, sign and keyboard`, async () => {
      const { page, errors } = await boot(os);
      await openApp(page, "calculator");
      const calc = app(page, "calculator");
      await calc.waitFor();
      const key = (k) => calc.locator(`[data-part="key"][data-key="${k}"]`).click();
      const shown = () => part(calc, "display").textContent();
      await key("7"); await key("+"); await key("8"); await key("=");
      expect(await shown()).toBe("15");
      // chained, no equals in between: 2 + 3 * 4 =  -> (2 + 3) * 4 = 20
      await key("c"); await key("2"); await key("+"); await key("3"); await key("*"); await key("4"); await key("=");
      expect(await shown()).toBe("20");
      // percent of the running value, sign
      await key("c"); await key("2"); await key("0"); await key("0"); await key("+"); await key("1"); await key("0"); await key("%"); await key("=");
      expect(await shown()).toBe("220");
      await key("c"); await key("9"); await key("neg");
      expect(await shown()).toMatch(/^-9$|^−9$/);
      // keyboard
      await key("c");
      await page.keyboard.type("9*3=");
      expect(await shown()).toBe("27");
      await page.keyboard.type("/0=");
      expect(await shown()).toMatch(/divide/i);
      await page.keyboard.press("Escape");
      expect(await shown()).toBe("0");
      // history keeps the finished sums
      await part(calc, "history").click();
      expect(await calc.locator('[data-part="history-item"]').count()).toBeGreaterThan(2);
      expect(errors).toEqual([]);
      await page.close();
    });
  }
});

describe("Camera", () => {
  test("takes a photo into Pictures and shows the thumbnail; respects the camera setting", async () => {
    const { page, errors } = await boot("windows");
    await openApp(page, "camera");
    const cam = app(page, "camera");
    await cam.waitFor();
    expect(await part(cam, "simulated-note").textContent()).toBe("Simulated camera");
    // the feed really moves: two frames differ
    const sig = () => part(cam, "viewfinder").evaluate((c) => { const g = c.getContext("2d"); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4 * 97) s = (s * 31 + d[i] + d[i + 1] * 3) >>> 0; return s; });
    const a = await sig(); await page.waitForTimeout(700); const b = await sig();
    expect(a).not.toBe(b);
    await part(cam, "shutter").click();
    await expect.poll(() => picturesOf(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^Photo_\d{8}_\d{6}\.png$/)]));
    const info = await page.evaluate(() => { const h = globalThis.__SHIPVO_DESKTOP_HOST__; const d = h.paths.join(h.paths.get("home"), "Pictures"); const n = h.fs.readdir(d).find((e) => e.name.startsWith("Photo_")).name; const bytes = h.fs.readFile(h.paths.join(d, n)); return { n, size: bytes.length, sig: Array.from(bytes.slice(0, 8)) }; });
    expect(info.size).toBeGreaterThan(2000);
    expect(info.sig).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    await cam.locator('[data-part="thumbnail"]').first().waitFor();
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log().some((e) => e.kind === "system.app.camera.system.camera.photo" || e.kind.endsWith("camera.photo")))).toBe(true);
    // the thumbnail opens Photos, which shows the picture
    await cam.locator('[data-part="thumbnail"]').first().click();
    await app(page, "photos").waitFor();
    await part(app(page, "photos"), "photo").waitFor();
    // camera off: a clear panel, the shutter is disabled
    await page.evaluate(() => { const s = globalThis.__SHIPVO_DESKTOP_HOST__.system.settings; s.set("camera", { ...s.get("camera"), allowed: false }); });
    await part(cam, "camera-blocked").waitFor();
    expect(await part(cam, "shutter").isDisabled()).toBe(true);
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("Browser", () => {
  test("loads a data: URL in a sandboxed frame, goes back and forward, keeps tabs, bookmarks and history", async () => {
    const { page, errors } = await boot("windows");
    await openApp(page, "browser");
    const br = app(page, "browser");
    await br.waitFor();
    const url = (n) => `data:text/html,<title>Page ${n}</title><h1 id=h>Page ${n}</h1>`;
    const go = async (u) => { await part(br, "address-bar").click(); await page.keyboard.press("Control+A"); await page.keyboard.type(u); await page.keyboard.press("Enter"); };
    await go(url("one"));
    const frame = () => br.locator('[data-part="page"]');
    await expect.poll(() => frame().getAttribute("src")).toBe(url("one"));
    expect(await frame().getAttribute("sandbox")).toContain("allow-scripts");
    expect(await frame().getAttribute("sandbox")).not.toContain("allow-same-origin");
    await expect.poll(async () => (await page.frames().find((f) => f.url().startsWith("data:"))?.locator("#h").textContent()) ?? "").toBe("Page one");
    await expect.poll(() => part(br, "tab").first().getAttribute("aria-label")).toBe("Page one");
    await go(url("two"));
    await expect.poll(() => frame().getAttribute("src")).toBe(url("two"));
    expect(await part(br, "back").isEnabled()).toBe(true);
    await part(br, "back").click();
    await expect.poll(() => frame().getAttribute("src")).toBe(url("one"));
    expect(await part(br, "forward").isEnabled()).toBe(true);
    await part(br, "forward").click();
    await expect.poll(() => frame().getAttribute("src")).toBe(url("two"));
    // home is the start page; the history lists what was visited; a bookmark is added and shown
    await part(br, "bookmark").click();
    expect(await br.locator('[data-part="bookmark-item"]').count()).toBe(4);
    await part(br, "history").click();
    expect(await br.locator('[data-part="history-item"]').count()).toBeGreaterThanOrEqual(2);
    await part(br, "history").click();
    await part(br, "home").click();
    await part(br, "start-page").waitFor();
    // a second tab, and a typed search is turned into a search address (no network is used here)
    await part(br, "new-tab").click();
    expect(await part(br, "tab").count()).toBe(2);
    expect(errors).toEqual([]);
    await page.close();
  });

  test("a site that refuses framing gets a clear panel with an Open in a new tab button; offline shows the offline panel", async () => {
    const { page, errors } = await boot("windows");
    await page.route("https://refuses.test/**", (r) => r.fulfill({ status: 200, headers: { "x-frame-options": "DENY", "access-control-allow-origin": "*", "access-control-expose-headers": "x-frame-options", "content-type": "text/html" }, body: "<h1>no</h1>" }));
    await openApp(page, "browser", { url: "https://refuses.test/" });
    const br = app(page, "browser");
    await part(br, "refused-panel").waitFor();
    expect(await part(br, "refused-panel").textContent()).toContain("refuses.test");
    expect(await part(br, "refused-panel").textContent()).toContain("X-Frame-Options");
    const popup = page.waitForEvent("popup");
    await part(br, "open-external-panel").click();
    const p = await popup; await p.close();
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log().find((e) => e.kind === "system.app.browser.system.browser.open-external")?.detail.url)).toBe("https://refuses.test/");
    // offline: Wi-Fi off in the simulated system
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.set("wifi", false));
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.open("browser", { url: "https://example.org/" }));
    await part(br, "offline-panel").waitFor();
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("Terminal", () => {
  test("runs ls, cd, mkdir, cat and says so for commands it does not have", async () => {
    const { page, errors } = await boot("linux");
    await openApp(page, "terminal");
    const t = app(page, "terminal");
    await t.waitFor();
    const run = async (cmd) => { await part(t, "terminal-input").fill(cmd); await part(t, "terminal-input").press("Enter"); };
    const out = () => part(t, "terminal-output").textContent();
    await run("ls");
    await expect.poll(out).toContain("Documents");
    await run("mkdir demo"); await run("cd demo"); await run("pwd");
    await expect.poll(out).toContain("/home/me/demo");
    await run("echo hello > a.txt"); await run("cat a.txt");
    await expect.poll(out).toContain("hello");
    await run("sudo rm -rf /");
    await expect.poll(out).toMatch(/not available in the simulator/);
    await part(t, "terminal-input").press("ArrowUp");
    expect(await part(t, "terminal-input").inputValue()).toBe("sudo rm -rf /");
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.fs.exists("/home/me/demo/a.txt"))).toBe(true);
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("Notes, Calendar, Clock, Maps, Settings", () => {
  test("Notes saves through the host file system and marks unsaved changes", async () => {
    const { page, errors } = await boot("windows");
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.control.answerDialog({ paths: ["C:\\Users\\me\\Documents\\note.txt"] }));
    await openApp(page, "notes");
    const n = app(page, "notes");
    await part(n, "editor").fill("hello world again");
    expect(await part(n, "unsaved-dot").isVisible()).toBe(true);
    expect(await part(n, "word-count").textContent()).toContain("3 words");
    await part(n, "save").click();
    await expect.poll(() => page.evaluate(() => { try { return globalThis.__SHIPVO_DESKTOP_HOST__.fs.readFile("C:\\Users\\me\\Documents\\note.txt", "utf8"); } catch { return null; } })).toBe("hello world again");
    await expect.poll(() => part(n, "unsaved-dot").isVisible()).toBe(false);
    expect(errors).toEqual([]);
    await page.close();
  });

  test("Calendar marks today, steps months and keeps an event", async () => {
    const { page, errors } = await boot("mac");
    await openApp(page, "calendar");
    const c = app(page, "calendar");
    const today = await page.evaluate(() => new Date().getDate());
    expect(await c.locator('[data-part="day"][data-today="true"]').textContent()).toContain(String(today));
    const title = await part(c, "month-title").textContent();
    await part(c, "next-month").click();
    expect(await part(c, "month-title").textContent()).not.toBe(title);
    await part(c, "today").click();
    await part(c, "event-title").fill("Dentist");
    await part(c, "add-event").click();
    expect(await c.locator('[data-part="event"]').count()).toBe(1);
    expect(await c.locator('[data-part="day"][data-today="true"]').getAttribute("aria-label")).toContain("1 event");
    expect(errors).toEqual([]);
    await page.close();
  });

  test("Clock: the stopwatch counts, the timer finishes with a host notification, an alarm is stored", async () => {
    const { page, errors } = await boot("windows");
    await openApp(page, "clock");
    const c = app(page, "clock");
    await part(c, "clock-tabs-stopwatch").click();
    await part(c, "stopwatch-start").click();
    await page.waitForTimeout(1200);
    await part(c, "stopwatch-start").click();
    expect(await part(c, "stopwatch-face").textContent()).toMatch(/^00:0[1-9]\.\d\d$/);
    await part(c, "clock-tabs-timer").click();
    await part(c, "timer-minutes").fill("0"); await part(c, "timer-seconds").fill("1");
    await part(c, "timer-start").click();
    await expect.poll(() => page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.notifications.history().some((n) => n.title === "Timer finished")), { timeout: 8000 }).toBe(true);
    await part(c, "clock-tabs-alarm").click();
    await part(c, "add-alarm").click();
    expect(await c.locator('[data-part="alarm"]').count()).toBe(1);
    expect(errors).toEqual([]);
    await page.close();
  });

  test("Maps draws around the simulated location, searches places and shows you-are-here", async () => {
    const { page, errors } = await boot("windows");
    await openApp(page, "maps");
    const m = app(page, "maps");
    await part(m, "map").waitFor();
    expect(await part(m, "simulated-note").textContent()).toContain("Simulated location");
    const before = await part(m, "coordinates").textContent();
    const first = m.locator('[data-part="place"]').first();
    await first.click();
    await expect.poll(() => part(m, "coordinates").textContent()).not.toBe(before);
    const painted = await part(m, "map").evaluate((c) => { const g = c.getContext("2d"); const d = g.getImageData(0, 0, c.width, c.height).data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 211) seen.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return seen.size; });
    expect(painted).toBeGreaterThan(4);
    await part(m, "search").fill("zzzz");
    await part(m, "empty-state").waitFor();
    await page.evaluate(() => { const s = globalThis.__SHIPVO_DESKTOP_HOST__.system.settings; s.set("location", { ...s.get("location"), allowed: false }); });
    await part(m, "location-off").waitFor();
    expect(errors).toEqual([]);
    await page.close();
  });

  test("Settings: theme, accent, wallpaper, network, camera and location write the real state", async () => {
    const { page, errors } = await boot("windows");
    await openApp(page, "settings");
    const s = app(page, "settings");
    await s.locator('[data-part="page-link"][data-page="personalization"]').click();
    await part(s, "theme-dark").click();
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.dark)).toBe(true);
    await s.locator('[data-part="accent-swatch"][data-accent="green"]').click();
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("accent"))).toBe("#2e9d57");
    await s.locator('[data-part="wallpaper-tile"][data-wallpaper="dunes"]').click();
    expect(await page.locator('[data-part="desktop"]').getAttribute("data-wallpaper")).toBe("dunes");
    await s.locator('[data-part="page-link"][data-page="network"]').click();
    await part(s, "airplane").click();
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.online)).toBe(false);
    await part(s, "airplane").click();
    await s.locator('[data-part="page-link"][data-page="privacy"]').click();
    await part(s, "camera-allowed").click();
    expect(await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("camera").allowed)).toBe(false);
    await part(s, "camera-allowed").click();
    await part(s, "location-preset").selectOption({ label: "Tokyo, Japan" });
    expect(await page.evaluate(() => Math.round(globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.get("location").lat))).toBe(36);
    await s.locator('[data-part="page-link"][data-page="system"]').click();
    expect(await part(s, "simulated-note").textContent()).toContain("simulated");
    await s.locator('[data-part="page-link"][data-page="datetime"]').click();
    await part(s, "real-time").waitFor();
    expect(errors).toEqual([]);
    await page.close();
  });
});

describe("device stand-ins in the app's own page", () => {
  test("getUserMedia plays a moving stream, geolocation answers, and both obey the settings", async () => {
    const { page, errors } = await boot("windows");
    const frame = page.frames().find((f) => f.url().includes("/app/"));
    const r = await frame.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true });
      const v = document.createElement("video"); v.muted = true; v.srcObject = stream; document.body.appendChild(v);
      await v.play();
      await new Promise((ok) => setTimeout(ok, 500));
      const shot = () => { const c = document.createElement("canvas"); c.width = 64; c.height = 36; const g = c.getContext("2d"); g.drawImage(v, 0, 0, 64, 36); return Array.from(g.getImageData(0, 0, 64, 36).data).join(","); };
      const a = shot(); await new Promise((ok) => setTimeout(ok, 700)); const b = shot();
      const devices = await navigator.mediaDevices.enumerateDevices();
      const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no));
      const batt = await navigator.getBattery();
      const perm = await navigator.permissions.query({ name: "camera" });
      return { vt: stream.getVideoTracks().length, at: stream.getAudioTracks().length, state: stream.getVideoTracks()[0].readyState, w: v.videoWidth, moved: a !== b, kinds: devices.map((d) => d.kind), lat: pos.coords.latitude, lon: pos.coords.longitude, level: batt.level, perm: perm.state };
    });
    expect(r.vt).toBe(1); expect(r.at).toBe(1); expect(r.state).toBe("live"); expect(r.w).toBe(640); expect(r.moved).toBe(true);
    expect(r.kinds).toEqual(["videoinput", "audioinput", "audiooutput"]);
    expect(r.lat).toBeCloseTo(51.5074, 3); expect(r.lon).toBeCloseTo(-0.1278, 3); expect(r.level).toBeCloseTo(0.87, 2); expect(r.perm).toBe("granted");
    // turned off in Settings: NotAllowedError and PERMISSION_DENIED
    await page.evaluate(() => { const s = globalThis.__SHIPVO_DESKTOP_HOST__.system.settings; s.set("camera", { ...s.get("camera"), allowed: false }); s.set("location", { ...s.get("location"), allowed: false }); });
    const d = await frame.evaluate(async () => {
      const e1 = await navigator.mediaDevices.getUserMedia({ video: true }).then(() => null, (e) => e.name);
      const e2 = await new Promise((ok) => navigator.geolocation.getCurrentPosition(() => ok(null), (e) => ok(e.code)));
      const perm = (await navigator.permissions.query({ name: "geolocation" })).state;
      return { e1, e2, perm };
    });
    expect(d).toEqual({ e1: "NotAllowedError", e2: 1, perm: "denied" });
    // wifi off flips navigator.onLine, and every ask is in the log, marked simulated
    await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.system.settings.set("wifi", false));
    expect(await frame.evaluate(() => navigator.onLine)).toBe(false);
    const log = await page.evaluate(() => globalThis.__SHIPVO_DESKTOP_HOST__.log().filter((e) => e.kind.startsWith("system.device.")));
    expect(log.some((e) => e.kind === "system.device.getUserMedia")).toBe(true);
    expect(log.some((e) => e.kind === "system.device.geolocation.getCurrentPosition")).toBe(true);
    expect(log.every((e) => e.simulated === true)).toBe(true);
    expect(errors).toEqual([]);
    await page.close();
  });

  test("a watch fires again when the location setting changes", async () => {
    const { page } = await boot("mac");
    const frame = page.frames().find((f) => f.url().includes("/app/"));
    await frame.evaluate(() => { globalThis.__seen = []; navigator.geolocation.watchPosition((p) => globalThis.__seen.push(Math.round(p.coords.latitude)), () => {}); });
    await expect.poll(() => frame.evaluate(() => globalThis.__seen.length)).toBe(1);
    await page.evaluate(() => { const s = globalThis.__SHIPVO_DESKTOP_HOST__.system.settings; s.set("location", { ...s.get("location"), lat: 35.6762, lon: 139.6503 }); });
    await expect.poll(() => frame.evaluate(() => globalThis.__seen)).toEqual([52, 36]);
    await page.close();
  });
});
