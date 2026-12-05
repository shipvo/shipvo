// Real-browser proof of `shipvo run windows|mac|linux` with an Electron app that has a main process: the real run
// server, the real main host (a Node child running electron/main.js), the app built with Vite and the
// `@shipvo/desktop/vite` plugin, and the agent channel driven by a WebSocket client playing `driver`.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import WebSocket from "ws";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const cliDir = join(repo, "packages", "cli");
const VITE = join(repo, "node_modules", "vite", "bin", "vite.js");
const BUILD = `node "${VITE}" build --outDir .shipvo/desktop-dist --base ./`;

let browser, work, startDesktopRun, cliBuilt = false;
const runs = new Set();

/** The run command is imported from the built CLI, the way the CLI's own entry reaches it. */
async function loadCli() {
  const file = join(cliDir, "dist", "run-desktop.js");
  const newest = (dir) => readdirSync(dir).filter((f) => f.startsWith("run-") && f.endsWith(".ts")).reduce((m, f) => Math.max(m, statSync(join(dir, f)).mtimeMs), 0);
  if (!existsSync(file) || statSync(file).mtimeMs < newest(join(cliDir, "src"))) {
    const r = spawnSync(process.execPath, [join(repo, "node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.json"], { cwd: cliDir, encoding: "utf8" });
    if (r.status !== 0) throw new Error("could not build the CLI: " + r.stdout + r.stderr);
  }
  cliBuilt = true;
  return (await import(pathToFileURL(file).href)).startDesktopRun;
}

beforeAll(async () => {
  startDesktopRun = await loadCli();
  // A work copy of the fixture next to it (so the relative import of the Vite plugin still resolves), built with Vite.
  for (const d of readdirSync(here)) if (d.startsWith("electron-app.work-")) { try { rmSync(join(here, d), { recursive: true, force: true, maxRetries: 5 }); } catch { /* still in use by another run */ } }
  work = join(here, `electron-app.work-${process.pid}`);
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  for (const f of ["package.json", "vite.config.mjs", "index.html", "renderer.js"]) cpSync(join(here, "electron-app", f), join(work, f));
  cpSync(join(here, "electron-app", "electron"), join(work, "electron"), { recursive: true });
  const b = spawnSync(BUILD, { cwd: work, shell: true, env: { ...process.env, SHIPVO_DESKTOP: "1" }, encoding: "utf8" });
  if (b.status !== 0) throw new Error("vite build failed: " + b.stdout + b.stderr);
  browser = await chromium.launch();
}, 120000);

afterAll(async () => {
  for (const r of runs) await r.close().catch(() => {});
  await browser?.close();
  await sleep(500); // let the main-process children release the folder (Windows keeps a folder that is a process's cwd)
  if (work) { try { rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* beforeAll of the next run removes it */ } }
});

const PLATFORM = { windows: "win32", mac: "darwin", linux: "linux" };
const OSES = ["windows", "mac", "linux"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mainUp = (run) => run.server.connected().main.includes("main");

/** Starts a run of the fixture on `os` (with the real main process) and opens it in Chromium. */
async function open(os, { dir = ".shipvo/desktop-dist", extra = {} } = {}) {
  rmSync(join(work, ".shipvo", "userData"), { recursive: true, force: true });
  const run = await startDesktopRun({ os, open: false, noMain: false, ...(dir ? { dir } : {}), ...extra }, work);
  runs.add(run);
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(run.url);
  const app = page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
  await app.locator("#platform").waitFor({ timeout: 20000 });
  await expect.poll(() => app.locator("#main-platform").textContent(), { timeout: 15000 }).toMatch(/Main platform: \w+/);
  const close = async () => { await page.close(); await run.close(); runs.delete(run); };
  return { run, page, app, errors, close, os };
}
const userData = (...p) => join(work, ".shipvo", "userData", ...p);
const status = (app) => app.locator("#status").textContent();
const saveDialog = (page) => page.locator('[data-part="dialog"][data-kind="save"]');
const hostEval = (page, fn, arg) => page.evaluate(fn, arg);

async function confirmSave(page) {
  const d = saveDialog(page);
  await d.waitFor();
  const name = d.locator('input[type="text"], input:not([type])').first();
  if (await name.count() && !(await name.inputValue())) await name.fill("note.txt");
  await d.locator(".sd-button-primary").click();
  await d.waitFor({ state: "detached" });
}

// ---- the agent channel ----

function driver(run, { token = run.token, headers = {}, query = "" } = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${run.port}/__shipvo/agent?role=driver&token=${token}${query}`, { headers });
  let nextId = 1;
  const waiting = new Map();
  ws.on("message", (t) => { const m = JSON.parse(String(t)); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } });
  const ready = new Promise((ok, fail) => { ws.on("open", ok); ws.on("error", fail); ws.on("unexpected-response", (_q, res) => fail(Object.assign(new Error("refused " + res.statusCode), { status: res.statusCode }))); });
  const send = (type, body = {}) => new Promise((ok, fail) => {
    const id = nextId++;
    const timer = setTimeout(() => { waiting.delete(id); fail(new Error(`no reply to ${type}`)); }, 20000);
    waiting.set(id, (m) => { clearTimeout(timer); ok(m); });
    ws.send(JSON.stringify({ id, type, ...body }));
  });
  return { ready, send, close: () => ws.close() };
}

/** The lines of the section of the tree that starts at a line matching `re`. */
function section(screen, re) {
  const lines = screen.split("\n");
  const i = lines.findIndex((l) => re.test(l));
  if (i < 0) return "";
  const indent = (l) => l.search(/\S/);
  const base = indent(lines[i]);
  const out = [lines[i]];
  for (let j = i + 1; j < lines.length && indent(lines[j]) > base; j++) out.push(lines[j]);
  return out.join("\n");
}
const refIn = (text, re) => { const line = text.split("\n").find((l) => re.test(l)); const m = line && /\[ref=(e\d+)\]/.exec(line); if (!m) throw new Error(`no ref for ${re} in:\n${text}`); return m[1]; };

for (const os of OSES) {
  describe(`electron app with a main process on ${os}`, () => {
    test("the main process starts, the window opens, the renderer loads, platform is simulated", async () => {
      const t = await open(os);
      expect(await t.app.locator("#platform").textContent()).toBe(`Renderer platform: ${PLATFORM[os]}`);
      expect(await t.app.locator("#main-platform").textContent()).toBe(`Main platform: ${PLATFORM[os]}`);
      expect(await t.page.locator('[data-part="window"]').count()).toBe(1);
      expect(await t.page.locator('[data-part="window-title"]').first().textContent()).toContain("Notes");
      expect(t.errors).toEqual([]);
      expect(JSON.parse(readFileSync(join(work, ".shipvo", "run.json"), "utf8")).platform).toBe(os);
      await t.close();
    });

    test("ipcRenderer.invoke round-trips with Date, Set and nested objects intact", async () => {
      const t = await open(os);
      await t.app.locator("#echo").click();
      await expect.poll(() => t.app.locator("#echo-out").textContent()).not.toBe("");
      expect(JSON.parse(await t.app.locator("#echo-out").textContent())).toEqual({
        mainSawDate: true, mainSawIso: "2024-01-02T03:04:05.000Z", mainSawDeep: "c", mainSawSet: true,
        atIsDate: true, atIso: "2025-06-07T08:09:10.000Z", deep: 2,
      });
      await t.close();
    });

    test("save flow: the app's Save, the simulated dialog, the main process writes a real file, the app lists it", async () => {
      const t = await open(os);
      await t.app.locator("#text").fill("Net repairs on Friday");
      await t.app.locator("#save").click();
      await confirmSave(t.page);
      await expect.poll(() => status(t.app)).toMatch(/Saved .*note\.txt$/);
      expect(readFileSync(userData("notes", "note.txt"), "utf8")).toBe("Net repairs on Friday");
      await expect.poll(() => t.app.locator("#files li").allTextContents()).toEqual(["note.txt"]);
      await t.close();
    });

    test("the application menu is where this platform puts it, and File > Save and the shortcut run the same flow", async () => {
      const t = await open(os);
      const bar = os === "mac" ? t.page.locator('[data-part="menu-bar"]') : t.page.locator('[data-part="window"] [data-part="window-menu"]');
      await bar.getByRole("button", { name: "File" }).or(bar.getByText("File", { exact: true })).first().waitFor();
      if (os === "mac") expect(await t.page.locator('[data-part="window"] [data-part="window-menu"]').count()).toBe(0);
      await t.app.locator("#text").fill("from the menu");
      await bar.getByText("File", { exact: true }).first().click();
      const menu = t.page.locator('[data-part="menu"]').first();
      await menu.waitFor();
      const labels = await menu.getByRole("menuitem").allTextContents();
      expect(labels.some((l) => l.includes("Save"))).toBe(true);
      expect(labels.some((l) => l.includes("Quit"))).toBe(true);
      await menu.getByRole("menuitem", { name: /Save/ }).click();
      await confirmSave(t.page);
      await expect.poll(() => status(t.app)).toMatch(/Saved .*note\.txt$/);
      // The keyboard shortcut: Cmd on mac, Ctrl elsewhere.
      await t.app.locator("#text").fill("from the shortcut");
      await t.app.locator("#text").focus();
      await t.page.keyboard.press(os === "mac" ? "Meta+S" : "Control+S");
      await confirmSave(t.page);
      await expect.poll(() => readFileSync(userData("notes", "note.txt"), "utf8")).toBe("from the shortcut");
      await t.close();
    });

    test("the tray icon opens its menu with this platform's click, and an item's click runs in the main process", async () => {
      const t = await open(os);
      const icon = t.page.locator('[data-part="tray"] button').first();
      await icon.waitFor();
      const menu = t.page.locator('[data-part="menu"]');
      if (os === "mac") await icon.click(); // a menu bar extra shows its menu on click
      else {
        await icon.click(); // a left click is a `click` event on windows and linux, no menu
        await sleep(300);
        expect(await menu.count()).toBe(0);
        await icon.click({ button: "right" });
      }
      await menu.first().waitFor();
      expect(await menu.first().getByRole("menuitem").allTextContents()).toEqual(expect.arrayContaining(["Say hello", "Show window"]));
      await menu.first().getByRole("menuitem", { name: "Say hello" }).click();
      await t.page.locator('[data-part="toast"]', { hasText: "Hello from the tray" }).first().waitFor();
      await t.close();
    });

    test("a notification from the main process appears as a toast", async () => {
      const t = await open(os);
      await t.app.locator("#notify").click();
      await t.page.locator('[data-part="toast"]', { hasText: "Time to write" }).first().waitFor();
      await t.close();
    });

    test("the app's close handler vetoes closing with unsaved text, for the title-bar button and for win.close()", async () => {
      const t = await open(os);
      const winEl = t.page.locator('[data-part="window"][data-window-id="main"]');
      await t.app.locator("#text").fill("unsaved words");
      // title-bar button
      await winEl.locator('[data-part="window-button"][data-action="close"]').click();
      await expect.poll(() => status(t.app)).toMatch(/Unsaved text/);
      expect(await winEl.count()).toBe(1);
      // win.close() from the main process (File > Close window)
      await t.app.locator("#status").evaluate((e) => { e.textContent = ""; });
      await hostEval(t.page, () => globalThis.__SHIPVO_DESKTOP_HOST__.menu.click(["File", "Close window"]));
      await expect.poll(() => status(t.app)).toMatch(/Unsaved text/);
      expect(await winEl.count()).toBe(1);
      // saved: win.close() now closes it
      await t.app.locator("#save").click();
      await confirmSave(t.page);
      await expect.poll(() => status(t.app)).toMatch(/Saved/);
      await hostEval(t.page, () => globalThis.__SHIPVO_DESKTOP_HOST__.menu.click(["File", "Close window"]));
      await expect.poll(() => winEl.count()).toBe(0);
      await t.close();
    });

    test("closing the last window: windows and linux quit the app, mac keeps it and the Dock click re-opens a window", async () => {
      const t = await open(os);
      const winEl = t.page.locator('[data-part="window"][data-window-id="main"]');
      await winEl.locator('[data-part="window-button"][data-action="close"]').click();
      await expect.poll(() => winEl.count()).toBe(0);
      if (os === "mac") {
        await sleep(800);
        expect(mainUp(t.run)).toBe(true);
        const dock = t.page.locator('[data-part="dock"]');
        await dock.locator("button").first().click();
        await expect.poll(() => winEl.count()).toBe(1);
        await t.page.frameLocator('[data-part="window"][data-window-id="main"] iframe').locator("#platform").waitFor();
        expect(mainUp(t.run)).toBe(true);
      } else {
        await expect.poll(() => mainUp(t.run), { timeout: 10000 }).toBe(false);
      }
      await t.close();
    });

    test("the OS switcher re-skins the desktop without losing the app's state", async () => {
      const t = await open(os);
      await t.app.locator("#text").fill("keep me");
      await t.app.locator("#echo").click();
      await t.app.locator("#platform").evaluate((e) => { e.ownerDocument.defaultView.__marker = 42; });
      const other = OSES.find((o) => o !== os);
      await t.page.locator(`[data-part="os-switcher"] button[data-os="${other}"]`).click();
      await expect.poll(() => t.page.locator('[data-part="desktop"]').getAttribute("data-os")).toBe(other);
      expect(await t.app.locator("#text").inputValue()).toBe("keep me");
      expect(await t.app.locator("#platform").evaluate((e) => e.ownerDocument.defaultView.__marker)).toBe(42);
      expect(await t.page.locator('[data-part="window"]').count()).toBe(1);
      await t.close();
    });

    test("fs.writeFile(pathFromDialog) in the main process works, and the file shows up in the simulated file dialogs", async () => {
      const t = await open(os);
      await t.app.locator("#text").fill("written straight to the dialog path");
      await t.app.locator("#save-direct").click();
      await confirmSave(t.page);
      await expect.poll(() => status(t.app)).toMatch(/Saved /);
      const simPath = (await status(t.app)).replace(/^Saved /, "");
      expect(await hostEval(t.page, (p) => globalThis.__SHIPVO_DESKTOP_HOST__.fs.readFile(p, "utf8"), simPath)).toBe("written straight to the dialog path");
      expect(readdirSync(userData("fs", os))).not.toEqual([]);
      await t.close();
    });
  });
}

// ---- the agent channel ----

for (const os of OSES) {
  describe(`agent channel on ${os}`, () => {
    test("screen returns the desktop and the app's controls; the whole save flow runs on agent messages", async () => {
      const t = await open(os);
      const d = driver(t.run); await d.ready;
      const s = await d.send("screen");
      expect(s.ok).toBe(true);
      expect(s.screen).toMatch(/desktop/);
      expect(s.screen).toMatch(/window "Notes" \[id=main\]/);
      expect(s.screen).toMatch(/button "Save" \[ref=e\d+\]/);
      expect(s.screen).toMatch(/textbox "Note text"/);
      expect(typeof s.desktop).toBe("string");

      const app = section(s.screen, /document/);
      await d.send("type", { ref: refIn(app, /textbox "Note text"/), text: "agent wrote this" });
      let r = await d.send("click", { ref: refIn(app, /button "Save" /) });
      expect(r.ok).toBe(true);
      let dlg = section(r.screen, /dialog .*\[kind=save\]/);
      expect(dlg).not.toBe("");
      r = await d.send("click", { ref: refIn(dlg, /button "(Save|OK)"/) });
      await expect.poll(() => status(t.app)).toMatch(/Saved .*note\.txt$/);
      expect(readFileSync(userData("notes", "note.txt"), "utf8")).toBe("agent wrote this");

      // File > Save through the menu message, then the keyboard shortcut.
      r = await d.send("menu", { path: ["File", "Save"] });
      expect(r.ok).toBe(true);
      expect(section(r.screen, /dialog .*\[kind=save\]/)).not.toBe("");
      r = await d.send("key", { keys: "Escape" });
      expect(section(r.screen, /dialog .*\[kind=save\]/)).toBe("");
      r = await d.send("key", { keys: "CmdOrCtrl+S" });
      expect(r.ok).toBe(true);
      expect(section(r.screen, /dialog .*\[kind=save\]/)).not.toBe("");
      await d.send("key", { keys: "Escape" });

      // Log, window and desktop messages.
      const log = await d.send("desktop_log", { kind: "dialog" });
      expect(log.log.some((e) => e.kind.startsWith("dialog."))).toBe(true);
      r = await d.send("window", { action: "maximize", window_id: "main" });
      expect(r.ok).toBe(true);
      expect(await t.page.locator('[data-part="window"][data-window-id="main"]').getAttribute("data-maximized")).toBe("true");
      r = await d.send("window", { action: "restore", window_id: "main" });
      r = await d.send("window", { action: "close", window_id: "nope" });
      expect(r.ok).toBe(false);
      expect(r.code).toBe("no_such_window");
      r = await d.send("set_desktop", { os: os === "linux" ? "windows" : "linux", dark: true });
      expect(r.ok).toBe(true);
      await expect.poll(() => t.page.locator('[data-part="desktop"]').getAttribute("data-os")).toBe(os === "linux" ? "windows" : "linux");
      d.close();
      await t.close();
    });

    test("right-click and double-click reach the app and the tray", async () => {
      const t = await open(os);
      await t.app.locator("#text").fill("x");
      await t.app.locator("#save").click();
      await confirmSave(t.page);
      await expect.poll(() => t.app.locator("#files li").count()).toBe(1);
      const d = driver(t.run); await d.ready;
      let s = await d.send("screen");
      const item = refIn(section(s.screen, /list "Saved notes"/), /listitem/);
      await d.send("click", { ref: item, count: 2 });
      await expect.poll(() => status(t.app)).toBe("Opened note.txt");
      await d.send("click", { ref: item, button: "right" });
      await expect.poll(() => status(t.app)).toBe("Context menu for note.txt");
      s = await d.send("screen");
      const tray = refIn(section(s.screen, /group/), /button/);
      const r = await d.send("click", { ref: tray, button: os === "mac" ? "left" : "right" });
      expect(r.ok).toBe(true);
      expect(await t.page.locator('[data-part="menu"]').count()).toBe(1);
      d.close();
      await t.close();
    });

    test("File > Quit through the agent ends the main process", async () => {
      const t = await open(os);
      const d = driver(t.run); await d.ready;
      await d.send("menu", { path: ["File", "Quit"] });
      await expect.poll(() => mainUp(t.run), { timeout: 10000 }).toBe(false);
      d.close();
      await t.close();
    });
  });
}

describe("who may connect to the agent channel", () => {
  test("a wrong token, a wrong Host and a wrong Origin are refused; the right credentials work", async () => {
    const t = await open("linux");
    await expect(driver(t.run, { token: "nope" }).ready).rejects.toMatchObject({ status: 401 });
    await expect(driver(t.run, { headers: { Host: "evil.example" } }).ready).rejects.toMatchObject({ status: 403 });
    await expect(driver(t.run, { headers: { Origin: "http://evil.example" } }).ready).rejects.toMatchObject({ status: 403 });
    const ok = driver(t.run); await ok.ready; expect((await ok.send("screen")).ok).toBe(true); ok.close();
    // The same rules on the main-process relay.
    const relay = (q, headers = {}) => new Promise((res) => { const w = new WebSocket(`ws://127.0.0.1:${t.run.port}/__shipvo/main?${q}`, { headers }); w.on("open", () => { w.close(); res(101); }); w.on("unexpected-response", (_r, x) => res(x.statusCode)); w.on("error", () => {}); });
    expect(await relay("role=main&token=nope")).toBe(401);
    expect(await relay(`role=page&token=${t.run.token}`, { Origin: "http://evil.example" })).toBe(403);
    await t.close();
  });
});

// ---- reload on save ----

describe("reload on save", () => {
  test("a renderer change reloads the page with it; a main-file change restarts the main process with one window", async () => {
    const t = await open("linux", { dir: null, extra: { build: BUILD } });
    expect(await t.app.locator("h1").textContent()).toBe("Notes");
    const html = readFileSync(join(work, "index.html"), "utf8");
    const mainSrc = readFileSync(join(work, "electron", "main.js"), "utf8");
    try {
      writeFileSync(join(work, "index.html"), html.replace("<h1>Notes</h1>", "<h1>Notes v2</h1>"));
      await expect.poll(() => t.page.frameLocator('[data-part="window"][data-window-id="main"] iframe').locator("h1").textContent(), { timeout: 30000 }).toBe("Notes v2");
      expect(await t.page.locator('[data-part="window"]').count()).toBe(1);

      writeFileSync(join(work, "electron", "main.js"), mainSrc.replace('title: "Notes"', 'title: "Notes restarted"'));
      await expect.poll(() => t.page.locator('[data-part="window-title"]').allTextContents(), { timeout: 30000 }).toEqual(["Notes restarted"]);
      await sleep(1000);
      expect(await t.page.locator('[data-part="window"]').count()).toBe(1);
      const f = t.page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
      await f.locator("#echo").click(); // IPC works against the restarted main process
      await expect.poll(() => f.locator("#echo-out").textContent()).toContain("mainSawDate");
    } finally {
      writeFileSync(join(work, "index.html"), html);
      writeFileSync(join(work, "electron", "main.js"), mainSrc);
    }
    await t.close();
  }, 90000);
});

// ---- the real command line ----

describe("the real CLI", () => {
  test("`shipvo run linux --no-open --dir ...` serves the desktop and drives the app", async () => {
    expect(cliBuilt).toBe(true);
    rmSync(join(work, ".shipvo", "userData"), { recursive: true, force: true });
    const child = spawn(process.execPath, [join(cliDir, "dist", "cli.js"), "run", "linux", "--no-open", "--dir", ".shipvo/desktop-dist"], { cwd: work, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
    try {
      const info = await (async () => {
        for (let i = 0; i < 150; i++) {
          if (/Simulated Linux desktop at/.test(out) && existsSync(join(work, ".shipvo", "run.json"))) return JSON.parse(readFileSync(join(work, ".shipvo", "run.json"), "utf8"));
          await sleep(200);
        }
        throw new Error("the CLI did not start:\n" + out);
      })();
      expect(info.platform).toBe("linux");
      expect(out).toMatch(/Main process:/);
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.goto(`http://127.0.0.1:${info.port}/`);
      const app = page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
      await expect.poll(() => app.locator("#main-platform").textContent(), { timeout: 20000 }).toBe("Main platform: linux");
      const d = driver({ port: info.port, token: info.token }); await d.ready;
      const s = await d.send("screen");
      expect(s.screen).toMatch(/button "Save"/);
      d.close();
      await page.close();
    } finally {
      child.kill();
      await new Promise((r) => { child.once("exit", r); setTimeout(r, 3000); });
    }
  }, 60000);
});
