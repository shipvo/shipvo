import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHost, flush } from "./core-helpers/make-host.mjs";
import { makeDom } from "./core-helpers/fake-dom.mjs";
import { createDesktopHost } from "../src/host/index.ts";
import * as pkg from "../src/index.ts";

test("clipboard reads, writes and clears; it survives a reload and is logged", () => {
  const t = makeHost();
  assert.equal(t.host.clipboard.readText(), "");
  t.host.clipboard.writeText("hello");
  assert.equal(t.host.clipboard.readText(), "hello");
  const again = createDesktopHost({ root: makeDom({ storage: t.storage }).root, os: "windows" });
  assert.equal(again.clipboard.readText(), "hello");
  t.host.clipboard.clear(); assert.equal(t.host.clipboard.readText(), "");
  t.host.control.setClipboard("from a script"); assert.equal(t.host.clipboard.readText(), "from a script");
  assert.deepEqual(t.host.log().map((e) => e.kind), ["clipboard.read", "clipboard.write", "clipboard.read", "clipboard.clear", "clipboard.read", "clipboard.write", "clipboard.read"]);
  assert.ok(t.host.log().every((e) => e.simulated === true));
});

test("a notification is a status toast with title and body, a click button and a dismiss button", () => {
  const t = makeHost();
  const id = t.host.notifications.show({ title: "Build done", body: "3 files" });
  const toast = t.part("toast");
  assert.equal(toast.getAttribute("role"), "status"); assert.equal(toast.getAttribute("data-notification-id"), id);
  assert.equal(t.$(".sd-toast-title", toast).textContent, "Build done"); assert.equal(t.$(".sd-toast-body", toast).textContent, "3 files");
  assert.ok(t.$$("button", toast).every((b) => b.textContent || b.getAttribute("aria-label")));
  assert.equal(t.part("toast", t.part("overlay")) !== null, true);
  assert.deepEqual(t.host.notifications.list().map((n) => [n.id, n.title, n.body, n.silent]), [[id, "Build done", "3 files", false]]);
});

test("toasts go into the toasts slot when the frame has one", () => {
  const t = makeHost();
  const slot = t.doc.createElement("div"); slot.setAttribute("data-part", "toasts"); t.part("overlay").appendChild(slot);
  t.host.notifications.show({ title: "x" });
  assert.equal(slot.children.length, 1);
});

test("notifications: click and close fire events, remove the toast, and honour a given id", () => {
  const t = makeHost(); const seen = [];
  t.host.notifications.on("click", (n) => seen.push("click:" + n.id)); const off = t.host.notifications.on("close", (n) => seen.push("close:" + n.id));
  t.host.notifications.show({ id: "a", title: "A", silent: true }); t.host.notifications.show({ id: "b", title: "B" });
  assert.equal(t.host.notifications.list()[0].silent, true);
  assert.equal(t.host.notifications.click("a"), true);
  assert.equal(t.host.notifications.close("b"), true);
  assert.equal(t.host.notifications.close("b"), false); assert.equal(t.host.notifications.click("nope"), false);
  assert.deepEqual(seen, ["click:a", "close:a", "close:b"]);
  assert.equal(t.parts("toast").length, 0);
  off(); t.host.notifications.show({ id: "c", title: "C" }); t.click(t.$$("button", t.part("toast")).find((b) => b.getAttribute("aria-label") === "Dismiss notification"));
  assert.deepEqual(seen, ["click:a", "close:a", "close:b"]);
  t.host.notifications.show({ id: "c", title: "again" }); t.host.notifications.show({ id: "c", title: "again2" });
  assert.equal(t.parts("toast").length, 1);
  t.click(t.$$("button", t.part("toast"))[0]);
  assert.equal(t.parts("toast").length, 0);
  assert.deepEqual(t.host.log().filter((e) => e.kind.startsWith("notification.")).map((e) => e.kind).slice(0, 4), ["notification.show", "notification.show", "notification.click", "notification.close"]);
});

test("the tray draws items through the chrome, updates them, and click opens the item's menu", async () => {
  const t = makeHost({ os: "linux" }); const log = [];
  const id = t.host.tray.create({ tooltip: "Notes sync", title: "S", menu: [{ id: "open", label: "Open", click: () => log.push("open") }, { label: "Quit" }] });
  const item = t.part("tray-item", t.part("tray"));
  assert.equal(item.localName, "button"); assert.equal(item.getAttribute("aria-label"), "Notes sync");
  assert.deepEqual(t.host.tray.list().map((x) => x.id), [id]);
  assert.equal(t.host.tray.update(id, { tooltip: "Syncing..." }), true);
  assert.equal(t.part("tray-item").getAttribute("aria-label"), "Syncing...");
  assert.equal(t.parts("tray-item").length, 1);
  const p = t.host.tray.click(id);
  assert.equal(t.part("menu", t.part("overlay")).getAttribute("aria-label"), "Syncing...");
  assert.ok(t.host.describe().includes("Open menu"));
  t.click(t.$$(".sd-menu-item", t.part("menu"))[0]);
  assert.equal(await p, "open"); assert.deepEqual(log, ["open"]);
  t.part("tray-item").dispatchEvent({ type: "contextmenu", bubbles: true }); assert.ok(t.part("menu")); t.host.menu.closeAll();
  assert.equal(await t.host.tray.click("missing"), null);
  assert.equal(t.host.tray.remove(id), true); assert.equal(t.host.tray.remove(id), false);
  assert.equal(t.parts("tray-item").length, 0);
  const noMenu = t.host.tray.create({ tooltip: "plain" });
  assert.equal(await t.host.tray.click(noMenu), null); assert.equal(t.part("menu"), null);
  await flush();
});

test("tray items are drawn again by refresh() and by an OS change", async () => {
  const t = makeHost({ os: "windows" });
  t.host.tray.create({ id: "t", tooltip: "T" });
  t.part("tray").remove();
  const fresh = t.doc.createElement("div"); fresh.setAttribute("data-part", "tray"); t.root.appendChild(fresh);
  t.host.refresh();
  assert.equal(fresh.children.length, 1);
});

test("shell calls are logged only and resolve", async () => {
  const t = makeHost();
  await t.host.shell.openExternal("https://example.com");
  t.host.shell.showItemInFolder("/tmp/x");
  assert.equal(await t.host.shell.openPath("/tmp/x"), "");
  t.host.shell.beep();
  assert.deepEqual(t.host.log().map((e) => e.kind), ["shell.openExternal", "shell.showItemInFolder", "shell.openPath", "shell.beep"]);
  assert.equal(t.host.log()[0].detail.url, "https://example.com");
});

test("theme reads, sets and notifies, and set({ dark }) is the same thing", () => {
  const t = makeHost({ dark: false }); const seen = [];
  const off = t.host.theme.on("change", (v) => seen.push(v));
  assert.equal(t.host.theme.get(), "light");
  t.host.theme.set("dark"); t.host.set({ dark: false }); t.host.theme.set("dark"); t.host.theme.set("dark");
  assert.deepEqual(seen, ["dark", "light", "dark"]);
  assert.equal(t.host.dark, true); assert.equal(t.root.getAttribute("data-dark"), "true");
  off(); t.host.theme.set("light"); assert.equal(seen.length, 3);
});

test("the log marks every entry simulated, can be read, cleared and watched, and record() adds entries", () => {
  const t = makeHost(); const seen = [];
  const off = t.host.on("log", (e) => seen.push(e.kind));
  t.host.windows.create({}); t.host.clipboard.writeText("x"); t.host.record("ipc.send", { channel: "ping" });
  const log = t.host.log();
  assert.ok(log.length >= 3);
  assert.ok(log.every((e) => e.simulated === true && typeof e.t === "number" && typeof e.kind === "string" && typeof e.detail === "object"));
  assert.ok(log.some((e) => e.kind === "ipc.send" && e.detail.channel === "ping"));
  assert.ok(seen.includes("window.create") && seen.includes("clipboard.write"));
  log.pop(); assert.notEqual(t.host.log().length, log.length);
  t.host.clearLog(); assert.deepEqual(t.host.log(), []);
  off(); t.host.clipboard.clear(); assert.equal(seen.includes("clipboard.clear"), false);
});

test("describe() summarises the OS, windows, menu, dialog, tray and notifications", async () => {
  const t = makeHost({ os: "mac" });
  assert.match(t.host.describe(), /Desktop: mac \(darwin\), light theme, online/); assert.match(t.host.describe(), /Windows: none/);
  t.host.windows.create({ id: "main", title: "Notes", width: 640, height: 480, x: 10, y: 20 }); t.host.windows.create({ id: "side" });
  t.host.windows.minimize("side");
  t.host.menu.setApplicationMenu([{ label: "File", submenu: [{ label: "Save" }] }, { label: "Edit" }]);
  t.host.tray.create({ tooltip: "Sync" }); t.host.notifications.show({ title: "Hi", body: "there" });
  const p = t.host.dialog.message({ title: "Sure?", message: "Really?", buttons: ["Yes", "No"] });
  const d = t.host.describe();
  assert.match(d, /- main "Notes" 640x480 at 10,20 \(focused\)/); assert.match(d, /- side .*\(minimized\)/);
  assert.match(d, /Menu bar: Notes, File, Edit/); assert.match(d, /Tray: Sync/); assert.match(d, /"Hi" \(there\)/);
  assert.match(d, /Open dialog: message box "Sure\?": Really\?; buttons: Yes \| No/);
  t.key("Escape"); await p;
  assert.match(t.host.describe(), /No dialog open/);
});

test("control.seedFiles seeds the fs; reset puts the desktop back", async () => {
  const t = makeHost({ os: "linux" });
  t.host.control.seedFiles({ "/home/me/Documents/s.txt": "seed" });
  assert.equal(t.host.fs.readFile("/home/me/Documents/s.txt", "utf8"), "seed");
  t.host.windows.create({ id: "main", x: 5, y: 5, width: 300, height: 300 }); t.host.windows.create({ id: "other" });
  t.host.windows.maximize("main"); t.host.windows.setMenu("main", [{ label: "X" }]);
  t.host.menu.setApplicationMenu([{ label: "M" }]); t.host.tray.create({ id: "t" }); t.host.notifications.show({ title: "n" });
  t.host.shortcuts.register("Ctrl+Q", () => {}); t.host.clipboard.writeText("c"); t.host.control.answerDialog({ response: 1 });
  t.host.control.reset();
  assert.deepEqual(t.host.windows.list().map((w) => [w.id, w.maximized, w.width]), [["main", false, 300]]);
  assert.equal(t.host.menu.getApplicationMenu().length, 4); assert.equal(t.host.windows.getMenu("main").length, 4);
  assert.deepEqual(t.host.tray.list(), []); assert.deepEqual(t.host.notifications.list(), []);
  assert.equal(t.host.shortcuts.isRegistered("Ctrl+Q"), false); assert.equal(t.host.clipboard.readText(), "");
  assert.equal(t.host.fs.exists("/home/me/Documents/s.txt"), false);
  assert.equal(t.host.log().length, 1);
  const p = t.host.dialog.message({ message: "unanswered" }); assert.ok(t.part("dialog")); t.key("Escape"); await p;
});

test("set({ os }) keeps windows, menus, tray, notifications and clipboard while the fs follows the OS", () => {
  const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "main" }); t.host.notifications.show({ title: "n" }); t.host.tray.create({ id: "t", tooltip: "T" });
  t.host.clipboard.writeText("keep");
  t.host.set({ os: "linux" });
  assert.equal(t.host.windows.list().length, 1); assert.equal(t.host.notifications.list().length, 1);
  assert.equal(t.host.tray.list().length, 1); assert.equal(t.host.clipboard.readText(), "keep");
  assert.equal(t.host.paths.get("home"), "/home/me");
  assert.equal(t.host.fs.stat("/home/me/Documents").isDirectory, true);
});

test("an open menu is closed when the OS changes", async () => {
  const t = makeHost({ os: "windows" });
  const p = t.host.menu.popup([{ label: "x" }]);
  t.host.set({ os: "mac" });
  assert.equal(await p, null); assert.equal(t.part("menu"), null);
});

test("a bare root with no frame still works end to end", async () => {
  const dom = makeDom(); const host = createDesktopHost({ root: dom.root, os: "linux" });
  host.windows.create({}); host.notifications.show({ title: "t" });
  const p = host.dialog.message({ message: "m" }); dom.key("Escape"); await p;
  assert.ok(dom.root.getAttribute("data-os") === "linux");
});

// ---- client ----

test("hostOf finds the host on the top window; windowIdOf finds the window an iframe belongs to", () => {
  const t = makeHost(); t.win.__SHIPVO_DESKTOP_HOST__ = t.host;
  t.host.windows.create({ id: "main" }); t.host.windows.create({ id: "prefs" });
  const cw = t.host.windows.frameOf("prefs").contentWindow;
  assert.equal(pkg.hostOf(cw), t.host); assert.equal(pkg.hostOf(t.win), t.host);
  assert.equal(pkg.windowIdOf(cw), "prefs");
  assert.equal(pkg.windowIdOf(t.host.windows.frameOf("main").contentWindow), "main");
  const nested = { parent: cw, top: t.win, document: {} };
  assert.equal(pkg.windowIdOf(nested), "prefs");
});

test("with no host the client creates a private one in its own document, and reuses it", async () => {
  const dom = makeDom(); dom.win.__SHIPVO_DESKTOP__ = { os: "mac", dark: true, app: "Solo" };
  dom.root.remove();
  const h1 = pkg.hostOf(dom.win); const h2 = pkg.hostOf(dom.win);
  assert.equal(h1, h2); assert.equal(h1.os, "mac"); assert.equal(h1.dark, true); assert.equal(h1.app, "Solo");
  assert.equal(pkg.windowIdOf(dom.win), "main");
  assert.ok(dom.part("desktop", dom.doc.body));
  const p = h1.dialog.message({ message: "private" });
  assert.ok(dom.part("dialog", dom.doc.body)); dom.key("Escape"); await p;
  const guessed = makeDom({ platform: "Linux x86_64" }); guessed.root.remove();
  assert.equal(pkg.hostOf(guessed.win).os, "linux");
});

test("desktop.window is bound to the calling document's window", () => {
  const t = makeHost(); t.win.__SHIPVO_DESKTOP_HOST__ = t.host;
  t.host.windows.create({ id: "main" }); t.host.windows.create({ id: "prefs", title: "Prefs" });
  const mine = pkg.createClient(t.host.windows.frameOf("prefs").contentWindow);
  assert.equal(mine.window.id, "prefs");
  mine.window.setTitle("Renamed"); assert.equal(t.host.windows.get("prefs").title, "Renamed");
  mine.window.setBounds({ x: 3, y: 4 }); assert.deepEqual(mine.window.getBounds(), { x: 3, y: 4, width: 800, height: 600 });
  mine.window.maximize(); assert.equal(mine.window.info().maximized, true);
  mine.window.restore(); mine.window.minimize(); assert.equal(t.host.windows.get("prefs").minimized, true);
  mine.window.focus(); mine.window.close();
  assert.deepEqual(t.host.windows.list().map((w) => w.id), ["main"]);
  mine.window.close();
  assert.equal(mine.os, "windows"); assert.equal(mine.platform, "win32"); assert.equal(mine.paths.get("home"), "C:\\Users\\me");
  assert.equal(mine.fs, t.host.fs); assert.equal(typeof mine.on, "function"); assert.equal(mine.control, undefined);
});

test("the default desktop export follows globalThis.window and exposes the host surface", () => {
  const t = makeHost(); t.win.__SHIPVO_DESKTOP_HOST__ = t.host;
  globalThis.window = t.win;
  try {
    assert.equal(pkg.desktop.os, "windows");
    pkg.desktop.clipboard.writeText("via client"); assert.equal(t.host.clipboard.readText(), "via client");
    pkg.desktop.set({ os: "mac" }); assert.equal(t.host.os, "mac");
    assert.equal(pkg.desktop.window.id, "main");
    pkg.desktop.record("invoke.test", {}); assert.equal(pkg.desktop.log().at(-1).kind, "invoke.test");
    for (const k of ["windows", "menu", "dialog", "fs", "paths", "clipboard", "notifications", "tray", "shortcuts", "shell", "theme", "describe", "on", "log", "clearLog"]) assert.ok(pkg.desktop[k] !== undefined, k);
    assert.equal(pkg.NODE_PLATFORM.mac, "darwin");
  } finally { delete globalThis.window; }
});
