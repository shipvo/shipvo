import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./tauri-helpers/setup.mjs";
import { install } from "./tauri-helpers/fake-host.mjs";

const dialog = await load("plugin-dialog.ts");
const fs = await load("plugin-fs.ts");
const clip = await load("plugin-clipboard-manager.ts");
const notif = await load("plugin-notification.ts");
const shell = await load("plugin-shell.ts");
const store = await load("plugin-store.ts");
const mocks = await load("mocks.ts");
const proc = await load("plugin-process.ts");
const app = await load("app.ts");
const win = await load("window.ts");
const http = await load("plugin-http.ts");
const log = await load("plugin-log.ts");
const wstate = await load("plugin-window-state.ts");
const auto = await load("plugin-autostart.ts");
const updater = await load("plugin-updater.ts");
const deep = await load("plugin-deep-link.ts");
const cli = await load("plugin-cli.ts");
const pos = await load("plugin-positioner.ts");
const ws = await load("plugin-websocket.ts");
const upload = await load("plugin-upload.ts");
const sql = await load("plugin-sql.ts");
const strong = await load("plugin-stronghold.ts");
const opener = await load("plugin-opener.ts");
const os = await load("plugin-os.ts");
const gs = await load("plugin-global-shortcut.ts");
const image = await load("image.ts");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withCaps = async (caps, fn) => {
  globalThis.__SHIPVO_TAURI_CAPABILITIES__ = caps;
  try { await fn(); } finally { delete globalThis.__SHIPVO_TAURI_CAPABILITIES__; }
};

test("dialog.message resolves with the pressed button; title defaults to the app name", async () => {
  const h = install("linux", { app: "Notes" });
  assert.equal(await dialog.message("Hi"), "Ok");
  assert.equal(h._dialogCalls.at(-1)[1].title, "Notes");
  h._answers.push({ response: 1, checked: false });
  assert.equal(await dialog.message("Q", { buttons: "YesNo" }), "No");
  h._answers.push({ response: 2, checked: false });
  assert.equal(await dialog.message("Q", { buttons: "YesNoCancel" }), "Cancel");
  assert.deepEqual(h._dialogCalls.at(-1)[1].buttons, ["Yes", "No", "Cancel"]);
  h._answers.push({ response: 0, checked: false });
  assert.equal(await dialog.message("Q", { buttons: { ok: "Got it", cancel: "Later" } }), "Got it");
  h._answers.push({ response: 1, checked: false });
  assert.equal(await dialog.message("Q", { buttons: { yes: "Save", no: "Discard", cancel: "Back" } }), "Discard");
  h._answers.push({ response: 0, checked: false });
  assert.equal(await dialog.message("Q", { buttons: "OkCancel" }), "Ok");
  assert.equal(await dialog.ask("Q?"), true);
  assert.equal(h._dialogCalls.at(-1)[1].title, "Notes");
});

test("capabilities: absent means allow and log capability.unchecked once", async () => {
  const h = install("linux");
  await clip.writeText("a");
  await clip.writeText("b");
  assert.equal(h.log().filter((e) => e.kind === "capability.unchecked").length, 1);
});

test("capabilities: a call without its permission rejects with the runtime's kind of message", async () => {
  const h = install("linux");
  await withCaps(["core:default", "dialog:allow-open"], async () => {
    h._answers.push(["/a"]);
    assert.equal(await dialog.open(), "/a");
    await assert.rejects(dialog.save(), (e) => typeof e === "string" && /plugin:dialog\|save not allowed\. Permissions associated with this command: dialog:allow-save/.test(e));
    assert.ok(h.log().some((e) => e.kind === "capability.denied" && e.detail.permission === "dialog:allow-save"));
    await assert.rejects(app.setTheme("dark"), /core:app:allow-set-app-theme/);
    assert.equal(await app.getName(), "My App");
    await assert.rejects(win.getCurrentWindow().setTitle("x"), /core:window:allow-set-title/);
    assert.equal(await win.getCurrentWindow().title(), "My App");
  });
  await withCaps(["core:window:allow-set-title", "dialog:default"], async () => {
    await win.getCurrentWindow().setTitle("ok");
    h._answers.push(null);
    assert.equal(await dialog.save(), null);
  });
});

test("capabilities: fs needs the permission and a scope, and never allows ..", async () => {
  const h = install("linux");
  const appDir = h.paths.join(h.paths.get("home"), ".local", "share", "dev.shipvo.my-app");
  h.fs.mkdir(appDir, { recursive: true });
  h.fs.writeFile(h.paths.join(appDir, "a.txt"), "x");
  h.fs.writeFile("/home/me/Documents/d.txt", "doc");
  await withCaps(["fs:allow-read-text-file"], async () => {
    assert.equal(await fs.readTextFile("a.txt", { baseDir: fs.BaseDirectory.AppData }), "x");
    await assert.rejects(fs.readTextFile("/home/me/Documents/d.txt"), /forbidden path: \/home\/me\/Documents\/d\.txt/);
    await assert.rejects(fs.writeTextFile("a.txt", "y", { baseDir: fs.BaseDirectory.AppData }), /fs:allow-write-text-file/);
  });
  await withCaps(["fs:allow-read-text-file", { identifier: "fs:scope", allow: [{ path: "$DOCUMENT/**" }], deny: [{ path: "$DOCUMENT/secret/**" }] }], async () => {
    assert.equal(await fs.readTextFile("/home/me/Documents/d.txt"), "doc");
    h.fs.mkdir("/home/me/Documents/secret", { recursive: true });
    h.fs.writeFile("/home/me/Documents/secret/s.txt", "s");
    await assert.rejects(fs.readTextFile("/home/me/Documents/secret/s.txt"), /forbidden path/);
  });
  // .. is refused even with no capability config
  await assert.rejects(fs.readTextFile("/home/me/Documents/../Documents/d.txt"), /parent directory/);
  await assert.rejects(fs.readTextFile("../x", { baseDir: fs.BaseDirectory.Document }), /parent directory/);
});

test("capabilities: opener and shell scopes", async () => {
  const h = install("linux");
  await assert.rejects(opener.openUrl("file:///etc/passwd"), /Not allowed to open url/);
  await opener.openUrl("mailto:a@b.c");
  await withCaps(["opener:default"], async () => {
    await opener.openUrl("https://example.com");
    await assert.rejects(opener.openPath("/x"), /opener:allow-open-path/);
  });
  await withCaps([], async () => {
    await assert.rejects(shell.open("https://example.com"), /shell:allow-open/);
  });
  assert.ok(h._shellCalls.length >= 2);
});

test("fs: size recurses, handles read and write, watch reports plugin writes, stat fills mode", async () => {
  const h = install("linux");
  await fs.mkdir("/home/me/Documents/w/sub", { recursive: true });
  await fs.writeTextFile("/home/me/Documents/w/a.txt", "12345");
  await fs.writeTextFile("/home/me/Documents/w/sub/b.txt", "123");
  assert.equal(await fs.size("/home/me/Documents/w"), 8);
  const events = [];
  const stop = await fs.watch("/home/me/Documents/w", (e) => events.push(Object.keys(e.type)[0]), { recursive: true });
  await fs.writeTextFile("/home/me/Documents/w/sub/c.txt", "z");
  await fs.writeTextFile("/home/me/Documents/w/sub/c.txt", "zz");
  await fs.remove("/home/me/Documents/w/sub/c.txt");
  stop();
  await fs.writeTextFile("/home/me/Documents/w/sub/d.txt", "z");
  assert.deepEqual(events, ["create", "modify", "remove"]);
  const f = await fs.create("/home/me/Documents/w/h.bin");
  assert.equal(await f.write(new Uint8Array([1, 2, 3, 4])), 4);
  assert.equal(await f.seek(1, fs.SeekMode.Start), 1);
  const buf = new Uint8Array(2);
  assert.equal(await f.read(buf), 2);
  assert.deepEqual([...buf], [2, 3]);
  assert.equal(await f.read(new Uint8Array(8)), 1);
  assert.equal(await f.read(new Uint8Array(8)), null);
  await f.truncate(2);
  assert.equal((await f.stat()).size, 2);
  await f.close();
  const o = await fs.open("/home/me/Documents/w/h.bin", { read: true });
  assert.equal(o.rid > 0, true);
  await assert.rejects(fs.open("/home/me/Documents/w/none.bin"), (e) => e.code === "ENOENT");
  const st = await fs.stat("/home/me/Documents/w/a.txt");
  assert.equal(st.mode, 0o100644);
  assert.equal(st.fileAttributes, null);
  const w = install("windows");
  w.fs.writeFile(w.paths.join(w.paths.get("documents"), "x.txt"), "x");
  const wst = await fs.stat(w.paths.join(w.paths.get("documents"), "x.txt"));
  assert.equal(wst.fileAttributes, 32);
  assert.equal(wst.mode, null);
  void h;
});

test("fs readTextFile honours encoding", async () => {
  const h = install("linux");
  h.fs.writeFile("/home/me/Documents/u16.txt", new Uint8Array([0x68, 0x00, 0x69, 0x00]));
  assert.equal(await fs.readTextFile("/home/me/Documents/u16.txt", { encoding: "utf-16le" }), "hi");
});

test("clipboard images and secrets", async () => {
  const h = install("linux");
  await assert.rejects(clip.readImage(), /does not contain an image/);
  await clip.writeImage(await image.Image.new([255, 0, 0, 255], 1, 1));
  const img = await clip.readImage();
  assert.deepEqual(await img.size(), { width: 1, height: 1 });
  assert.deepEqual([...(await img.rgba())], [255, 0, 0, 255]);
  await clip.writeSecret("pw");
  assert.equal(h.clipboard.readText(), "pw");
  await assert.rejects(clip.readImage(), /does not contain an image/);
});

test("notification onAction fires on click, only for notifications shown while a listener existed", async () => {
  const h = install("linux");
  let click;
  h.notifications.on = (ev, cb) => { if (ev === "click") click = cb; return () => {}; };
  notif.sendNotification({ title: "before" });
  const before = h.notifications.list()[0].id;
  const got = [];
  const l = await notif.onAction((e) => got.push([e.actionId, e.notification.title]));
  notif.sendNotification({ id: 7, title: "after" });
  click({ id: before });
  click({ id: "7" });
  assert.deepEqual(got, [["tap", "after"]]);
  await notif.registerActionTypes([{ id: "t", actions: [{ id: "a", title: "A" }] }]);
  assert.equal((await notif.active()).length, 2);
  await notif.removeActive([{ id: 7 }]);
  assert.equal(h.notifications.list().length, 1);
  await notif.removeAllActive();
  assert.equal(h.notifications.list().length, 0);
  await l.unregister();
});

test("shell spawn emits stdout lines and close; kill stops it; unmocked rejects", async () => {
  install("linux");
  mocks.clearCommands();
  mocks.registerCommands({ "shell:ls": () => ({ code: 3, stdout: "a\nb\n", stderr: "warn" }) });
  const cmd = shell.Command.create("ls", ["-l"]);
  const out = [], err = [], events = [];
  cmd.stdout.on("data", (l) => out.push(l));
  cmd.stderr.on("data", (l) => err.push(l));
  const done = new Promise((r) => cmd.on("close", (e) => { events.push(e); r(); }));
  const child = await cmd.spawn();
  assert.equal(typeof child.pid, "number");
  await done;
  assert.deepEqual(out, ["a", "b"]);
  assert.deepEqual(err, ["warn"]);
  assert.deepEqual(events, [{ code: 3, signal: null }]);
  await assert.rejects(shell.Command.create("nope").spawn(), /no simulator mock/);
  mocks.clearCommands();
});

test("store: debounced autosave, createNew, overrideDefaults, reload ignoreDefaults", async () => {
  const h = install("linux");
  const file = h.paths.join("/home/me/.local/share/dev.shipvo.my-app", "d.json");
  const s = await store.Store.load("d.json", { autoSave: 20, defaults: { a: 1 } });
  await s.set("b", 2);
  assert.equal(h.fs.exists(file), false);
  await sleep(60);
  assert.deepEqual(JSON.parse(h.fs.readFile(file, "utf8")), { a: 1, b: 2 });
  const o = await store.Store.load("d.json", { createNew: true, defaults: { z: 9 } });
  assert.notEqual(o, s);
  assert.deepEqual(await o.keys(), ["z"]);
  await o.close();
  const ov = await store.Store.load("d.json", { overrideDefaults: true, defaults: { a: 100 }, autoSave: false });
  assert.equal(await ov.get("a"), 100);
  await ov.close();
  const plain = await store.Store.load("d.json", { defaults: { a: 5, q: 1 }, autoSave: false });
  assert.equal(await plain.get("a"), 1);
  assert.equal(await plain.get("q"), 1);
  await plain.reload({ ignoreDefaults: true });
  assert.equal(await plain.has("q"), false);
  assert.ok(plain.rid > 0);
});

test("process.exit and app.exit close every window and log app.exit", async () => {
  let h = install("linux");
  new win.Window("two", {});
  await proc.exit(2);
  assert.equal(h.windows.list().length, 0);
  assert.equal(h.log().find((e) => e.kind === "app.exit").detail.code, 2);
  h = install("linux");
  await app.exit();
  assert.equal(h.windows.list().length, 0);
  h = install("linux");
  await proc.relaunch();
  assert.ok(h.log().some((e) => e.kind === "app.relaunch"));
});

test("app show/hide are macOS only; the rest of the app API", async () => {
  let h = install("windows");
  await app.hide();
  assert.equal(h.windows.get("main").visible, true);
  assert.ok(h.log().some((e) => e.kind === "plugin.unsupported" && e.detail.function === "hide"));
  h = install("mac");
  await app.hide();
  assert.equal(h.windows.get("main").visible, false);
  assert.equal(await app.supportsMultipleWindows(), true);
  assert.deepEqual(await app.fetchDataStoreIdentifiers(), []);
  await app.setTheme("dark");
  assert.equal(h.theme.get(), "dark");
  await app.setTheme(null);
  assert.equal(h.theme.get(), "light");
});

test("http.fetch uses an http:fetch mock and never the network", async () => {
  const h = install("linux");
  mocks.clearCommands();
  await assert.rejects(http.fetch("https://x.test/a"), /has no simulator mock/);
  mocks.registerCommands({ "http:fetch": ({ url, method }) => ({ status: 201, body: { url, method } }) });
  const r = await http.fetch("https://x.test/a", { method: "post" });
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { url: "https://x.test/a", method: "POST" });
  assert.ok(h.log().some((e) => e.kind === "invoke.unmocked"));
  mocks.clearCommands();
});

test("log, window-state, autostart, updater, deep-link, cli, positioner", async () => {
  const h = install("linux");
  const seen = [];
  const off = await log.attachLogger((p) => seen.push(p));
  await log.info("hello");
  await log.error("bad");
  off();
  assert.deepEqual(seen.map((p) => [p.level, p.message]), [[3, "hello"], [5, "bad"]]);
  assert.ok(h.log().some((e) => e.kind === "log.error"));

  h.windows.setBounds("main", { x: 11, y: 12, width: 400, height: 300 });
  await wstate.saveWindowState();
  h.windows.setBounds("main", { x: 0, y: 0, width: 100, height: 100 });
  await wstate.restoreStateCurrent(wstate.StateFlags.SIZE);
  assert.equal(h.windows.get("main").width, 400);
  assert.equal(h.windows.get("main").x, 0);
  await wstate.restoreStateCurrent();
  assert.equal(h.windows.get("main").x, 11);

  assert.equal(await auto.isEnabled(), false);
  await auto.enable();
  assert.equal(await auto.isEnabled(), true);
  await auto.disable();

  assert.equal(await updater.check(), null);

  const urls = [];
  await deep.onOpenUrl((u) => urls.push(...u));
  mocks.simulateOpenUrl(["myapp://a"]);
  await sleep(5);
  assert.deepEqual(urls, ["myapp://a"]);
  assert.equal(await deep.getCurrent(), null);
  await deep.register("myapp");
  assert.equal(await deep.isRegistered("myapp"), true);

  assert.deepEqual(await cli.getMatches(), { args: {}, subcommand: null });

  await pos.moveWindow(pos.Position.TopLeft);
  assert.deepEqual([h.windows.get("main").x, h.windows.get("main").y], [0, 28]);
  await pos.moveWindow(pos.Position.BottomRight);
  const w = h.windows.get("main");
  assert.equal(w.x + w.width, 1280);
});

test("plugins the simulator cannot run reject, log plugin.unsupported, and never pretend success", async () => {
  const h = install("linux");
  await assert.rejects(ws.default.connect("wss://x.test"), /websocket\.connect has no simulator build/);
  await assert.rejects(upload.download("https://x.test/f", "/tmp/f"), /upload\.download/);
  await assert.rejects(upload.upload("https://x.test/f", "/tmp/f"), /upload\.upload/);
  await assert.rejects(sql.default.load("sqlite:a.db"), /sql\.load/);
  await assert.rejects(strong.Stronghold.load("v.hold", "pw"), /stronghold\.load/);
  const kinds = h.log().filter((e) => e.kind === "plugin.unsupported").map((e) => e.detail.plugin);
  assert.deepEqual(kinds, ["websocket", "upload", "upload", "sql", "stronghold"]);
});

test("unsupported plugins use a <plugin>:<fn> mock when one is registered, and name the key when not", async () => {
  const h = install("linux");
  mocks.clearCommands();
  await assert.rejects(sql.default.load("sqlite:a.db"), (e) => /"sql:load"/.test(e));
  await assert.rejects(upload.download("https://x.test/f", "/tmp/f"), (e) => /"upload:download"/.test(e));
  assert.equal(h.log().filter((e) => e.kind === "plugin.unsupported").at(-1).detail.mock, "upload:download");
  mocks.registerCommands({
    "sql:load": ({ path }) => ({ opened: path }),
    "sql:select": ({ query, bindValues }) => [{ q: query, n: bindValues.length }],
    "sql:execute": () => ({ rowsAffected: 2, lastInsertId: 5 }),
    "stronghold:load": ({ path, password }) => { if (password !== "pw") throw new Error("bad password"); return null; },
    "stronghold:save": () => undefined,
    "upload:upload": ({ url }) => `uploaded to ${url}`,
    "upload:download": ({ filePath }) => { h.fs.writeFile(filePath, "data"); },
    "websocket:connect": ({ url }) => ({ url }),
    "websocket:send": ({ message }) => { if (message === "boom") throw "nope"; },
  });
  const db = await sql.default.load("sqlite:a.db");
  assert.ok(db instanceof sql.default);
  assert.deepEqual(await db.select("select 1", [1, 2]), [{ q: "select 1", n: 2 }]);
  assert.deepEqual(await db.execute("insert"), { rowsAffected: 2, lastInsertId: 5 });
  await assert.rejects(strong.Stronghold.load("v.hold", "wrong"), (e) => e === "bad password");
  const sh = await strong.Stronghold.load("v.hold", "pw");
  await sh.save();
  assert.equal(await upload.upload("https://x.test/u", "/tmp/f"), "uploaded to https://x.test/u");
  await upload.download("https://x.test/f", "/home/me/Documents/dl.txt");
  assert.equal(h.fs.readFile("/home/me/Documents/dl.txt", "utf8"), "data");
  const sock = await ws.default.connect("wss://x.test");
  await sock.send("hi");
  await assert.rejects(sock.send("boom"), (e) => e === "nope");
  assert.ok(h.log().some((e) => e.kind === "invoke.call" && e.detail.command === "sql:select"));
  // app and updater use the same helper
  await assert.rejects(updater.check().then(() => new updater.Update().download()), (e) => /"updater:Update.download"/.test(e));
  mocks.clearCommands();
});

test("os arch values and global shortcut ids", async () => {
  install("mac");
  assert.equal(os.arch(), "aarch64");
  const ids = [];
  await gs.register("CommandOrControl+Q", (e) => ids.push(e.id));
  await gs.register("Alt+1", (e) => ids.push(e.id));
  const h = globalThis.__SHIPVO_DESKTOP_HOST__;
  h.shortcuts.press("CmdOrCtrl+Q");
  h.shortcuts.press("Alt+1");
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[0], ids[2]);
});
