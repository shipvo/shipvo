import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeHost } from "./electron-helpers/fake-host.mjs";
import { pageMain, PAGE_SCRIPT } from "../src/main-host/page-script.mjs";
import { mainPageScript } from "../src/main-host/index.ts";
import { MESSAGE_TYPES, REQUEST_METHODS, EVENT_NAMES, WINDOW_CALLS } from "../src/main-host/protocol.ts";

class FakeWS {
  static last = null;
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWS.last = this; queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.readyState = 3; this.onclose?.(); }
  receive(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
  of(t) { return this.sent.filter((m) => m.t === t); }
}
const tick = () => new Promise((r) => setImmediate(r));

async function start(over = {}) {
  const host = fakeHost(over);
  const timers = [];
  const g = {
    __SHIPVO_DESKTOP_HOST__: host, WebSocket: FakeWS,
    location: { protocol: "http:", host: "127.0.0.1:4000", search: "?token=abc" },
    setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    ...over.g,
  };
  host.windows.create({ id: "main", title: "App" });
  pageMain(g);
  await tick();
  const ws = FakeWS.last;
  return { host, g, ws, channel: g.__SHIPVO_DESKTOP_IPC__ };
}
async function ask(ws, method, params, id = Math.floor(Math.random() * 1e6)) {
  ws.receive({ t: "req", id, method, params });
  await tick(); await tick();
  const res = ws.of("res").find((m) => m.id === id);
  assert.ok(res, `no answer to ${method}`);
  return res;
}

test("it connects as role page with the token and says hello with a snapshot", async () => {
  const { ws } = await start({ os: "mac", platform: "darwin" });
  assert.equal(ws.url, "ws://127.0.0.1:4000/__shipvo/main?role=page&token=abc");
  const [hello] = ws.of("page.hello");
  assert.equal(hello.initial, true);
  assert.equal(hello.snapshot.os, "mac");
  assert.equal(hello.snapshot.platform, "darwin");
  assert.deepEqual(hello.snapshot.screen, { width: 1280, height: 800 });
});

test("an explicit url and token override what the page works out; wss on https", async () => {
  const a = await start({ g: { __SHIPVO_DESKTOP_MAIN__: { url: "ws://x/y" } } });
  assert.equal(a.ws.url, "ws://x/y");
  const b = await start({ g: { location: { protocol: "https:", host: "h", search: "" }, __SHIPVO_DESKTOP_MAIN__: { token: "t&1" } } });
  assert.equal(b.ws.url, "wss://h/__shipvo/main?role=page&token=t%261");
});

test("main.hello installs the IPC transport; invoke round-trips; main.bye removes it", async () => {
  const { ws, channel } = await start();
  assert.equal(channel.transport, null);
  ws.receive({ t: "main.hello", reply: false });
  assert.ok(channel.transport);
  assert.equal(ws.of("page.hello").length, 2, "a hello that is not a reply gets an answer");
  assert.equal(ws.of("page.hello")[1].initial, false);
  ws.receive({ t: "main.hello", reply: true });
  assert.equal(ws.of("page.hello").length, 2, "a reply is not answered");

  const p = channel.transport.invoke("main", "add", [1, 2]);
  const call = ws.of("ipc.invoke")[0];
  assert.deepEqual([call.windowId, call.channel, call.args], ["main", "add", [1, 2]]);
  ws.receive({ t: "ipc.result", id: call.id, ok: true, result: 3 });
  assert.equal(await p, 3);

  const bad = channel.transport.invoke("main", "x", []);
  ws.receive({ t: "ipc.result", id: ws.of("ipc.invoke")[1].id, ok: false, error: "Error: boom" });
  await assert.rejects(bad, { message: "Error: boom" });

  channel.transport.send("main", "ping", ["a"]);
  assert.deepEqual(ws.of("ipc.send")[0], { t: "ipc.send", windowId: "main", channel: "ping", args: ["a"] });

  const dangling = channel.transport.invoke("main", "late", []);
  ws.receive({ t: "main.bye" });
  assert.equal(channel.transport, null);
  await assert.rejects(dangling, /stopped/);
});

test("with expectMain, calls made before the main process is up wait for it", async () => {
  const { ws, channel } = await start({ g: { __SHIPVO_DESKTOP_MAIN__: { expectMain: true } } });
  assert.ok(channel.transport, "installed at once");
  const early = channel.transport.invoke("main", "boot", []);
  channel.transport.send("main", "hi", [1]);
  assert.equal(ws.of("ipc.invoke").length, 0);
  assert.equal(ws.of("ipc.send").length, 0);
  ws.receive({ t: "main.hello", reply: false });
  const call = ws.of("ipc.invoke")[0];
  assert.equal(call.channel, "boot");
  assert.equal(ws.of("ipc.send")[0].channel, "hi");
  ws.receive({ t: "ipc.result", id: call.id, ok: true, result: "up" });
  assert.equal(await early, "up");
});

test("main.bye removes the transport when no main process was expected", async () => {
  const { channel, ws } = await start();
  ws.receive({ t: "main.hello", reply: true });
  ws.receive({ t: "main.bye" });
  assert.equal(channel.transport, null);
});

test("ipc.to is delivered to the window's listeners", async () => {
  const { ws, channel } = await start();
  const got = [];
  channel.listen("main", (c, a) => got.push([c, a]));
  ws.receive({ t: "ipc.to", windowId: "main", channel: "update", args: [1] });
  ws.receive({ t: "ipc.to", windowId: "other", channel: "update", args: [2] });
  assert.deepEqual(got, [["update", [1]]]);
});

test("win.create makes a window, maps the app url, and updates the existing main window", async () => {
  const { ws, host } = await start();
  const made = await ask(ws, "win.create", { id: "win2", options: { title: "Prefs", width: 400, height: 300, url: "shipvo:appsettings?x=1", show: true } });
  assert.equal(made.ok, true);
  assert.equal(made.result.id, "win2");
  const create = host.calls.find((c) => c[0] === "windows.create" && c[1].id === "win2");
  assert.equal(create[1].url, "/app/settings?x=1");
  assert.equal(create[1].width, 400);

  const upd = await ask(ws, "win.create", { id: "main", options: { title: "Notes", x: 5, y: 6, width: 900, height: 700 } });
  assert.equal(upd.result.title, "Notes");
  assert.deepEqual(host.calls.filter((c) => c[0] === "windows.create" && c[1].id === "main").length, 1, "main was not made twice");
  assert.ok(host.calls.some((c) => c[0] === "windows.setBounds" && c[2].width === 900));
});

test("win.call runs window actions, menus and loads", async () => {
  const { ws, host } = await start();
  for (const fn of ["show", "hide", "focus", "minimize", "maximize", "restore", "close"]) {
    if (fn === "close") host.windows.create({ id: "gone" });
    const r = await ask(ws, "win.call", { id: fn === "close" ? "gone" : "main", fn, args: [] });
    assert.equal(r.ok, true, fn);
  }
  assert.ok(host.calls.some((c) => c[0] === "windows.close" && c[1] === "gone"));
  await ask(ws, "win.call", { id: "main", fn: "setTitle", args: ["T"] });
  assert.equal(host.wins.get("main").title, "T");
  await ask(ws, "win.call", { id: "main", fn: "setFullScreen", args: [true] });
  assert.deepEqual(host.calls.find((c) => c[0] === "windows.setFullscreen"), ["windows.setFullscreen", "main", true]);
  await ask(ws, "win.call", { id: "main", fn: "setMenu", args: [[{ label: "X", clickId: "m1" }]] });
  const setMenu = host.calls.find((c) => c[0] === "windows.setMenu");
  assert.equal(typeof setMenu[2][0].click, "function");
  assert.equal(await ask(ws, "win.call", { id: "main", fn: "exec", args: ["1 + 1"] }).then((r) => r.result), 2);
  await ask(ws, "win.call", { id: "main", fn: "reload", args: [] });
  assert.equal(host.frames.get("main").reloaded, true);

  // load: a different url loads and waits for the frame's load event
  const frame = host.frames.get("main");
  const loading = ask(ws, "win.call", { id: "main", fn: "load", args: ["shipvo:app"] });
  await tick();
  const same = host.calls.filter((c) => c[0] === "windows.load");
  assert.equal(same.length, 0, "the window already shows /app/");
  const res = await loading;
  assert.equal(res.result.url, "/app/");
  const other = ask(ws, "win.call", { id: "main", fn: "load", args: ["https://example.com/"] });
  await tick();
  assert.deepEqual(host.calls.find((c) => c[0] === "windows.load"), ["windows.load", "main", "https://example.com/"]);
  frame.fire();
  assert.equal((await other).result.url, "https://example.com/");

  const bad = await ask(ws, "win.call", { id: "main", fn: "nope", args: [] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /unknown window call/);
});

test("dialogs, shell, clipboard, tray, notifications, theme and shortcuts answer from the host", async () => {
  const { ws, host } = await start();
  host.openAnswer = ["/a.txt"]; host.saveAnswer = "/s.txt"; host.messageAnswer = { response: 2, checked: true };
  assert.deepEqual((await ask(ws, "dialog.open", { title: "t", properties: ["openFile"] })).result, ["/a.txt"]);
  assert.equal((await ask(ws, "dialog.save", { title: "t" })).result, "/s.txt");
  assert.deepEqual((await ask(ws, "dialog.message", { message: "m" })).result, { response: 2, checked: true });
  host.openAnswer = null;
  assert.equal((await ask(ws, "dialog.open", {})).result, null);

  await ask(ws, "shell.openExternal", { url: "https://a.b" });
  await ask(ws, "shell.showItemInFolder", { path: "/p" });
  assert.equal((await ask(ws, "shell.openPath", { path: "/p" })).result, "");
  await ask(ws, "shell.beep", {});
  host.files = new Map([["/trash-me", 1]]);
  await ask(ws, "shell.trashItem", { path: "/trash-me" });
  assert.equal(host.files.has("/trash-me"), false);
  assert.ok(host.log.some((l) => l.kind === "shell.trashItem"));

  await ask(ws, "clipboard.writeText", { text: "hi" });
  assert.equal(host.clipboard.readText(), "hi");
  await ask(ws, "clipboard.clear", {});
  assert.equal(host.clipboard.readText(), "");

  assert.equal((await ask(ws, "tray.create", { id: "tray1", tooltip: "tip", title: "" })).result, "tray1");
  await ask(ws, "tray.update", { id: "tray1", tooltip: "x", title: "y", menu: [{ label: "Open", clickId: "m5" }] });
  const upd = host.calls.find((c) => c[0] === "tray.update");
  assert.equal(typeof upd[2].menu[0].click, "function");
  await ask(ws, "tray.remove", { id: "tray1" });
  assert.ok(host.calls.some((c) => c[0] === "tray.remove"));

  assert.equal((await ask(ws, "notification.show", { title: "T", body: "B", silent: false })).result, "n1");
  await ask(ws, "notification.close", { id: "n1" });

  await ask(ws, "theme.set", { source: "dark" });
  assert.equal(host.dark, true);
  assert.equal(ws.of("evt").some((e) => e.name === "theme" && e.data.dark === true), true, "the change is reported back");

  assert.equal((await ask(ws, "shortcut.register", { accelerator: "CmdOrCtrl+K" })).result, true);
  assert.equal((await ask(ws, "shortcut.register", { accelerator: "CmdOrCtrl+K" })).result, false);
  host.shortcuts.callbacks.get("CmdOrCtrl+K")();
  assert.deepEqual(ws.of("evt").find((e) => e.name === "shortcut").data, { accelerator: "CmdOrCtrl+K" });
  await ask(ws, "shortcut.unregisterAll", {});
  assert.equal(host.shortcuts.callbacks.size, 0);
});

test("a menu template from the main process gets click functions that report the choice", async () => {
  const { ws, host } = await start();
  await ask(ws, "menu.setApplication", { template: [{ label: "File", type: "submenu", submenu: [{ label: "Save", clickId: "m7" }, { type: "separator" }] }] });
  const tpl = host.appMenu;
  assert.equal(tpl[0].submenu[0].clickId, undefined);
  tpl[0].submenu[0].click();
  assert.deepEqual(ws.of("evt").find((e) => e.name === "menu.click").data, { clickId: "m7" });
  await ask(ws, "menu.setApplication", { template: null });
  assert.equal(host.appMenu, null);
  host.popupChoice = "x";
  assert.equal((await ask(ws, "menu.popup", { template: [{ label: "A" }], x: 1, y: 2 })).result, "x");
});

test("host events are reported to the main process", async () => {
  const { ws, host } = await start();
  host.emit("window", { action: "focus", id: "main", info: { id: "main" } });
  assert.deepEqual(ws.of("evt").find((e) => e.name === "window").data, { action: "focus", id: "main", info: { id: "main" } });
  host.frames.get("main").fire();
  assert.deepEqual(ws.of("evt").find((e) => e.name === "window.loaded").data, { id: "main" });
  host.notifications.fire("click", { id: "n9" });
  host.notifications.fire("close", { id: "n9" });
  assert.deepEqual(ws.of("evt").filter((e) => e.name.startsWith("notification.")).map((e) => e.name), ["notification.click", "notification.close"]);
  host.set({ os: "linux", platform: "linux" });
  assert.deepEqual(ws.of("evt").find((e) => e.name === "os").data, { os: "linux", platform: "linux" });
});

test("a log message from the main process is added to the host log", async () => {
  const { ws, host } = await start();
  ws.receive({ t: "log", kind: "ipc.unhandled", detail: { channel: "x" } });
  assert.deepEqual(host.log.at(-1), { kind: "ipc.unhandled", detail: { channel: "x" } });
});

test("an unknown request gets an error answer, and the page can be stopped", async () => {
  const { ws, g } = await start();
  const r = await ask(ws, "nope.nothing", {});
  assert.equal(r.ok, false);
  assert.match(r.error, /unknown request/);
  FakeWS.last = null;
  ws.close();
  assert.equal(typeof g.__SHIPVO_MAIN_PAGE_STOP__, "function");
});

test("it waits for the host when the page has none yet", async () => {
  let tick1;
  const host = fakeHost();
  const g = { WebSocket: FakeWS, location: { protocol: "http:", host: "h", search: "?token=t" }, setTimeout() {}, clearInterval() {}, setInterval(f) { tick1 = f; return 1; } };
  FakeWS.last = null;
  pageMain(g);
  await tick();
  assert.equal(FakeWS.last, null);
  g.__SHIPVO_DESKTOP_HOST__ = host;
  tick1();
  await tick();
  assert.ok(FakeWS.last);
});

test("every message type, request method, window call and event in protocol.ts is handled by the page script", () => {
  for (const t of ["main.hello", "main.bye", "req", "ipc.result", "ipc.to", "log"]) assert.ok(PAGE_SCRIPT.includes(`"${t}"`), t);
  for (const t of ["page.hello", "res", "evt", "ipc.send", "ipc.invoke"]) assert.ok(PAGE_SCRIPT.includes(`"${t}"`), t);
  for (const t of MESSAGE_TYPES) assert.ok(PAGE_SCRIPT.includes(`"${t}"`), t);
  for (const m of REQUEST_METHODS) assert.ok(PAGE_SCRIPT.includes(`case "${m}"`), m);
  for (const e of EVENT_NAMES) assert.ok(PAGE_SCRIPT.includes(`"${e}"`), e);
  for (const f of WINDOW_CALLS) assert.ok(PAGE_SCRIPT.includes(`"${f}"`) || f === "info", f);
});

test("mainPageScript is a script that runs by itself, with optional settings first", () => {
  const plain = mainPageScript();
  assert.equal(plain, PAGE_SCRIPT);
  assert.equal(new Function(plain).constructor, Function, "it parses");
  const withOpts = mainPageScript({ url: "ws://h/p", token: "k" });
  assert.ok(withOpts.startsWith('globalThis.__SHIPVO_DESKTOP_MAIN__={"url":"ws://h/p","token":"k"};'));
  assert.equal(/<\/script/i.test(mainPageScript({ token: "</script>" })), false, "safe inside a script tag");
  assert.equal(/<\/script/i.test(PAGE_SCRIPT), false);
});
