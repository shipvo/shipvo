import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const main = await import("../src/electron/main.ts");
const { app, BrowserWindow, ipcMain, dialog, Menu, MenuItem, Tray, Notification, shell, clipboard, nativeTheme, globalShortcut, screen } = main;

let sent, push, exits, respond;
const tick = () => new Promise((r) => setImmediate(r));
/** Connects the stand-in to a fake page. `respond(req)` returns the result for each request. */
function connect({ os = "windows", answer = () => null, hello = true } = {}) {
  sent = []; exits = [];
  respond = answer;
  main.connectMain({
    send(m) {
      sent.push(m);
      if (m.t === "req") queueMicrotask(() => { try { push({ t: "res", id: m.id, ok: true, result: respond(m) }); } catch (e) { push({ t: "res", id: m.id, ok: false, error: e.message }); } });
    },
    onMessage(cb) { push = cb; },
  }, { os, projectDir: "/proj", userData: "/proj/.shipvo/userData", appName: "Notes", appVersion: "1.2.3" }, { exit: (c) => exits.push(c) });
  if (hello) push({ t: "page.hello", initial: true, snapshot: { dark: false, locale: "en-US", screen: { width: 1280, height: 800 }, clipboard: "" } });
}
const reqs = (method) => sent.filter((m) => m.t === "req" && (!method || m.method === method));
const infoFor = (p) => ({ id: p.id, title: p.options?.title ?? "", x: 10, y: 20, width: p.options?.width ?? 800, height: p.options?.height ?? 600, focused: true, minimized: false, maximized: false, fullscreen: false, visible: true, url: "/app/" });
const stdAnswer = (m) => (m.method === "win.create" ? infoFor(m.params) : m.method === "win.call" ? null : null);

beforeEach(() => { connect({ answer: stdAnswer }); });

test("it says hello first and answers the page's hello", () => {
  assert.deepEqual(sent[0], { t: "main.hello", reply: false });
  assert.deepEqual(sent[1], { t: "main.hello", reply: true });
  const n = sent.length;
  push({ t: "page.hello", initial: false, snapshot: {} });
  assert.equal(sent.length, n, "a non-initial hello is not answered again");
});

test("requests wait until the page says hello", async () => {
  connect({ answer: stdAnswer, hello: false });
  new BrowserWindow({ width: 500, height: 400 });
  assert.equal(reqs().length, 0);
  push({ t: "page.hello", initial: true, snapshot: {} });
  assert.equal(reqs("win.create").length, 1);
});

test("BrowserWindow turns Electron options into a window request", async () => {
  const w = new BrowserWindow({ width: 640, height: 480, x: 30, y: 40, minWidth: 300, minHeight: 200, title: "Notes", frame: false, resizable: false, show: false, modal: true });
  const [req] = reqs("win.create");
  assert.equal(req.params.id, "main");
  assert.deepEqual(req.params.options, { title: "Notes", width: 640, height: 480, resizable: false, frameless: true, modal: true, show: false, x: 30, y: 40, minWidth: 300, minHeight: 200 });
  await tick();
  assert.equal(w.id, 1);
  assert.deepEqual(w.getBounds(), { x: 10, y: 20, width: 640, height: 480 }, "bounds come from the page's answer");
  assert.equal(w.getTitle(), "Notes");
  const child = new BrowserWindow({ parent: w });
  assert.equal(reqs("win.create")[1].params.id, "win2");
  assert.equal(reqs("win.create")[1].params.options.parent, "main");
  assert.equal(child.getParentWindow(), w);
  assert.deepEqual(BrowserWindow.getAllWindows(), [w, child]);
  assert.equal(BrowserWindow.fromId(w.id), w);
  assert.equal(BrowserWindow.fromWebContents(w.webContents), w);
});

test("loadURL maps a dev server or file url to the app build; loadFile too", async () => {
  const w = new BrowserWindow();
  await tick();
  await w.loadURL("http://localhost:5173/");
  await w.loadURL("http://127.0.0.1:3000/settings?tab=2#top");
  await w.loadURL("https://example.com/page");
  await w.loadFile("C:\\proj\\dist\\index.html");
  await w.loadFile("/proj/dist/pages/about.html", { query: { a: "1" }, hash: "x" });
  const loads = reqs("win.call").filter((r) => r.params.fn === "load").map((r) => r.params.args[0]);
  assert.deepEqual(loads, ["shipvo:app", "shipvo:appsettings?tab=2#top", "https://example.com/page", "shipvo:app", "shipvo:apppages/about.html?a=1#x"]);
  assert.equal(main.mapUrl("about:blank"), "about:blank");
});

test("window methods call the page; page window events update state and fire Electron events", async () => {
  const w = new BrowserWindow({ width: 600, height: 400 });
  await tick();
  w.setTitle("Hi"); w.maximize(); w.minimize(); w.show(); w.hide(); w.focus(); w.setBounds({ width: 700 }); w.setFullScreen(true); w.restore();
  await tick();
  const fns = reqs("win.call").map((r) => r.params.fn);
  assert.deepEqual(fns, ["setTitle", "maximize", "minimize", "show", "hide", "focus", "setBounds", "setFullScreen", "restore"]);
  assert.equal(w.getBounds().width, 700);

  const events = [];
  for (const name of ["focus", "blur", "maximize", "minimize", "restore", "resize", "moved", "closed", "ready-to-show", "enter-full-screen"]) w.on(name, () => events.push(name));
  const ev = (action, info = {}) => push({ t: "evt", name: "window", data: { action, id: "main", info: { id: "main", title: "Hi", x: 1, y: 2, width: 700, height: 400, focused: false, minimized: false, maximized: false, fullscreen: false, visible: true, url: "/app/", ...info } } });
  ev("focus", { focused: true });
  assert.equal(w.isFocused(), true);
  ev("blur");
  ev("maximize", { maximized: true });
  assert.equal(w.isMaximized(), true);
  ev("minimize", { minimized: true });
  assert.equal(w.isMinimized(), true);
  ev("restore");
  ev("resize", { width: 900 });
  assert.equal(w.getSize()[0], 900);
  ev("move", { x: 5 });
  assert.equal(w.getPosition()[0], 5);
  ev("fullscreen", { fullscreen: true });
  push({ t: "evt", name: "window.loaded", data: { id: "main" } });
  assert.deepEqual(events, ["focus", "blur", "maximize", "minimize", "restore", "resize", "moved", "enter-full-screen", "ready-to-show"]);
});

test("webContents.send goes to the window, and webContents events follow the page's load", async () => {
  const w = new BrowserWindow();
  const events = [];
  w.webContents.on("did-finish-load", () => events.push("did-finish-load"));
  w.webContents.on("dom-ready", () => events.push("dom-ready"));
  w.webContents.send("update", { n: 1 }, "x");
  assert.deepEqual(sent.at(-1), { t: "ipc.to", windowId: "main", channel: "update", args: [{ n: 1 }, "x"] });
  push({ t: "evt", name: "window.loaded", data: { id: "main" } });
  assert.deepEqual(events, ["dom-ready", "did-finish-load"]);
  assert.equal(w.webContents.isDestroyed(), false);
});

test("closing: close can be prevented; the last window closing quits the app unless the app listens", async () => {
  const w = new BrowserWindow();
  await tick();
  w.once("close", (e) => e.preventDefault());
  w.close();
  await tick();
  assert.equal(reqs("win.call").filter((r) => r.params.fn === "destroy").length, 0);
  w.close();
  await tick();
  assert.equal(reqs("win.call").filter((r) => r.params.fn === "destroy").length, 1);

  let closed = false, quit = false;
  w.on("closed", () => { closed = true; });
  app.on("quit", () => { quit = true; });
  push({ t: "evt", name: "window", data: { action: "close", id: "main", info: {} } });
  assert.equal(closed, true);
  assert.equal(w.isDestroyed(), true);
  assert.equal(BrowserWindow.getAllWindows().length, 0);
  assert.deepEqual(exits, [0]);
  assert.equal(quit, true);
  assert.ok(sent.some((m) => m.t === "main.bye"));
});

test("window-all-closed with a listener keeps the app running", async () => {
  new BrowserWindow(); await tick();
  let fired = 0;
  app.on("window-all-closed", () => { fired++; });
  push({ t: "evt", name: "window", data: { action: "close", id: "main", info: {} } });
  assert.equal(fired, 1);
  assert.deepEqual(exits, []);
  const again = new BrowserWindow();
  assert.equal(reqs("win.create").at(-1).params.id, "main", "main is free again");
  assert.ok(again);
});

test("ipc that arrives before the app is ready waits for ready", async () => {
  ipcMain.handle("early", () => "answered");
  push({ t: "ipc.invoke", id: 40, windowId: "main", channel: "early", args: [] });
  await tick();
  assert.equal(sent.some((m) => m.t === "ipc.result"), false, "nothing answered yet");
  main.startMain();
  await tick();
  assert.deepEqual(sent.find((m) => m.t === "ipc.result"), { t: "ipc.result", id: 40, ok: true, result: "answered" });
});

test("ipcMain.handle answers ipcRenderer.invoke", async () => {
  main.startMain();
  ipcMain.handle("add", (event, a, b) => a + b);
  ipcMain.handle("who", (event) => event.sender.id);
  ipcMain.handle("none", () => undefined);
  ipcMain.handle("fail", () => { throw new Error("bad input"); });
  ipcMain.handle("async", async () => ({ ok: true }));
  push({ t: "ipc.invoke", id: 1, windowId: "main", channel: "add", args: [2, 3] });
  push({ t: "ipc.invoke", id: 2, windowId: "main", channel: "fail", args: [] });
  push({ t: "ipc.invoke", id: 3, windowId: "main", channel: "missing", args: [] });
  push({ t: "ipc.invoke", id: 4, windowId: "main", channel: "async", args: [] });
  push({ t: "ipc.invoke", id: 5, windowId: "main", channel: "none", args: [] });
  await tick();
  const results = Object.fromEntries(sent.filter((m) => m.t === "ipc.result").map((m) => [m.id, m]));
  assert.deepEqual(results[1], { t: "ipc.result", id: 1, ok: true, result: 5 });
  assert.deepEqual(results[2], { t: "ipc.result", id: 2, ok: false, error: "Error: bad input" });
  assert.deepEqual(results[3], { t: "ipc.result", id: 3, ok: false, error: "Error: No handler registered for 'missing'" });
  assert.deepEqual(results[4].result, { ok: true });
  assert.equal(results[5].result, undefined);
  assert.ok(sent.some((m) => m.t === "log" && m.kind === "ipc.unhandled" && m.detail.channel === "missing"));
  assert.throws(() => ipcMain.handle("add", () => 1), /second handler/);
  ipcMain.removeHandler("add");
  ipcMain.handle("add", () => 1);
});

test("ipcMain.on gets ipcRenderer.send and can reply to the sender", async () => {
  main.startMain();
  const w = new BrowserWindow();
  ipcMain.on("hello", (event, name) => { event.reply("greeting", `hi ${name}`); });
  push({ t: "ipc.send", windowId: "main", channel: "hello", args: ["Ann"] });
  assert.deepEqual(sent.at(-1), { t: "ipc.to", windowId: "main", channel: "greeting", args: ["hi Ann"] });
  push({ t: "ipc.send", windowId: "main", channel: "nobody", args: [] });
  assert.ok(sent.some((m) => m.t === "log" && m.kind === "ipc.unhandled" && m.detail.channel === "nobody"));
  ipcMain.once("one", () => {});
  assert.ok(w);
});

test("dialog.showOpenDialog resolves { canceled, filePaths } and passes the options on", async () => {
  respond = (m) => (m.method === "dialog.open" ? (m.params.title === "cancel" ? null : ["/a.txt", "/b.txt"]) : stdAnswer(m));
  const win = new BrowserWindow();
  const ok = await dialog.showOpenDialog({ title: "Pick", defaultPath: "/home", filters: [{ name: "Text", extensions: ["txt"] }], properties: ["openFile", "multiSelections"] });
  assert.deepEqual(ok, { canceled: false, filePaths: ["/a.txt", "/b.txt"] });
  assert.deepEqual(reqs("dialog.open")[0].params.filters, [{ name: "Text", extensions: ["txt"] }]);
  assert.deepEqual(reqs("dialog.open")[0].params.properties, ["openFile", "multiSelections"]);
  assert.deepEqual(await dialog.showOpenDialog(win, { title: "cancel" }), { canceled: true, filePaths: [] });
  assert.equal(reqs("dialog.open")[1].params.windowId, "main");
});

test("dialog.showSaveDialog resolves { canceled, filePath }", async () => {
  respond = (m) => (m.method === "dialog.save" ? (m.params.title === "cancel" ? null : "/out.txt") : null);
  assert.deepEqual(await dialog.showSaveDialog({ title: "Save" }), { canceled: false, filePath: "/out.txt" });
  assert.deepEqual(await dialog.showSaveDialog({ title: "cancel" }), { canceled: true, filePath: "" });
});

test("dialog.showMessageBox resolves { response, checkboxChecked }", async () => {
  respond = (m) => ({ response: 1, checked: true });
  const r = await dialog.showMessageBox({ type: "question", buttons: ["No", "Yes"], defaultId: 1, cancelId: 0, title: "T", message: "Sure?", detail: "d", checkboxLabel: "Remember" });
  assert.deepEqual(r, { response: 1, checkboxChecked: true });
  const p = reqs("dialog.message")[0].params;
  assert.deepEqual([p.type, p.buttons, p.defaultId, p.cancelId, p.message, p.detail, p.checkboxLabel], ["question", ["No", "Yes"], 1, 0, "Sure?", "d", "Remember"]);
  dialog.showErrorBox("Oops", "Details");
  assert.equal(reqs("dialog.message")[1].params.type, "error");
  assert.throws(() => dialog.showOpenDialogSync({}), /cannot block/);
});

test("a menu item's click function stays here and runs when the page reports the item chosen", async () => {
  const log = [];
  const menu = Menu.buildFromTemplate([
    { label: "File", submenu: [
      { label: "Save", accelerator: "CmdOrCtrl+S", click: (item, win, ev) => log.push(["save", item.label, win === null || win instanceof BrowserWindow]) },
      { type: "separator" },
      { label: "Autosave", type: "checkbox", checked: false, click: (item) => log.push(["auto", item.checked]) },
      { label: "Quit", role: "quit" },
    ] },
    { role: "editMenu" },
  ]);
  Menu.setApplicationMenu(menu);
  assert.equal(Menu.getApplicationMenu(), menu);
  const [req] = reqs("menu.setApplication");
  const tpl = req.params.template;
  assert.equal(JSON.stringify(tpl).includes("function"), false, "the template is plain data");
  assert.equal(tpl[0].label, "File");
  assert.equal(tpl[0].type, "submenu");
  const [save, sep, auto, quit] = tpl[0].submenu;
  assert.equal(save.accelerator, "CmdOrCtrl+S");
  assert.ok(save.clickId);
  assert.equal(sep.type, "separator");
  assert.equal(sep.clickId, undefined);
  assert.equal(tpl[1].role, "editMenu");
  assert.equal(tpl[1].clickId, undefined, "a role the host handles stays with the host");

  push({ t: "evt", name: "menu.click", data: { clickId: save.clickId } });
  push({ t: "evt", name: "menu.click", data: { clickId: auto.clickId } });
  push({ t: "evt", name: "menu.click", data: { clickId: auto.clickId } });
  assert.deepEqual(log, [["save", "Save", true], ["auto", true], ["auto", false]]);
  assert.equal(menu.getMenuItemById("x"), null);
  push({ t: "evt", name: "menu.click", data: { clickId: quit.clickId } });
  assert.deepEqual(exits, [0], "role quit quits");
});

test("Menu.popup, MenuItem and ids", async () => {
  const item = new MenuItem({ id: "copy-it", label: "Copy", click() {} });
  const menu = new Menu();
  menu.append(item);
  menu.insert(0, new MenuItem({ type: "separator" }));
  assert.equal(menu.getMenuItemById("copy-it"), item);
  let called = false;
  menu.popup({ x: 5, y: 6, callback: () => { called = true; } });
  await tick(); await tick();
  const r = reqs("menu.popup")[0].params;
  assert.deepEqual([r.x, r.y, r.template.length, r.template[1].id], [5, 6, 2, "copy-it"]);
  assert.equal(called, true);
  Menu.setApplicationMenu(null);
  assert.equal(reqs("menu.setApplication").at(-1).params.template, null);
});

test("app: paths, name, version, ready, single instance, dock by OS", async () => {
  assert.equal(app.getName(), "Notes");
  assert.equal(app.getVersion(), "1.2.3");
  assert.equal(app.isPackaged, false);
  assert.equal(app.requestSingleInstanceLock(), true);
  assert.match(app.getPath("userData").replace(/\\/g, "/"), /\/proj\/\.shipvo\/userData$/);
  for (const name of ["home", "appData", "temp", "desktop", "documents", "downloads", "logs", "exe"]) assert.equal(typeof app.getPath(name), "string", name);
  const norm = (p) => p.replace(/\\/g, "/");
  assert.ok(norm(app.getPath("temp")).startsWith(norm(app.getPath("userData"))), "temp is writable");
  assert.ok(norm(app.getPath("documents")).startsWith(norm(app.getPath("userData"))), "documents is writable");
  assert.throws(() => app.getPath("nope"), /Failed to get 'nope' path/);
  assert.equal(app.getAppPath(), "/proj");
  assert.equal(app.dock, undefined);
  connect({ os: "mac", answer: stdAnswer });
  assert.equal(typeof app.dock.setBadge, "function");

  let readyEvent = 0;
  app.on("ready", () => { readyEvent++; });
  let whenReady = false;
  const p = app.whenReady().then(() => { whenReady = true; });
  await tick();
  assert.equal(app.isReady(), false);
  main.startMain();
  await p;
  assert.equal(whenReady, true);
  assert.equal(readyEvent, 1);
  assert.equal(app.isReady(), true);
});

test("app.quit emits before-quit (cancellable) and then exits", () => {
  const order = [];
  app.once("before-quit", (e) => { order.push("before"); e.preventDefault(); });
  app.quit();
  assert.deepEqual(exits, []);
  app.on("will-quit", () => order.push("will"));
  app.on("quit", () => order.push("quit"));
  app.quit();
  assert.deepEqual(order, ["before", "will", "quit"]);
  assert.deepEqual(exits, [0]);
});

test("Tray sends its tooltip, title and context menu; destroy removes it", async () => {
  const tray = new Tray("icon.png");
  await tick();
  const clicks = [];
  tray.setToolTip("Notes");
  tray.setTitle("3");
  tray.setContextMenu(Menu.buildFromTemplate([{ label: "Open", click: () => clicks.push("open") }]));
  await tick(); await tick();
  assert.equal(reqs("tray.create")[0].params.id, "tray1");
  const last = reqs("tray.update").at(-1).params;
  assert.deepEqual([last.id, last.tooltip, last.title, last.menu[0].label], ["tray1", "Notes", "3", "Open"]);
  push({ t: "evt", name: "menu.click", data: { clickId: last.menu[0].clickId } });
  assert.deepEqual(clicks, ["open"]);
  tray.destroy();
  await tick(); await tick();
  assert.equal(reqs("tray.remove")[0].params.id, "tray1");
  assert.equal(tray.isDestroyed(), true);
});

test("Notification shows through the page and gets click and close events", async () => {
  respond = (m) => (m.method === "notification.show" ? "n7" : null);
  const n = new Notification({ title: "Done", body: "File saved", silent: true, subtitle: undefined, urgency: undefined, timeoutType: undefined, actions: undefined, hasReply: undefined });
  const events = [];
  n.on("show", () => events.push("show")); n.on("click", () => events.push("click")); n.on("close", () => events.push("close"));
  n.show();
  await tick(); await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(reqs("notification.show")[0].params)), { title: "Done", body: "File saved", silent: true });
  push({ t: "evt", name: "notification.click", data: { id: "n7" } });
  push({ t: "evt", name: "notification.close", data: { id: "n7" } });
  push({ t: "evt", name: "notification.click", data: { id: "other" } });
  assert.deepEqual(events, ["show", "click", "close"]);
  assert.equal(Notification.isSupported(), true);
});

test("shell, clipboard, nativeTheme, globalShortcut and screen", async () => {
  await shell.openExternal("https://shipvo.dev");
  shell.showItemInFolder("/a");
  await shell.openPath("/b");
  shell.beep();
  assert.deepEqual(reqs().map((r) => r.method).filter((m) => m.startsWith("shell.")), ["shell.openExternal", "shell.showItemInFolder", "shell.openPath", "shell.beep"]);

  assert.equal(clipboard.readText(), "");
  clipboard.writeText("hello");
  assert.equal(clipboard.readText(), "hello");
  assert.deepEqual(reqs("clipboard.writeText")[0].params, { text: "hello" });
  push({ t: "evt", name: "clipboard", data: { text: "pasted elsewhere" } });
  assert.equal(clipboard.readText(), "pasted elsewhere");
  clipboard.clear();
  assert.equal(clipboard.readText(), "");

  assert.equal(nativeTheme.shouldUseDarkColors, false);
  push({ t: "evt", name: "theme", data: { dark: true } });
  assert.equal(nativeTheme.shouldUseDarkColors, true);
  nativeTheme.themeSource = "light";
  assert.equal(nativeTheme.shouldUseDarkColors, false);
  assert.deepEqual(reqs("theme.set").at(-1).params, { source: "light" });

  const fired = [];
  assert.equal(globalShortcut.register("CmdOrCtrl+Shift+K", () => fired.push("k")), true);
  assert.equal(globalShortcut.register("CmdOrCtrl+Shift+K", () => {}), false);
  assert.equal(globalShortcut.isRegistered("CmdOrCtrl+Shift+K"), true);
  push({ t: "evt", name: "shortcut", data: { accelerator: "CmdOrCtrl+Shift+K" } });
  assert.deepEqual(fired, ["k"]);
  globalShortcut.unregister("CmdOrCtrl+Shift+K");
  assert.equal(globalShortcut.isRegistered("CmdOrCtrl+Shift+K"), false);
  globalShortcut.unregisterAll();
  assert.ok(reqs("shortcut.unregisterAll").length === 1);

  const d = screen.getPrimaryDisplay();
  assert.deepEqual(d.bounds, { x: 0, y: 0, width: 1280, height: 800 });
  assert.equal(screen.getAllDisplays().length, 1);
});

test("the page switching OS updates the platform the app reads", () => {
  push({ t: "evt", name: "os", data: { os: "mac", platform: "darwin" } });
  assert.equal(globalThis.__SHIPVO_PLATFORM__, "darwin");
  push({ t: "evt", name: "os", data: { os: "linux", platform: "linux" } });
  assert.equal(globalThis.__SHIPVO_PLATFORM__, "linux");
});

test("when the page reloads and says hello again, windows and the menu are sent again", async () => {
  new BrowserWindow({ title: "A" }); await tick();
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "File", submenu: [] }]));
  const before = reqs("win.create").length;
  const menuBefore = reqs("menu.setApplication").length;
  push({ t: "page.hello", initial: true, snapshot: {} });
  assert.equal(reqs("win.create").length, before + 1);
  assert.equal(reqs("menu.setApplication").length, menuBefore + 1);
});
