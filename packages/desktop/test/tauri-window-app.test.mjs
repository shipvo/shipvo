import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./tauri-helpers/setup.mjs";
import { install, asWindow } from "./tauri-helpers/fake-host.mjs";

const win = await load("window.ts");
const wvw = await load("webviewWindow.ts");
const app = await load("app.ts");
const path = await load("path.ts");
const root = await load("index.ts");
const ev = await load("event.ts");

test("getCurrentWindow reads and changes the host window", async () => {
  const h = install("linux");
  const w = win.getCurrentWindow();
  assert.equal(w.label, "main");
  await w.setTitle("Hello");
  assert.equal(await w.title(), "Hello");
  await w.setSize(new win.LogicalSize(500, 400));
  const s = await w.innerSize();
  assert.deepEqual([s.width, s.height], [500, 400]);
  await w.setPosition(new win.PhysicalPosition(10, 20));
  const p = await w.outerPosition();
  assert.deepEqual([p.x, p.y], [10, 20]);
  await w.maximize();
  assert.equal(await w.isMaximized(), true);
  await w.unmaximize();
  assert.equal(await w.isMaximized(), false);
  await w.minimize();
  assert.equal(await w.isMinimized(), true);
  await w.unminimize();
  await w.hide();
  assert.equal(await w.isVisible(), false);
  await w.show();
  assert.equal(await w.isVisible(), true);
  await w.setFullscreen(true);
  assert.equal(await w.isFullscreen(), true);
  assert.equal(h.windows.get("main").title, "Hello");
  assert.equal(await w.scaleFactor(), 1);
});

test("new WebviewWindow creates a window; getByLabel and getAll find it; close removes it", async () => {
  const h = install("windows");
  const created = [];
  const child = new wvw.WebviewWindow("settings", { title: "Settings", width: 300, height: 200, url: "/app/settings.html", decorations: false });
  await child.once("tauri://created", () => created.push(1));
  await Promise.resolve();
  assert.equal(h.windows.get("settings").title, "Settings");
  assert.equal(h.windows.get("settings").opts.frameless, true);
  assert.equal((await wvw.WebviewWindow.getByLabel("settings")).label, "settings");
  assert.equal(await win.Window.getByLabel("nope"), null);
  assert.deepEqual((await win.getAllWindows()).map((x) => x.label).sort(), ["main", "settings"]);
  await child.close();
  assert.equal(h.windows.get("settings"), null);
  assert.equal(wvw.getCurrentWebviewWindow().label, "main");
});

test("tauri://created reaches a once() registered right after construction", async () => {
  install("linux");
  const w = new wvw.WebviewWindow("late", {});
  let fired = false;
  await w.once("tauri://created", () => (fired = true));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(fired, true);
});

test("onCloseRequested can prevent close", async () => {
  const h = install("linux");
  const w = win.getCurrentWindow();
  const un = await w.onCloseRequested((e) => e.preventDefault());
  await w.close();
  assert.ok(h.windows.get("main"));
  un();
  await w.close();
  assert.equal(h.windows.get("main"), null);
});

test("onResized, onMoved and onFocusChanged fire from host changes", async () => {
  const h = install("linux");
  new win.Window("b", {});
  const w = win.getCurrentWindow();
  const got = [];
  await w.onResized((e) => got.push(["resize", e.payload.width]));
  await w.onMoved((e) => got.push(["move", e.payload.x]));
  await w.onFocusChanged((e) => got.push(["focus", e.payload]));
  h.windows.setBounds("main", { width: 640, height: 480 });
  h.windows.setBounds("main", { x: 55 });
  h.windows.focus("main");
  assert.deepEqual(got, [["resize", 640], ["move", 55], ["focus", true]]);
});

test("dpi classes convert", () => {
  assert.equal(new win.LogicalSize(10, 20).toPhysical(2).width, 20);
  assert.equal(new win.PhysicalPosition({ x: 4, y: 2 }).toLogical(2).x, 2);
});

test("app info", async () => {
  install("mac", { app: "Notes" });
  assert.equal(await app.getName(), "Notes");
  assert.equal(typeof (await app.getVersion()), "string");
  assert.match(await app.getTauriVersion(), /^2\./);
  assert.equal(await app.getIdentifier(), "dev.shipvo.notes");
});

const B = String.fromCharCode(92);
const CASES = {
  windows: { home: "C:\\Users\\me", sep: "\\", join: "C:\\Users\\me\\a\\b.txt", docs: "C:\\Users\\me\\Documents", data: "C:\\Users\\me\\AppData\\Roaming\\My App" },
  mac: { home: "/Users/me", sep: "/", join: "/Users/me/a/b.txt", docs: "/Users/me/Documents", data: "/Users/me/Library/Application Support/My App" },
  linux: { home: "/home/me", sep: "/", join: "/home/me/a/b.txt", docs: "/home/me/Documents", data: "/home/me/.config/My App" },
};
for (const [os, c] of Object.entries(CASES)) {
  test(`path on ${os}`, async () => {
    install(os);
    assert.equal(await path.homeDir(), c.home);
    assert.equal(await path.documentDir(), c.docs);
    const id = "dev.shipvo.my-app";
    const dirs = { windows: ["C:"+B+"Users"+B+"me"+B+"AppData"+B+"Roaming", "C:"+B+"Users"+B+"me"+B+"AppData"+B+"Local"], mac: ["/Users/me/Library/Application Support"], linux: ["/home/me/.local/share"] }[os];
    assert.equal(await path.appDataDir(), dirs[0] + c.sep + id);
    assert.equal(await path.appLocalDataDir(), (dirs[1] ?? dirs[0]) + c.sep + id);
    if (os === "linux") assert.equal(await path.appConfigDir(), "/home/me/.config/" + id);
    // folders Tauri does not have on this OS reject
    if (os !== "linux") await assert.rejects(path.runtimeDir(), /not available/);
    if (os === "windows") await assert.rejects(path.fontDir(), /not available/);
    if (os === "mac") await assert.rejects(path.templateDir(), /not available/);
    assert.equal(path.sep(), c.sep);
    assert.equal(await path.join(c.home, "a", "..", "a", "b.txt"), c.join);
    assert.equal(await path.basename(c.join), "b.txt");
    assert.equal(await path.basename(c.join, ".txt"), "b");
    assert.equal(await path.extname(c.join), "txt");
    assert.equal(await path.dirname(c.join), c.home + c.sep + "a");
    assert.equal(await path.isAbsolute(c.home), true);
    assert.equal(await path.isAbsolute("rel"), false);
    assert.ok((await path.downloadDir()).endsWith("Downloads"));
  });
}

test("root index exports the namespaces and invoke", () => {
  for (const k of ["app", "core", "dpi", "event", "menu", "mocks", "path", "tray", "webview", "webviewWindow", "window"]) {
    assert.equal(typeof root[k], "object", k);
  }
  assert.equal(typeof root.invoke, "function");
  assert.equal(root.core.invoke, root.invoke);
  assert.equal(typeof root.window.getCurrentWindow, "function");
  assert.equal(typeof root.event.listen, "function");
  assert.equal(typeof root.menu.Menu, "function");
  assert.equal(typeof root.tray.TrayIcon, "function");
});

test("identifier comes from the Vite plugin's config when it is given", async () => {
  install("linux");
  globalThis.__SHIPVO_TAURI_CONFIG__ = { identifier: "com.example.notes", productName: "Notes", version: "1.2.3", tauriVersion: "2.4.0" };
  try {
    assert.equal(await app.getIdentifier(), "com.example.notes");
    assert.equal(await app.getName(), "Notes");
    assert.equal(await app.getVersion(), "1.2.3");
    assert.equal(await app.getTauriVersion(), "2.4.0");
    assert.equal(await path.appDataDir(), "/home/me/.local/share/com.example.notes");
  } finally {
    delete globalThis.__SHIPVO_TAURI_CONFIG__;
  }
});

test("Window.getAll and WebviewWindow.getAll return promises", async () => {
  install("linux");
  const a = win.Window.getAll();
  assert.ok(a instanceof Promise);
  assert.equal((await a).length, 1);
  const b = wvw.WebviewWindow.getAll();
  assert.ok(b instanceof Promise);
  assert.equal((await b)[0] instanceof wvw.WebviewWindow, true);
  assert.ok(win.getAllWindows() instanceof Promise);
  assert.ok(wvw.getAllWebviewWindows() instanceof Promise);
});

test("Window.emit is global, except tauri://created", async () => {
  install("linux");
  new win.Window("b", {});
  const got = [];
  asWindow("b");
  await ev.listen("note", (e) => got.push(e.payload));
  asWindow("main");
  await win.getCurrentWindow().emit("note", 1);
  assert.deepEqual(got, [1]);
  await win.getCurrentWindow().emitTo("main", "note", 2);
  assert.deepEqual(got, [1]);
  await ev.emitTo({ kind: "App" }, "note", 3);
  assert.deepEqual(got, [1]);
});

test("event names outside the documented set are rejected", async () => {
  install("linux");
  await assert.rejects(ev.emit("my.event"), /not a valid event name/);
  await assert.rejects(ev.listen("bad name", () => {}), /not a valid event name/);
  await ev.emit("ok-name/with:parts_1");
  assert.equal(ev.TauriEvent.WINDOW_RESUMED, "tauri://resumed");
});

test("window events carry Physical sizes and positions", async () => {
  const h = install("linux");
  const w = win.getCurrentWindow();
  let size, at;
  await w.onResized((e) => (size = e.payload));
  await w.onMoved((e) => (at = e.payload));
  h.windows.setBounds("main", { width: 300, height: 200 });
  h.windows.setBounds("main", { x: 9, y: 8 });
  assert.ok(size instanceof win.PhysicalSize);
  assert.ok(at instanceof win.PhysicalPosition);
});

test("new window methods exist and remember their flags", async () => {
  install("mac");
  const w = win.getCurrentWindow();
  await w.setEnabled(false);
  assert.equal(await w.isEnabled(), false);
  await w.setClosable(false);
  assert.equal(await w.isClosable(), false);
  await w.setMinimizable(false);
  assert.equal(await w.isMinimizable(), false);
  await w.setBadgeCount(3);
  await w.setBadgeLabel("3");
  await w.setAlwaysOnBottom(true);
  await w.clearEffects();
  await w.setCursorIcon("pointer");
  await w.setSimpleFullscreen(false);
  const m = await win.primaryMonitor();
  assert.ok(m.workArea.size.height < m.size.height);
});

test("close uses the host's vetoable close when it has one", async () => {
  const h = install("linux");
  const handlers = [];
  h.windows.onCloseRequested = (id, fn) => { handlers.push([id, fn]); return () => {}; };
  let destroyed = null;
  h.windows.destroy = (id) => { destroyed = id; };
  const w = win.getCurrentWindow();
  await w.onCloseRequested((e) => e.preventDefault());
  assert.equal(handlers.length, 1);
  assert.equal(await handlers[0][1](), false);
  await w.onCloseRequested(() => {});
  assert.equal(await handlers[1][1](), undefined);
  await w.destroy();
  assert.equal(destroyed, "main");
});
