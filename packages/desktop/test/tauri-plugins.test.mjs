import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./tauri-helpers/setup.mjs";
import { install } from "./tauri-helpers/fake-host.mjs";

const dialog = await load("plugin-dialog.ts");
const fs = await load("plugin-fs.ts");
const clip = await load("plugin-clipboard-manager.ts");
const notif = await load("plugin-notification.ts");
const shell = await load("plugin-shell.ts");
const os = await load("plugin-os.ts");
const gs = await load("plugin-global-shortcut.ts");
const store = await load("plugin-store.ts");
const opener = await load("plugin-opener.ts");
const mocks = await load("mocks.ts");
const path = await load("path.ts");

test("dialog.open returns a string, an array with multiple, or null", async () => {
  const h = install("linux");
  h._answers.push(["/home/me/a.txt"]);
  assert.equal(await dialog.open({ filters: [{ name: "Text", extensions: ["txt"] }] }), "/home/me/a.txt");
  assert.deepEqual(h._dialogCalls.at(-1)[1].properties, ["openFile"]);
  assert.equal(h._dialogCalls.at(-1)[1].windowId, "main");
  h._answers.push(["/a", "/b"]);
  assert.deepEqual(await dialog.open({ multiple: true }), ["/a", "/b"]);
  assert.deepEqual(h._dialogCalls.at(-1)[1].properties, ["openFile", "multiSelections"]);
  h._answers.push(["/dir"]);
  assert.equal(await dialog.open({ directory: true }), "/dir");
  assert.deepEqual(h._dialogCalls.at(-1)[1].properties, ["openDirectory"]);
  assert.equal(await dialog.open(), null);
  h._answers.push(null);
  assert.equal(await dialog.open({ multiple: true }), null);
});

test("dialog.save returns a path or null", async () => {
  const h = install("linux");
  h._answers.push("/home/me/out.txt");
  assert.equal(await dialog.save({ defaultPath: "out.txt", title: "Save" }), "/home/me/out.txt");
  assert.equal(h._dialogCalls.at(-1)[1].defaultPath, "out.txt");
  assert.equal(await dialog.save(), null);
});

test("dialog.message, ask and confirm", async () => {
  const h = install("linux");
  assert.equal(await dialog.message("Saved", { title: "Done", kind: "info" }), "Ok");
  let box = h._dialogCalls.at(-1)[1];
  assert.equal(box.message, "Saved");
  assert.equal(box.title, "Done");
  assert.deepEqual(box.buttons, ["OK"]);
  h._answers.push({ response: 0, checked: false });
  assert.equal(await dialog.ask("Sure?"), true);
  assert.deepEqual(h._dialogCalls.at(-1)[1].buttons, ["Yes", "No"]);
  h._answers.push({ response: 1, checked: false });
  assert.equal(await dialog.ask("Sure?", { okLabel: "Go", cancelLabel: "Stop" }), false);
  assert.deepEqual(h._dialogCalls.at(-1)[1].buttons, ["Go", "Stop"]);
  h._answers.push({ response: 0, checked: false });
  assert.equal(await dialog.confirm("Delete?", "Careful"), true);
  box = h._dialogCalls.at(-1)[1];
  assert.equal(box.title, "Careful");
  assert.deepEqual(box.buttons, ["Ok", "Cancel"]);
  h._answers.push({ response: 1, checked: false });
  assert.equal(await dialog.confirm("Delete?"), false);
});

test("fs reads and writes text and bytes, absolute and with BaseDirectory", async () => {
  const h = install("linux");
  await fs.writeTextFile("/home/me/Documents/a.txt", "hi");
  assert.equal(await fs.readTextFile("/home/me/Documents/a.txt"), "hi");
  await fs.writeTextFile("b.txt", "base", { baseDir: fs.BaseDirectory.Document });
  assert.equal(h.fs.readFile("/home/me/Documents/b.txt", "utf8"), "base");
  assert.equal(await fs.readTextFile("b.txt", { baseDir: fs.BaseDirectory.Document }), "base");
  assert.equal(await fs.exists("b.txt", { baseDir: fs.BaseDirectory.Document }), true);
  assert.equal(await fs.exists("nope.txt", { baseDir: fs.BaseDirectory.Document }), false);
  await fs.writeFile("bin", new Uint8Array([1, 2, 3]), { baseDir: fs.BaseDirectory.Download });
  assert.deepEqual([...(await fs.readFile("/home/me/Downloads/bin"))], [1, 2, 3]);
  await fs.writeTextFile("b.txt", "!", { baseDir: fs.BaseDirectory.Document, append: true });
  assert.equal(await fs.readTextFile("/home/me/Documents/b.txt"), "base!");
  assert.equal(fs.BaseDirectory.Home, 21);
  assert.equal(fs.BaseDirectory.AppData, 14);
});

test("fs BaseDirectory.AppData resolves to the app data folder", async () => {
  const h = install("mac");
  const dir = await path.appDataDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeTextFile("cfg.json", "{}", { baseDir: fs.BaseDirectory.AppData });
  assert.equal(h.fs.exists(h.paths.join(dir, "cfg.json")), true);
});

test("fs readDir, mkdir, stat, rename, copyFile, remove", async () => {
  install("linux");
  await fs.mkdir("/home/me/Documents/p/q", { recursive: true });
  await fs.writeTextFile("/home/me/Documents/p/f.txt", "12345");
  const entries = await fs.readDir("/home/me/Documents/p");
  const byName = Object.fromEntries(entries.map((e) => [e.name, e]));
  assert.equal(byName.q.isDirectory, true);
  assert.equal(byName.q.isFile, false);
  assert.equal(byName["f.txt"].isFile, true);
  assert.equal(byName["f.txt"].isSymlink, false);
  const st = await fs.stat("/home/me/Documents/p/f.txt");
  assert.equal(st.size, 5);
  assert.equal(st.isFile, true);
  assert.ok(st.mtime instanceof Date);
  await fs.rename("/home/me/Documents/p/f.txt", "/home/me/Documents/p/g.txt");
  assert.equal(await fs.exists("/home/me/Documents/p/f.txt"), false);
  await fs.copyFile("/home/me/Documents/p/g.txt", "/home/me/Documents/p/h.txt");
  assert.equal(await fs.readTextFile("/home/me/Documents/p/h.txt"), "12345");
  await assert.rejects(fs.remove("/home/me/Documents/p"), (e) => e.code === "ENOTEMPTY");
  await fs.remove("/home/me/Documents/p", { recursive: true });
  assert.equal(await fs.exists("/home/me/Documents/p"), false);
});

test("fs errors carry a code and a message", async () => {
  install("linux");
  await assert.rejects(fs.readTextFile("/home/me/missing.txt"), (e) => e.code === "ENOENT" && /No such file/.test(e.message));
  await assert.rejects(fs.stat("/home/me/missing.txt"), (e) => e.code === "ENOENT");
  await assert.rejects(fs.writeTextFile("/home/me/Documents/x", "a", { createNew: true }).then(() => fs.writeTextFile("/home/me/Documents/x", "b", { createNew: true })), (e) => e.code === "EEXIST");
});

test("fs on windows resolves BaseDirectory through host paths", async () => {
  const h = install("windows");
  await fs.writeTextFile("n.txt", "w", { baseDir: fs.BaseDirectory.Desktop });
  assert.equal(h.fs.readFile(h.paths.join(h.paths.get("desktop"), "n.txt"), "utf8"), "w");
});

test("clipboard reads, writes and clears", async () => {
  const h = install("linux");
  await clip.writeText("copied");
  assert.equal(h.clipboard.readText(), "copied");
  assert.equal(await clip.readText(), "copied");
  await clip.writeHtml("<b>x</b>");
  assert.equal(await clip.readText(), "x");
  await clip.clear();
  assert.equal(await clip.readText(), "");
});

test("notification permission flow and sending", async () => {
  const h = install("linux");
  assert.equal(await notif.isPermissionGranted(), false);
  assert.equal(await notif.requestPermission(), "granted");
  assert.equal(await notif.isPermissionGranted(), true);
  notif.sendNotification({ title: "Hi", body: "There" });
  notif.sendNotification("Only title");
  assert.deepEqual(h.notifications.list().map((n) => [n.title, n.body]), [["Hi", "There"], ["Only title", ""]]);
  mocks.setNotificationPermission("denied");
  assert.equal(await notif.isPermissionGranted(), false);
  assert.equal(await notif.requestPermission(), "denied");
  notif.sendNotification("Blocked");
  assert.equal(h.notifications.list().length, 2);
});

test("shell.open and opener go to host.shell, odd schemes are refused", async () => {
  const h = install("linux");
  await shell.open("https://example.com");
  await opener.openUrl("https://example.org");
  await opener.openPath("/home/me/Documents");
  await opener.revealItemInDir("/home/me/Documents/a.txt");
  assert.deepEqual(h._shellCalls, [
    ["openExternal", "https://example.com"],
    ["openExternal", "https://example.org"],
    ["openPath", "/home/me/Documents"],
    ["showItemInFolder", "/home/me/Documents/a.txt"],
  ]);
  await assert.rejects(shell.open("file:///etc/passwd"), /Scope not defined/);
});

test("shell Command uses a shell:<program> mock", async () => {
  install("linux");
  mocks.clearCommands();
  mocks.registerCommands({ "shell:git": ({ args }) => ({ code: 0, stdout: args.join(" ") }) });
  const r = await shell.Command.create("git", ["status"]).execute();
  assert.deepEqual([r.code, r.stdout], [0, "status"]);
  await assert.rejects(shell.Command.create("ls").execute(), /no simulator mock/);
  mocks.clearCommands();
});

for (const [skin, want] of [["windows", { p: "windows", t: "windows", f: "windows", eol: "\r\n", ext: "exe", a: "x86_64" }], ["mac", { p: "macos", t: "macos", f: "unix", eol: "\n", ext: "", a: "aarch64" }], ["linux", { p: "linux", t: "linux", f: "unix", eol: "\n", ext: "", a: "x86_64" }]]) {
  test(`os reports the ${skin} skin`, async () => {
    install(skin, { locale: "fr-FR" });
    assert.equal(os.platform(), want.p);
    assert.equal(os.type(), want.t);
    assert.equal(os.family(), want.f);
    assert.equal(os.eol(), want.eol);
    assert.equal(os.exeExtension(), want.ext);
    assert.equal(os.arch(), want.a);
    assert.match(os.version(), /^\d+\.\d+\.\d+$/);
    assert.equal(await os.locale(), "fr-FR");
    assert.equal(typeof (await os.hostname()), "string");
  });
}

test("global shortcuts register, fire, and unregister", async () => {
  const h = install("linux");
  const fired = [];
  await gs.register("CommandOrControl+Shift+K", (e) => fired.push(e));
  assert.equal(await gs.isRegistered("CommandOrControl+Shift+K"), true);
  assert.equal(h.shortcuts.isRegistered("CmdOrCtrl+Shift+K"), true);
  h.shortcuts.press("CmdOrCtrl+Shift+K");
  assert.deepEqual(fired.map((e) => e.state), ["Pressed", "Released"]);
  assert.equal(fired[0].id, fired[1].id);
  assert.equal(fired[0].shortcut, "CommandOrControl+Shift+K");
  await assert.rejects(gs.register("CommandOrControl+Shift+K", () => {}), /already registered/);
  await gs.unregister("CommandOrControl+Shift+K");
  assert.equal(await gs.isRegistered("CommandOrControl+Shift+K"), false);
  await gs.register(["Alt+1", "Alt+2"], () => {});
  await gs.unregisterAll();
  assert.equal(await gs.isRegistered("Alt+1"), false);
});

test("store persists JSON in the simulated fs under the app data folder", async () => {
  const h = install("linux");
  const s = await store.Store.load("settings.json", { defaults: { theme: "light" } });
  assert.equal(await s.get("theme"), "light");
  const seen = [];
  await s.onKeyChange("theme", (v) => seen.push(v));
  await s.set("theme", "dark");
  await s.set("count", 3);
  assert.deepEqual(seen, ["dark"]);
  assert.deepEqual(await s.keys(), ["theme", "count"]);
  assert.equal(await s.has("count"), true);
  assert.equal(await s.length(), 2);
  await s.save();
  const file = h.paths.join(await path.appDataDir(), "settings.json");
  assert.deepEqual(JSON.parse(h.fs.readFile(file, "utf8")), { theme: "dark", count: 3 });
  assert.equal(await s.delete("count"), true);
  assert.equal(await s.delete("count"), false);
  await s.save();
  assert.equal(JSON.parse(h.fs.readFile(file, "utf8")).count, undefined);
  assert.equal((await store.getStore("settings.json")).path, file);
  // a second load of the same path is the same store; after close, a fresh one reads the file
  assert.equal(await store.Store.load("settings.json"), s);
  await s.close();
  const again = await store.load("settings.json");
  assert.notEqual(again, s);
  assert.equal(await again.get("theme"), "dark");
  await again.clear();
  await again.save();
  assert.deepEqual(JSON.parse(h.fs.readFile(file, "utf8")), {});
});

test("LazyStore loads on first use", async () => {
  const h = install("mac");
  const l = new store.LazyStore("lazy.json");
  await l.set("a", 1);
  assert.equal(await l.get("a"), 1);
  await l.save();
  assert.equal(h.fs.exists(h.paths.join(await path.appDataDir(), "lazy.json")), true);
});
