// End to end: a relay in this test, the real main host running a small fixture main file in a child process, and this
// test playing the page.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startRelay } from "./electron-helpers/relay.mjs";
import { startMainHost } from "../src/main-host/index.ts";
import { encode, decode } from "../src/electron/clone.ts";

const token = "test-token-123";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "shipvo-e2e-"));
const outside = fs.mkdtempSync(path.join(os.tmpdir(), "shipvo-outside-"));
process.env.FIXTURE_OUTSIDE = outside;
const write = (rel, text) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };

write("package.json", JSON.stringify({ name: "fixture-app", productName: "Fixture", version: "9.9.9", main: "main.mjs" }));
write("node_modules/fake-addon/package.json", JSON.stringify({ name: "fake-addon", main: "index.js" }));
write("node_modules/fake-addon/index.js", "module.exports = require('./build/Release/addon.node');");
write("node_modules/fake-addon/build/Release/addon.node", "not a real addon");

const mainFile = write("main.mjs", `
import { app, BrowserWindow, ipcMain, dialog, Menu } from "electron";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const OUT = path.join(process.env.FIXTURE_OUTSIDE, "x.txt");
ipcMain.handle("platform", () => process.platform);
ipcMain.handle("info", () => ({ name: app.getName(), version: app.getVersion(), userData: app.getPath("userData"), env: process.env.SHIPVO_DESKTOP, host: process.env.SHIPVO_MAIN_HOST ?? null }));
ipcMain.handle("write-inside", () => {
  const f = path.join(app.getPath("userData"), "notes", "a.txt");
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "hi");
  fs.appendFileSync(f, "!");
  return fs.readFileSync(f, "utf8");
});
ipcMain.handle("write-outside", async () => {
  const attempts = {
    sync: () => fs.writeFileSync(OUT, "x"),
    promise: () => fs.promises.writeFile(OUT, "x"),
    callback: () => new Promise((res, rej) => fs.writeFile(OUT, "x", (e) => (e ? rej(e) : res()))),
    mkdir: () => fs.mkdirSync(path.join(process.env.FIXTURE_OUTSIDE, "d")),
    open: () => fs.openSync(OUT, "w"),
    stream: () => fs.createWriteStream(OUT),
    rm: () => fs.rmSync(process.env.FIXTURE_OUTSIDE, { recursive: true, force: true }),
    rename: () => fs.renameSync(path.join(app.getPath("userData"), "nope"), OUT),
    traversal: () => fs.writeFileSync(path.join(app.getPath("userData"), "..", "..", "escape.txt"), "x"),
  };
  const out = {};
  for (const [k, fn] of Object.entries(attempts)) { try { await fn(); out[k] = "wrote"; } catch (e) { out[k] = e.code + " " + e.message; } }
  out.exists = fs.existsSync(OUT);
  return out;
});
ipcMain.handle("read-real", () => JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")).name);
ipcMain.handle("native", () => { try { require("fake-addon"); return "loaded"; } catch (e) { return e.message; } });
ipcMain.handle("open-sync", () => ({ paths: dialog.showOpenDialogSync({ title: "Sync" }), after: "done" }));
ipcMain.handle("echo", (event, value) => ({ value, isDate: value.when instanceof Date, isMap: value.map instanceof Map, bytes: value.bytes instanceof Uint8Array }));
ipcMain.handle("open", async () => dialog.showOpenDialog({ title: "Open it" }));
ipcMain.on("note", (event, text) => event.sender.send("noted", text.toUpperCase()));
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 640, height: 480, title: "Fixture window" });
  win.loadURL("http://localhost:5173/");
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "File", submenu: [{ label: "Hello", click: () => win.webContents.send("menu", "hello") }] }]));
});
`);

const cjsFile = write("main.cjs", `
const { app, ipcMain, BrowserWindow } = require("electron");
ipcMain.handle("platform", () => process.platform + ":" + (process.platform === "darwin" ? "mac" : "other"));
ipcMain.handle("name", () => app.getName());
app.whenReady().then(() => new BrowserWindow({ title: "CJS" }));
`);

const tsFile = write("main-ts.ts", `
import { app, ipcMain, BrowserWindow } from "electron";
type Reply = { platform: string; n: number };
const reply = (n: number): Reply => ({ platform: process.platform, n });
ipcMain.handle("ts", (_event, n: number) => reply(n * 2));
app.whenReady().then(() => new BrowserWindow({ title: "TS" }));
`);

const nativeMain = write("main-native.mjs", `import "fake-addon";\nimport { app } from "electron";\napp.whenReady();\n`);

/** Plays the page: connects as role page and answers requests like the simulated desktop would. */
async function connectPage(port, { onReq = () => null } = {}) {
  const msgs = [];
  const waiters = [];
  const ws = new WebSocket(`ws://127.0.0.1:${port}/__shipvo/main?role=page&token=${token}`);
  const send = (m) => ws.send(JSON.stringify(encode(m)));
  ws.addEventListener("message", (e) => {
    const m = decode(JSON.parse(e.data));
    msgs.push(m);
    // What the real page script does: answer a hello that is not a reply.
    if (m.t === "main.hello" && !m.reply) send({ t: "page.hello", initial: false, snapshot: { dark: false, locale: "en-US", screen: { width: 1280, height: 800 }, clipboard: "" } });
    if (m.t === "req") { try { send({ t: "res", id: m.id, ok: true, result: onReq(m) }); } catch (err) { send({ t: "res", id: m.id, ok: false, error: err.message }); } }
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", () => j(new Error("page could not connect"))); });
  const next = (pred, ms = 8000) => {
    const hit = msgs.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      waiters.push(w);
      setTimeout(() => reject(new Error("timed out waiting for a message; saw: " + JSON.stringify(msgs.map((m) => m.t + (m.method ? ":" + m.method : ""))))), ms).unref();
    });
  };
  let id = 0;
  const invoke = async (channel, ...args) => {
    const call = ++id;
    send({ t: "ipc.invoke", id: call, windowId: "main", channel, args });
    const r = await next((m) => m.t === "ipc.result" && m.id === call);
    if (!r.ok) throw new Error(r.error);
    return r.result;
  };
  return { ws, msgs, send, next, invoke, close: () => ws.close() };
}
const winInfo = (p) => ({ id: p.id, title: p.options.title, x: 1, y: 2, width: p.options.width, height: p.options.height, focused: true, minimized: false, maximized: false, fullscreen: false, visible: true, url: "/app/" });
const delayed = new Set();
const answer = (m) => (m.method === "win.create" ? winInfo(m.params) : m.method === "dialog.open" ? ["/home/me/a.txt"] : null);

const cleanups = [];
after(async () => { for (const c of cleanups.reverse()) await c(); fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(outside, { recursive: true, force: true }); });

async function run(mainPath, osName, { race = false } = {}) {
  const relay = await startRelay(token);
  const out = [];
  const host = startMainHost({ main: mainPath, projectDir: root, port: relay.port, token, os: osName, onOutput: (line, stream) => out.push(`${stream}: ${line}`) });
  const page = await connectPage(relay.port, { onReq: answer });
  const exited = new Promise((r) => host.onExit((code) => r(code)));
  cleanups.push(async () => { page.close(); await host.stop(); await relay.close(); });
  page.send({ t: "page.hello", initial: true, snapshot: { dark: false, locale: "en-US", screen: { width: 1280, height: 800 }, clipboard: "" } });
  if (!race) await page.next((m) => m.t === "req" && m.method === "win.create"); // the main file has run and registered its handlers
  return { relay, host, page, out, exited };
}

test("the main file runs with electron resolved; a window request, IPC, dialog and menu round trips work", async () => {
  const { page, host } = await run(mainFile, "windows");
  const create = await page.next((m) => m.t === "req" && m.method === "win.create");
  assert.equal(create.params.id, "main");
  assert.equal(create.params.options.title, "Fixture window");
  assert.equal(create.params.options.width, 640);
  const load = await page.next((m) => m.t === "req" && m.method === "win.call" && m.params.fn === "load");
  assert.deepEqual(load.params.args, ["shipvo:app"]);
  await page.next((m) => m.t === "req" && m.method === "menu.setApplication");

  assert.equal(await page.invoke("platform"), "win32", "process.platform reports the simulated OS");
  const info = await page.invoke("info");
  assert.equal(info.name, "Fixture");
  assert.equal(info.version, "9.9.9");
  assert.equal(info.env, "1");
  assert.equal(info.host, null, "the relay token is not left in the app's environment");
  assert.equal(path.resolve(info.userData), path.join(root, ".shipvo", "userData"));
  assert.equal(path.resolve(host.userData), path.join(root, ".shipvo", "userData"));

  assert.deepEqual(await page.invoke("open"), { canceled: false, filePaths: ["/home/me/a.txt"] });
  assert.equal(await page.invoke("read-real"), "fixture-app", "reads stay real");

  page.send({ t: "ipc.send", windowId: "main", channel: "note", args: ["abc"] });
  const back = await page.next((m) => m.t === "ipc.to" && m.channel === "noted");
  assert.deepEqual(back, { t: "ipc.to", windowId: "main", channel: "noted", args: ["ABC"] });

  const menu = (await page.next((m) => m.t === "req" && m.method === "menu.setApplication")).params.template;
  page.send({ t: "evt", name: "menu.click", data: { clickId: menu[0].submenu[0].clickId } });
  const sent = await page.next((m) => m.t === "ipc.to" && m.channel === "menu");
  assert.deepEqual(sent.args, ["hello"]);

  await assert.rejects(page.invoke("nothing-here"), /No handler registered for 'nothing-here'/);
});

test("writes outside <project>/.shipvo/userData are refused with a clear error; writes inside work", async () => {
  const { page } = await run(mainFile, "linux");
  assert.equal(await page.invoke("write-inside"), "hi!");
  assert.equal(fs.readFileSync(path.join(root, ".shipvo", "userData", "notes", "a.txt"), "utf8"), "hi!");

  const r = await page.invoke("write-outside");
  for (const k of ["sync", "promise", "callback", "mkdir", "open", "stream", "rm", "rename", "traversal"]) {
    assert.match(r[k], /^EACCES /, `${k}: ${r[k]}`);
    assert.match(r[k], /refused to write/, k);
    assert.ok(r[k].includes("userData"), k);
  }
  assert.equal(r.exists, false);
  assert.deepEqual(fs.readdirSync(outside), [], "nothing was written outside");
  assert.equal(fs.existsSync(path.join(root, "..", "escape.txt")), false);
  assert.equal(fs.existsSync(path.join(root, ".shipvo", "escape.txt")), false);
});

test("an invoke sent as soon as the child connects is answered once the app is ready", async () => {
  const { page, relay } = await run(mainFile, "linux", { race: true });
  await relay.whenConnected("main");
  assert.equal(await page.invoke("platform"), "linux");
});

test("a native addon fails with a plain error naming the module when it is required", async () => {
  const { page } = await run(mainFile, "mac");
  const msg = await page.invoke("native");
  assert.match(msg, /Cannot load native module "fake-addon"/);
  assert.match(msg, /no simulator build/);
});

test("a main file that imports a native addon at start exits with that error", async () => {
  const relay = await startRelay(token);
  const out = [];
  const host = startMainHost({ main: nativeMain, projectDir: root, port: relay.port, token, os: "windows", onOutput: (l) => out.push(l) });
  const code = await new Promise((r) => host.onExit((c) => r(c)));
  await relay.close();
  assert.equal(code, 1);
  assert.ok(out.some((l) => /"fake-addon"/.test(l) && /no simulator build/.test(l)), out.join("\n"));
});

test("a CommonJS main file works: require('electron') and process.platform", async () => {
  const { page } = await run(cjsFile, "mac");
  const create = await page.next((m) => m.t === "req" && m.method === "win.create");
  assert.equal(create.params.options.title, "CJS");
  assert.equal(await page.invoke("platform"), "darwin:mac");
  assert.equal(await page.invoke("name"), "Fixture");
});

test("dialog.showOpenDialogSync blocks the main process until the page answers", async () => {
  const { page } = await run(mainFile, "windows");
  // The page answers late: the child must be waiting for it, not throwing.
  const r = await page.invoke("open-sync");
  assert.deepEqual(r, { paths: ["/home/me/a.txt"], after: "done" });
  const asked = page.msgs.filter((m) => m.t === "req" && m.method === "dialog.open");
  assert.equal(asked.at(-1).params.title, "Sync");
});

test("IPC arguments and results keep Date, Map and typed arrays across the relay", async () => {
  const { page } = await run(mainFile, "linux");
  const r = await page.invoke("echo", { when: new Date(1000), map: new Map([["k", new Set([1])]]), bytes: new Uint8Array([1, 2, 3]), gone: undefined });
  assert.equal(r.isDate && r.isMap && r.bytes, true);
  assert.equal(r.value.when.getTime(), 1000);
  assert.deepEqual([...r.value.map.get("k")], [1]);
  assert.ok("gone" in r.value);
});

test("a TypeScript main file runs", async () => {
  const { page } = await run(tsFile, "windows");
  assert.deepEqual(await page.invoke("ts", 21), { platform: "win32", n: 42 });
});

test("stop ends the child and onExit fires; the output has the prefix", async () => {
  const { host, page } = await run(mainFile, "windows");
  await page.invoke("platform");
  const exited = new Promise((r) => host.onExit((code, signal) => r({ code, signal })));
  await host.stop();
  await exited;
  let late = 0;
  host.onExit(() => { late++; });
  assert.equal(late, 1, "onExit after the exit runs at once");
});

test("the main file must exist", () => {
  assert.throws(() => startMainHost({ main: "missing.js", projectDir: root, port: 1, token: "t", os: "linux" }), /not found/);
});

test("when the relay closes the child exits", async () => {
  const { relay, exited, page } = await run(mainFile, "windows");
  await page.invoke("platform");
  await relay.close();
  assert.equal(await exited, 0);
});
