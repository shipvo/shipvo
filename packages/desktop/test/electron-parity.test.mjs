// Behaviour the real Electron has and the first version of the stand-ins lacked (see docs/design/desktop-native-study.md).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { encode, decode, assertCloneable } from "../src/electron/clone.ts";
import { fakeHost } from "./electron-helpers/fake-host.mjs";
import { pageMain } from "../src/main-host/page-script.mjs";

const main = await import("../src/electron/main.ts");
const { app, BrowserWindow, ipcMain, dialog, Menu, Tray, screen, nativeTheme } = main;
const tick = () => new Promise((r) => setImmediate(r));

let sent, push, exits, syncCalls;
function connect({ os = "windows", sync = null } = {}) {
  sent = []; exits = []; syncCalls = [];
  const conn = {
    send(m) {
      sent.push(m);
      if (m.t === "req") queueMicrotask(() => push({ t: "res", id: m.id, ok: true, result: m.method === "win.create" ? { id: m.params.id, title: "", x: 0, y: 0, width: 800, height: 600, focused: true, minimized: false, maximized: false, fullscreen: false, visible: true, url: "/app/" } : null }));
    },
    onMessage(cb) { push = cb; },
  };
  if (sync) conn.sendSync = (m) => { syncCalls.push(m); return sync(m); };
  main.connectMain(conn, { os, projectDir: "/proj", userData: "/proj/.shipvo/userData", appName: "Notes", appVersion: "1" }, { exit: (c) => exits.push(c) });
  push({ t: "page.hello", initial: true, snapshot: { dark: false, screen: { width: 1280, height: 800 } } });
}
const reqs = (m) => sent.filter((x) => x.t === "req" && x.method === m);
beforeEach(() => connect());

test("IPC values keep their types: Date, Map, Set, typed arrays, Buffer, BigInt, undefined, -0, NaN, nested", () => {
  const value = { d: new Date(86400000), m: new Map([["a", new Set([1, 2])]]), b: Buffer.from("hey"), f: new Float32Array([1.5, 2.5]), n: 10n, u: undefined, z: -0, nan: NaN, inf: Infinity, nest: [{ deep: new Date(1) }], re: /a+/gi, ab: new Uint8Array([1, 2]).buffer, tagged: { $shipvo: "x" } };
  const back = decode(JSON.parse(JSON.stringify(encode(value))));
  assert.ok(back.d instanceof Date && back.d.getTime() === 86400000);
  assert.deepEqual([...back.m.get("a")], [1, 2]);
  assert.ok(back.b instanceof Uint8Array && Buffer.from(back.b).toString() === "hey");
  assert.ok(back.f instanceof Float32Array && back.f[1] === 2.5);
  assert.equal(back.n, 10n);
  assert.ok("u" in back && back.u === undefined);
  assert.ok(Object.is(back.z, -0)); assert.ok(Number.isNaN(back.nan)); assert.equal(back.inf, Infinity);
  assert.equal(back.nest[0].deep.getTime(), 1);
  assert.equal(back.re.flags, "gi");
  assert.equal(back.ab.byteLength, 2);
  assert.deepEqual(back.tagged, { $shipvo: "x" });
});

test("functions, Symbols, Promises and cycles throw DataCloneError", () => {
  for (const bad of [() => 1, Symbol("s"), Promise.resolve(), { f() {} }]) assert.throws(() => assertCloneable([bad]), { name: "DataCloneError" });
  const cyc = {}; cyc.self = cyc;
  assert.throws(() => assertCloneable([cyc]), { name: "DataCloneError" });
});

test("the page script's copy of the codec agrees with clone.ts", async () => {
  const host = fakeHost();
  class WS { constructor() { this.readyState = 0; } send() {} close() {} }
  const g = { __SHIPVO_DESKTOP_HOST__: host, WebSocket: WS, location: { protocol: "http:", host: "h", search: "" }, setTimeout() {}, setInterval: () => 1, clearInterval() {}, btoa, atob };
  host.windows.create({ id: "main" });
  pageMain(g);
  const { encode: pe, decode: pd } = g.__SHIPVO_MAIN_PAGE_CODEC__;
  const v = { d: new Date(5), m: new Map([[1, new Set(["x"])]]), b: new Uint8Array([9]), u: undefined, n: 3n, z: -0, o: { $shipvo: 1 } };
  assert.deepEqual(JSON.parse(JSON.stringify(pe(v))), JSON.parse(JSON.stringify(encode(v))));
  assert.deepEqual(decode(JSON.parse(JSON.stringify(pe(v)))), pd(JSON.parse(JSON.stringify(encode(v)))));
  assert.throws(() => pe([() => 1]), { name: "DataCloneError" });
});

test("webContents.send with a function throws; handler results keep their types", async () => {
  const w = new BrowserWindow();
  assert.throws(() => w.webContents.send("x", () => 1), { name: "DataCloneError" });
  main.startMain();
  ipcMain.handle("when", () => new Date(7));
  push({ t: "ipc.invoke", id: 1, windowId: "main", channel: "when", args: [] });
  await tick();
  assert.ok(sent.find((m) => m.t === "ipc.result").result instanceof Date);
});

test("connectMainText sends and receives encoded text", () => {
  const out = []; let cb;
  main.connectMainText({ send: (t) => out.push(JSON.parse(t)), onMessage: (c) => { cb = c; } }, { os: "linux", projectDir: "/p", userData: "/p/u", appName: "A", appVersion: "1" });
  assert.equal(out[0].t, "main.hello");
  cb(JSON.stringify(encode({ t: "page.hello", initial: true, snapshot: {} })));
  main.startMain();
  ipcMain.handle("date", () => new Date(3));
  cb(JSON.stringify(encode({ t: "ipc.invoke", id: 5, windowId: "main", channel: "date", args: [new Map([[1, 2]])] })));
  return tick().then(() => {
    const res = out.find((m) => m.t === "ipc.result");
    assert.equal(res.result.$shipvo, "Date");
  });
});

test("dialog.show*Sync block on the page's answer and return Electron's shapes", () => {
  connect({ sync: (m) => ({ t: "res", id: m.id, ok: true, result: m.method === "dialog.open" ? ["/a.txt"] : m.method === "dialog.save" ? null : { response: 1, checked: false } }) });
  assert.deepEqual(dialog.showOpenDialogSync({ title: "t" }), ["/a.txt"]);
  assert.equal(dialog.showSaveDialogSync({}), undefined);
  assert.equal(dialog.showMessageBoxSync({ message: "m", buttons: ["a", "b"] }), 1);
  assert.deepEqual(syncCalls.map((m) => m.method), ["dialog.open", "dialog.save", "dialog.message"]);
  connect({ sync: () => null });
  assert.throws(() => dialog.showMessageBoxSync({ message: "x" }), /did not answer/);
});

test("close: the user's close request runs the app's close handler, which can veto", async () => {
  const w = new BrowserWindow(); await tick();
  let prevent = true;
  w.on("close", (e) => { if (prevent) e.preventDefault(); });
  push({ t: "close.request", id: 1, windowId: "main" });
  assert.deepEqual(sent.find((m) => m.t === "close.reply"), { t: "close.reply", id: 1, allow: false });
  prevent = false;
  push({ t: "close.request", id: 2, windowId: "main" });
  assert.equal(sent.filter((m) => m.t === "close.reply")[1].allow, true);
  push({ t: "close.request", id: 3, windowId: "nope" });
  assert.equal(sent.filter((m) => m.t === "close.reply")[2].allow, true);
});

test("destroy() skips the close event and asks the host to destroy", async () => {
  const w = new BrowserWindow(); await tick();
  let closes = 0; w.on("close", () => closes++);
  w.destroy();
  await tick();
  assert.equal(closes, 0);
  assert.equal(reqs("win.call").at(-1).params.fn, "destroy");
});

test("app.quit: before-quit, each window's close, then will-quit and quit; a veto cancels; no window-all-closed", async () => {
  const w = new BrowserWindow(); await tick();
  const order = [];
  app.on("before-quit", () => order.push("before-quit")); app.on("will-quit", () => order.push("will-quit")); app.on("quit", () => order.push("quit"));
  app.on("window-all-closed", () => order.push("window-all-closed"));
  w.on("close", (e) => { order.push("close"); if (w.veto) e.preventDefault(); });
  w.veto = true;
  app.quit();
  assert.deepEqual(order, ["before-quit", "close"]);
  assert.deepEqual(exits, []);
  w.veto = false; order.length = 0;
  app.quit();
  assert.deepEqual(order, ["before-quit", "close"], "waits for the window to go");
  await tick();
  assert.equal(reqs("win.call").at(-1).params.fn, "destroy");
  push({ t: "evt", name: "window", data: { action: "close", id: "main", info: {} } });
  assert.deepEqual(order, ["before-quit", "close", "will-quit", "quit"]);
  assert.deepEqual(exits, [0]);
});

test("app.exit skips before-quit and will-quit", () => {
  const order = [];
  app.on("before-quit", () => order.push("b")); app.on("will-quit", () => order.push("w")); app.on("quit", () => order.push("q"));
  app.exit(3);
  assert.deepEqual(order, ["q"]);
  assert.deepEqual(exits, [3]);
});

test("activate comes from the desktop; a mac app with no windows keeps running", async () => {
  connect({ os: "mac" });
  const w = new BrowserWindow(); await tick();
  app.on("window-all-closed", () => {});
  let got;
  app.on("activate", (e, has) => { got = has; });
  push({ t: "evt", name: "window", data: { action: "close", id: "main", info: {} } });
  assert.equal(w.isDestroyed(), true);
  assert.deepEqual(exits, []);
  push({ t: "evt", name: "app.event", data: { name: "activate", args: [false] } });
  assert.equal(got, false);
});

test("Tray emits click, right-click and double-click, and has popUpContextMenu and getBounds", async () => {
  const tray = new Tray("i.png"); await tick();
  const got = [];
  for (const n of ["click", "right-click", "double-click"]) tray.on(n, (e, bounds) => got.push([n, typeof bounds.width]));
  for (const name of ["click", "right-click", "double-click"]) push({ t: "evt", name: "tray.event", data: { id: "tray1", name } });
  assert.deepEqual(got, [["click", "number"], ["right-click", "number"], ["double-click", "number"]]);
  tray.popUpContextMenu(); await tick();
  assert.equal(reqs("tray.popup")[0].params.id, "tray1");
  assert.equal(typeof tray.getBounds().x, "number");
});

test("the default application menu exists until the app sets its own, per OS", async () => {
  const names = (m) => m.items.map((i) => i.label || i.role);
  assert.deepEqual(names(Menu.getApplicationMenu()), ["File", "editMenu", "viewMenu", "windowMenu"]);
  assert.equal(Menu.getApplicationMenu().items[0].submenu.items[0].role, "quit");
  connect({ os: "mac" });
  const mac = Menu.getApplicationMenu();
  assert.equal(mac.items[0].label, "Notes");
  const labels = mac.items[0].submenu.items.map((i) => i.label).filter(Boolean);
  assert.ok(labels.includes("Quit Notes") && labels.includes("Hide Notes") && labels.includes("About Notes"));
  assert.equal(mac.items[0].submenu.items.at(-1).accelerator, "Command+Q");
  main.startMain(); await tick(); await tick();
  assert.equal(reqs("menu.setApplication").length, 1, "the default is sent when the app set none");
  connect();
  Menu.setApplicationMenu(null);
  assert.equal(Menu.getApplicationMenu(), null, "null still means no menu");
  main.startMain(); await tick(); await tick();
  assert.equal(reqs("menu.setApplication").length, 1, "only the app's own call");
});

test("screen uses each skin's work area and the pointer position", () => {
  assert.deepEqual(screen.getPrimaryDisplay().workArea, { x: 0, y: 0, width: 1280, height: 752 });
  connect({ os: "mac" });
  assert.deepEqual(screen.getPrimaryDisplay().workArea, { x: 0, y: 24, width: 1280, height: 700 });
  connect({ os: "linux" });
  assert.deepEqual(screen.getPrimaryDisplay().workArea, { x: 0, y: 28, width: 1280, height: 712 });
  push({ t: "evt", name: "pointer", data: { x: 40, y: 50 } });
  assert.deepEqual(screen.getCursorScreenPoint(), { x: 40, y: 50 });
});

test("themeSource = 'system' asks the desktop to follow itself again", () => {
  nativeTheme.themeSource = "dark";
  assert.equal(nativeTheme.shouldUseDarkColors, true);
  nativeTheme.themeSource = "system";
  assert.deepEqual(reqs("theme.set").at(-1).params, { source: "system" });
});

test("isLoading, insertCSS and setZoomFactor go to the window", async () => {
  const w = new BrowserWindow(); await tick();
  const p = w.loadURL("http://localhost:5173/");
  assert.equal(w.webContents.isLoading(), true);
  await p;
  push({ t: "evt", name: "window.loaded", data: { id: "main" } });
  assert.equal(w.webContents.isLoading(), false);
  const key = await w.webContents.insertCSS("a{color:red}");
  assert.match(key, /^shipvo-css-/);
  w.webContents.setZoomFactor(1.25);
  assert.equal(w.webContents.getZoomFactor(), 1.25);
  await tick();
  const execs = reqs("win.call").filter((r) => r.params.fn === "exec");
  assert.equal(execs.length, 2);
});

test("a window with a user close request asks the main process through the page script", async () => {
  const host = fakeHost();
  const handlers = {};
  host.windows.onCloseRequested = (id, h) => { handlers[id] = h; };
  class WS { constructor() { WS.last = this; this.readyState = 1; this.sent = []; queueMicrotask(() => this.onopen?.()); } send(t) { this.sent.push(JSON.parse(t)); } close() {} }
  const g = { __SHIPVO_DESKTOP_HOST__: host, WebSocket: WS, location: { protocol: "http:", host: "h", search: "" }, setTimeout() {}, setInterval: () => 1, clearInterval() {}, btoa, atob };
  host.windows.create({ id: "main" });
  pageMain(g);
  await tick();
  const ws = WS.last;
  ws.onmessage({ data: JSON.stringify({ t: "main.hello", reply: true }) });
  assert.equal(typeof handlers.main, "function");
  const answer = handlers.main();
  const asked = ws.sent.find((m) => m.t === "close.request");
  assert.equal(asked.windowId, "main");
  ws.onmessage({ data: JSON.stringify({ t: "close.reply", id: asked.id, allow: false }) });
  assert.equal(await answer, false);
  ws.onmessage({ data: JSON.stringify({ t: "main.bye" }) });
  assert.equal(handlers.main(), true, "no main process: closing goes ahead");
});
