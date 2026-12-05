import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fakeHost } from "./electron-helpers/fake-host.mjs";

const host = fakeHost({ os: "mac", platform: "darwin" });
globalThis.__SHIPVO_DESKTOP_HOST__ = host;
const el = await import("../src/electron/index.ts");
const { createIpcChannel, getIpcChannel } = await import("../src/electron/ipc-channel.ts");
const { ipcRenderer, contextBridge, webFrame, clipboard, shell, nativeTheme, mockIpc, mockIpcEmit } = el;

const channel = getIpcChannel();
const kinds = () => host.log.map((l) => l.kind);
beforeEach(() => { host.log.length = 0; host.calls.length = 0; channel.transport = null; ipcRenderer.removeAllListeners(); });

test("the channel object is shared through the top page and made on demand", () => {
  assert.equal(globalThis.__SHIPVO_DESKTOP_IPC__, channel);
  const c = createIpcChannel();
  const seen = [];
  const stop = c.listen("w1", (ch, args) => seen.push([ch, args]));
  c.deliver("w1", "a", [1]); c.deliver("w2", "b", [2]);
  stop(); c.deliver("w1", "c", [3]);
  assert.deepEqual(seen, [["a", [1]]]);
});

test("invoke with no main process rejects with a message naming the channel, and is logged as ipc.unhandled", async () => {
  await assert.rejects(ipcRenderer.invoke("save-file", 1), (err) => {
    assert.match(err.message, /"save-file"/);
    assert.match(err.message, /no Electron main process/);
    assert.match(err.message, /mockIpc/);
    return true;
  });
  assert.deepEqual(kinds(), ["ipc.unhandled"]);
  assert.equal(host.log[0].detail.channel, "save-file");
  assert.deepEqual(host.log[0].detail.args, [1]);
});

test("send with no main process is logged as ipc.unhandled and does not throw", () => {
  ipcRenderer.send("ping", "a", 2);
  assert.deepEqual(kinds(), ["ipc.unhandled"]);
  assert.deepEqual(host.log[0].detail.args, ["a", 2]);
});

test("send and invoke go through the transport with this window's id", async () => {
  const seen = [];
  channel.transport = {
    send: (w, c, a) => seen.push(["send", w, c, a]),
    invoke: async (w, c, a) => { seen.push(["invoke", w, c, a]); return { ok: a[0] }; },
  };
  ipcRenderer.send("ping", 1, 2);
  assert.deepEqual(await ipcRenderer.invoke("get", "x"), { ok: "x" });
  assert.deepEqual(seen, [["send", "main", "ping", [1, 2]], ["invoke", "main", "get", ["x"]]]);
  assert.deepEqual(kinds(), ["ipc.send", "ipc.invoke"]);
});

test("a main-process error comes back in Electron's wording", async () => {
  channel.transport = { send() {}, invoke: async () => { throw new Error("Error: boom"); } };
  await assert.rejects(ipcRenderer.invoke("x"), { message: "Error invoking remote method 'x': Error: boom" });
});

test("on, once, off, removeListener and removeAllListeners follow what the main process sends", () => {
  const got = [];
  const a = (e, ...args) => got.push(["a", ...args]);
  const b = (e, ...args) => got.push(["b", ...args]);
  const once = (e, ...args) => got.push(["once", ...args]);
  ipcRenderer.on("msg", a).on("msg", b);
  ipcRenderer.once("msg", once);
  assert.equal(ipcRenderer.listenerCount("msg"), 3);
  channel.deliver("main", "msg", [1, 2]);
  channel.deliver("main", "msg", [3]);
  assert.deepEqual(got, [["a", 1, 2], ["b", 1, 2], ["once", 1, 2], ["a", 3], ["b", 3]]);
  got.length = 0;
  ipcRenderer.off("msg", a);
  channel.deliver("main", "msg", [4]);
  ipcRenderer.removeListener("msg", b);
  channel.deliver("main", "msg", [5]);
  assert.deepEqual(got, [["b", 4]]);
  ipcRenderer.on("x", a); ipcRenderer.on("y", a);
  ipcRenderer.removeAllListeners("x");
  assert.equal(ipcRenderer.listenerCount("x"), 0);
  assert.equal(ipcRenderer.listenerCount("y"), 1);
  ipcRenderer.removeAllListeners();
  assert.equal(ipcRenderer.listenerCount("y"), 0);
  got.length = 0;
  channel.deliver("other-window", "msg", [9]);
  assert.deepEqual(got, [], "messages for another window are not delivered here");
});

test("a listener receives an event with a sender", () => {
  let seen;
  ipcRenderer.on("e", (event) => { seen = event; });
  channel.deliver("main", "e", []);
  assert.equal(seen.sender, ipcRenderer);
});

test("sendSync returns undefined, warns and is logged", () => {
  const warned = [];
  const orig = console.warn; console.warn = (m) => warned.push(m);
  try { assert.equal(ipcRenderer.sendSync("get-config"), undefined); } finally { console.warn = orig; }
  assert.equal(warned.length, 1);
  assert.match(warned[0], /sendSync\("get-config"\)/);
  assert.deepEqual(kinds(), ["ipc.sendSync"]);
});

test("mockIpc answers invoke and send with no main process, and can be removed", async () => {
  const sent = [];
  const stop = mockIpc({
    "read-file": (event, p) => ({ path: p, text: "hello" }),
    "slow": async () => 7,
    "boom": () => { throw new Error("nope"); },
    "note": (event, x) => { sent.push(x); },
  });
  assert.deepEqual(await ipcRenderer.invoke("read-file", "/a"), { path: "/a", text: "hello" });
  assert.equal(await ipcRenderer.invoke("slow"), 7);
  await assert.rejects(ipcRenderer.invoke("boom"), { message: "nope" });
  ipcRenderer.send("note", 5);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent, [5]);
  assert.equal(ipcRenderer.sendSync("read-file", "/b").text, "hello");
  assert.ok(kinds().includes("ipc.mock"));
  stop();
  await assert.rejects(ipcRenderer.invoke("read-file", "/a"), /no Electron main process/);
});

test("a mock wins over the transport, and mockIpcEmit plays webContents.send", async () => {
  let used = false;
  channel.transport = { send() { used = true; }, invoke: async () => { used = true; return 1; } };
  const stop = mockIpc({ get: () => "mocked" });
  assert.equal(await ipcRenderer.invoke("get"), "mocked");
  assert.equal(used, false);
  stop();
  const got = [];
  ipcRenderer.on("tick", (e, n) => got.push(n));
  mockIpcEmit("tick", 1); mockIpcEmit("tick", 2);
  assert.deepEqual(got, [1, 2]);
});

test("contextBridge.exposeInMainWorld sets a global in the window", () => {
  const api = { ping: () => "pong", version: "1" };
  contextBridge.exposeInMainWorld("electronAPI", api);
  assert.notEqual(globalThis.electronAPI, api, "a copy crosses the bridge");
  assert.equal(globalThis.electronAPI.ping(), "pong");
  assert.equal(Object.isFrozen(globalThis.electronAPI), true);
  contextBridge.exposeInMainWorld("electronAPI", { again: true });
  assert.equal(globalThis.electronAPI.again, true);
  assert.ok(kinds().includes("ipc.expose"));
  delete globalThis.electronAPI;
});

test("clipboard and shell go to the simulated host", async () => {
  clipboard.writeText("abc");
  assert.equal(clipboard.readText(), "abc");
  clipboard.writeHTML("<b>x</b>");
  assert.equal(clipboard.readHTML(), "<b>x</b>");
  assert.equal(clipboard.readText(), "x");
  clipboard.clear();
  assert.equal(clipboard.readText(), "");
  await shell.openExternal("https://example.com");
  shell.showItemInFolder("/a/b");
  assert.equal(await shell.openPath("/a"), "");
  shell.beep();
  assert.deepEqual(host.calls.map((c) => c[0]).filter((n) => n.startsWith("shell.")), ["shell.openExternal", "shell.showItemInFolder", "shell.openPath", "shell.beep"]);
});

test("nativeTheme reads and sets the host theme", () => {
  assert.equal(nativeTheme.shouldUseDarkColors, false);
  nativeTheme.themeSource = "dark";
  assert.equal(nativeTheme.shouldUseDarkColors, true);
  assert.equal(nativeTheme.themeSource, "dark");
  nativeTheme.themeSource = "light";
  assert.equal(nativeTheme.shouldUseDarkColors, false);
});

test("webFrame keeps a zoom factor and runs script", async () => {
  webFrame.setZoomFactor(1.5);
  assert.equal(webFrame.getZoomFactor(), 1.5);
  webFrame.setZoomLevel(0);
  assert.equal(webFrame.getZoomFactor(), 1);
  assert.equal(await webFrame.executeJavaScript("1 + 2"), 3);
  assert.equal(typeof webFrame.insertCSS("a{}"), "string");
});
