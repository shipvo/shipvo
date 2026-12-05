// Fixes from the native-behaviour study (docs/design/desktop-native-study.md): close requests, tray rules, default and app menus,
// roles, system shortcuts, browser-native UI in app frames, dialog rules, Windows file names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHost, flush } from "./core-helpers/make-host.mjs";
import { parseAccelerator, canonicalAccelerator, formatAccelerator, matchesEvent } from "../src/host/accel.ts";
import { roleAccelerator, defaultMenu, buildAppMenu, mnemonicOf } from "../src/host/menu-model.ts";
import { createFs, isValidWindowsName } from "../src/host/fs.ts";

const ids = (t) => t.host.windows.list().map((w) => w.id);
const winEl = (t, id) => t.parts("window").find((w) => w.getAttribute("data-window-id") === id);
const btn = (t, id, action) => t.parts("window-button", winEl(t, id)).find((b) => b.getAttribute("data-action") === action);
const overlayMenu = (t) => t.part("menu", t.part("overlay"));
const items = (t, from) => t.$$(".sd-menu-item", from ?? overlayMenu(t));
const label = (el) => el.querySelector(".sd-menu-label")?.textContent;

// ---- D01 close requests ----

test("D01: a close handler can veto the title-bar button, the close role, the shortcut and windows.close; destroy skips it", async () => {
  const t = makeHost({ os: "linux" });
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  let asked = 0; const off = t.host.windows.onCloseRequested("a", () => { asked++; return false; });
  t.click(btn(t, "a", "close")); assert.equal(asked, 1); assert.ok(ids(t).includes("a"));
  t.host.windows.focus("a");
  t.host.menu.click(["Window", "Close"]); assert.equal(asked, 2); assert.ok(ids(t).includes("a"));
  t.key("w", { ctrlKey: true }); assert.equal(asked, 3); assert.ok(ids(t).includes("a"));
  assert.equal(await t.host.windows.close("a"), false); assert.equal(asked, 4);
  assert.ok(t.host.log().some((e) => e.kind === "window.close-vetoed"));
  off();
  assert.equal(await t.host.windows.close("a"), true); assert.deepEqual(ids(t), ["b"]);
  t.host.windows.onCloseRequested("b", () => false);
  t.host.windows.destroy("b"); assert.deepEqual(ids(t), []);
});

test("D01: handlers may be async; no handler means the close is synchronous; the event fires first", async () => {
  const t = makeHost(); const seen = [];
  t.host.on("window", (e) => seen.push(e.action));
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  t.host.windows.close("b"); assert.deepEqual(ids(t), ["a"]);
  assert.deepEqual(seen.filter((a) => a.startsWith("close")), ["close-requested", "close"]);
  t.host.windows.onCloseRequested("a", () => new Promise((r) => setTimeout(() => r(false), 5)));
  const p = t.host.windows.close("a"); assert.deepEqual(ids(t), ["a"]);
  assert.equal(await p, false); assert.deepEqual(ids(t), ["a"]);
  t.host.windows.onCloseRequested("a", () => Promise.resolve());
  assert.equal(await t.host.windows.close("a"), false);
  assert.throws(() => t.host.windows.onCloseRequested("zz", () => {}), /No window/);
});

test("D01: a handler that asks to close the same window again does not loop; a throwing handler is logged and ignored", async () => {
  const t = makeHost(); t.host.windows.create({ id: "a" });
  let n = 0; t.host.windows.onCloseRequested("a", () => { n++; void t.host.windows.close("a"); return false; });
  await t.host.windows.close("a"); assert.equal(n, 1);
  const t2 = makeHost(); t2.host.windows.create({ id: "a" });
  t2.host.windows.onCloseRequested("a", () => { throw new Error("boom"); });
  assert.equal(await t2.host.windows.close("a"), true);
  assert.equal(t2.host.log().find((e) => e.kind === "window.error").detail.message, "boom");
});

// ---- D02 / D03 closing all, activate, last window ----

test("D02: closeAll asks every window and stops at the first veto; the quit role uses it", async () => {
  const t = makeHost({ os: "linux" });
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" }); t.host.windows.create({ id: "c" });
  const asked = []; for (const id of ["a", "b", "c"]) t.host.windows.onCloseRequested(id, () => { asked.push(id); return id !== "b"; });
  assert.equal(await t.host.windows.closeAll(), false);
  assert.deepEqual(asked, ["a", "b"]); assert.deepEqual(ids(t), ["b", "c"]);
  t.host.menu.setApplicationMenu([{ label: "F", submenu: [{ role: "quit" }] }]);
  t.host.menu.click(["F", "Quit"]); assert.deepEqual(ids(t), ["b", "c"]);
  t.host.windows.destroy("b");
  assert.equal(await t.host.windows.closeAll(), true); assert.deepEqual(ids(t), []);
});

test("D02: closing the last window reports window-all-closed with the platform default", () => {
  for (const [os, willQuit] of [["windows", true], ["linux", true], ["mac", false]]) {
    const t = makeHost({ os }); const seen = []; t.host.on("window-all-closed", (e) => seen.push(e.willQuit));
    t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
    t.host.windows.close("a"); assert.deepEqual(seen, [], os);
    t.host.windows.close("b"); assert.deepEqual(seen, [willQuit], os);
  }
});

test("D03: on mac a running app with no windows keeps a dock icon; clicking it is an activate event", () => {
  const t = makeHost({ os: "mac" }); const seen = [];
  t.host.on("activate", (e) => seen.push(e.hasVisibleWindows));
  t.host.windows.create({ id: "main" });
  const dockItems = () => t.parts("taskbar-item", t.part("dock"));
  assert.equal(dockItems().length, 1);
  t.host.windows.close("main");
  assert.equal(dockItems().length, 1); assert.equal(dockItems()[0].getAttribute("data-app-item"), "true");
  t.click(dockItems()[0]); assert.deepEqual(seen, [false]);
  t.host.windows.create({ id: "main" }); assert.equal(dockItems().length, 1); assert.equal(dockItems()[0].getAttribute("data-app-item"), null);
  t.host.windows.minimize("main"); t.click(dockItems()[0]); assert.deepEqual(seen, [false, false]);
  t.host.windows.close("main");
  t.host.setAppRunning(false); assert.equal(dockItems().length, 0); assert.equal(t.host.appRunning, false);
  t.host.setAppRunning(true); assert.equal(dockItems().length, 1);
});

test("D03: windows and linux have no dock icon for an app with no windows, and activate is mac only", () => {
  for (const os of ["windows", "linux"]) {
    const t = makeHost({ os }); const seen = []; t.host.on("activate", () => seen.push(1));
    t.host.windows.create({ id: "main" }); t.click(t.part("taskbar-item")); t.host.windows.close("main");
    assert.equal(t.parts("taskbar-item").length, 0, os); assert.deepEqual(seen, [], os);
  }
  const t = makeHost({ os: "windows" }); t.host.set({ os: "mac" });
  assert.equal(t.parts("taskbar-item").length, 1);
});

// ---- D22 / D23 / D50 tray ----

const trayTest = (os) => {
  const t = makeHost({ os }); const events = [];
  const id = t.host.tray.create({ id: "tr", tooltip: "T", menu: [{ id: "x", label: "X" }] });
  for (const n of ["click", "right-click", "double-click", "middle-click", "mouse-enter", "mouse-leave", "mouse-move"]) t.host.tray.on(n, (e) => events.push(e.type + ":" + e.openedMenu));
  const el = () => t.part("tray-item");
  return { t, id, events, el };
};

test("D50: windows tray: left click reports click and opens nothing, right click opens the menu, middle and double click are reported", async () => {
  const { t, events, el } = trayTest("windows");
  t.click(el()); assert.equal(overlayMenu(t), null);
  el().dispatchEvent({ type: "contextmenu", bubbles: true }); assert.ok(overlayMenu(t)); t.host.menu.closeAll();
  el().dispatchEvent({ type: "dblclick", bubbles: true });
  el().dispatchEvent({ type: "auxclick", button: 1, bubbles: true });
  el().dispatchEvent({ type: "mouseenter" }); el().dispatchEvent({ type: "mouseleave" });
  assert.deepEqual(events, ["click:false", "right-click:true", "double-click:false", "middle-click:false", "mouse-enter:false", "mouse-leave:false"]);
});

test("D50: mac tray: a click opens the menu and is reported; there is no middle click", async () => {
  const { t, id, events, el } = trayTest("mac");
  const p = t.host.tray.simulate(id, "click"); assert.ok(overlayMenu(t));
  t.click(items(t)[0]); assert.equal(await p, "x");
  el().dispatchEvent({ type: "auxclick", button: 1, bubbles: true });
  assert.deepEqual(events, ["click:true"]);
});

test("D50: linux tray reports click, right-click and double-click only; right click opens the menu", async () => {
  const { t, id, events, el } = trayTest("linux");
  await t.host.tray.simulate(id, "click"); assert.equal(overlayMenu(t), null);
  const p = t.host.tray.simulate(id, "right-click"); assert.ok(overlayMenu(t)); t.host.menu.closeAll(); assert.equal(await p, null);
  el().dispatchEvent({ type: "mouseenter" }); await t.host.tray.simulate(id, "middle-click"); await t.host.tray.simulate(id, "double-click");
  assert.deepEqual(events, ["click:false", "right-click:true", "double-click:false"]);
});

test("D23: menuOnLeftClick and menuOnRightClick override the platform defaults; click(id) always opens the menu", async () => {
  const t = makeHost({ os: "windows" });
  const id = t.host.tray.create({ menu: [{ label: "A" }], menuOnLeftClick: true, menuOnRightClick: false });
  assert.deepEqual([t.host.tray.list()[0].menuOnLeftClick, t.host.tray.list()[0].menuOnRightClick], [true, false]);
  void t.host.tray.simulate(id, "click"); assert.ok(overlayMenu(t)); t.host.menu.closeAll();
  void t.host.tray.simulate(id, "right-click"); assert.equal(overlayMenu(t), null);
  t.host.tray.update(id, { menuOnLeftClick: false, menuOnRightClick: true });
  void t.host.tray.click(id); assert.ok(overlayMenu(t)); t.host.menu.closeAll();
  assert.equal(makeHost({ os: "mac" }).host.tray.create({ id: "m" }), "m");
});

test("D22: tray events carry the tray id, button, count, rect and bounds, and can be unsubscribed", async () => {
  const t = makeHost({ os: "windows" }); const got = [];
  const id = t.host.tray.create({ tooltip: "T" });
  const off = t.host.tray.on("double-click", (e) => got.push(e));
  await t.host.tray.simulate(id, "double-click");
  assert.equal(got[0].id, id); assert.equal(got[0].button, "left"); assert.equal(got[0].count, 2);
  assert.deepEqual(Object.keys(got[0].rect).sort(), ["height", "width", "x", "y"]); assert.deepEqual(got[0].bounds, got[0].rect);
  assert.equal(typeof got[0].x, "number"); assert.deepEqual(t.host.tray.rect(id), got[0].rect); assert.equal(t.host.tray.rect("nope"), null);
  off(); await t.host.tray.simulate(id, "double-click"); assert.equal(got.length, 1);
});

test("D23: windows shows no title text next to a tray icon", () => {
  for (const [os, shown] of [["windows", false], ["mac", true], ["linux", true]]) {
    const seen = [];
    const chrome = { windowHtml: () => "", menuBarHtml: () => "", taskbarItemHtml: () => "", trayItemHtml: (x) => { seen.push(x.title); return `<button data-part="tray-item"></button>`; } };
    const t = makeHost({ os, chrome }); t.host.tray.create({ title: "Hello" });
    assert.equal(seen.at(-1) === "Hello", shown, os);
  }
});

// ---- D43 / D44 / D46 / D47 menus and accelerators ----

test("D43: an app that sets no menu gets the default menu; null removes it", () => {
  const w = makeHost({ os: "windows" }); w.host.windows.create({ id: "main" });
  assert.deepEqual(w.parts("window-menu-item").map((b) => b.textContent), ["File", "Edit", "View", "Window"]);
  assert.equal(w.host.menu.getApplicationMenu().length, 4);
  assert.equal(w.host.menu.click(["File", "Quit"]), true); assert.deepEqual(ids(w), []);
  const m = makeHost({ os: "mac" }); assert.deepEqual(m.parts("menu-bar-item").map((b) => b.textContent), ["Notes", "File", "Edit", "View", "Window"]);
  w.host.windows.create({ id: "main" }); w.host.menu.setApplicationMenu(null);
  assert.equal(w.part("window-menu") === null, true);
  assert.deepEqual(defaultMenu("linux").map((i) => i.role), ["fileMenu", "editMenu", "viewMenu", "windowMenu"]);
  assert.equal(defaultMenu("mac")[0].role, "appMenu");
});

test("D44: the mac app menu is named after the app, with About, Hide and Quit and their shortcuts", async () => {
  const t = makeHost({ os: "mac", app: "Notes" });
  t.host.windows.create({ id: "main" }); t.host.windows.create({ id: "other" });
  t.click(t.parts("menu-bar-item")[0]);
  assert.deepEqual(items(t).map(label), ["About Notes", "Services", "Hide Notes", "Hide Others", "Show All", "Quit Notes"]);
  assert.equal(items(t).find((i) => label(i) === "Quit Notes").querySelector(".sd-menu-accel").textContent, "\u2318Q");
  assert.equal(items(t).find((i) => label(i) === "Hide Notes").querySelector(".sd-menu-accel").textContent, "\u2318H");
  assert.equal(items(t).find((i) => label(i) === "Services").getAttribute("aria-disabled"), "true");
  t.host.menu.closeAll();
  assert.equal(buildAppMenu("X")[0].label, "About X");
  t.host.menu.setApplicationMenu([{ role: "appMenu" }, { label: "File", submenu: [{ label: "Go" }] }]);
  assert.deepEqual(t.parts("menu-bar-item").map((b) => b.textContent), ["Notes", "File"]);
  assert.equal(t.host.menu.click(["Notes", "Hide Notes"]), true);
  assert.equal(t.host.windows.list().every((w) => w.minimized), true);
  t.host.menu.setApplicationMenu([{ label: "Notes", submenu: [{ label: "Mine", id: "mine" }] }, { label: "File" }]);
  assert.deepEqual(t.parts("menu-bar-item").map((b) => b.textContent), ["Notes", "File"]);
  t.click(t.parts("menu-bar-item")[0]); assert.deepEqual(items(t).map(label), ["Mine"]);
  t.host.menu.closeAll();
  t.host.menu.setApplicationMenu([{ label: "File" }]);
  t.host.windows.restore("main");
  t.key("q", { metaKey: true }); await flush(); assert.deepEqual(ids(t), []);
});

test("D46: Cmd and Option mean nothing on windows and linux; Super and Meta are the Windows key there and Cmd on mac", () => {
  for (const os of ["windows", "linux"]) {
    const a = parseAccelerator("Cmd+S", os); assert.equal(a.inert, true);
    assert.equal(matchesEvent(a, { key: "s", metaKey: true }), false); assert.equal(matchesEvent(a, { key: "s", ctrlKey: true }), false);
    assert.equal(formatAccelerator("Cmd+S", os), "Cmd+S");
    assert.equal(parseAccelerator("Option+X", os).inert, true); assert.equal(parseAccelerator("Command+X", os).inert, true);
    const sup = parseAccelerator("Super+E", os); assert.equal(matchesEvent(sup, { key: "e", metaKey: true }), true);
    assert.equal(parseAccelerator("Alt+X", os).inert, undefined);
    assert.notEqual(canonicalAccelerator(a), canonicalAccelerator(parseAccelerator("Ctrl+S", os)));
  }
  assert.equal(matchesEvent(parseAccelerator("Meta+E", "mac"), { key: "e", metaKey: true }), true);
  assert.equal(matchesEvent(parseAccelerator("Option+X", "mac"), { key: "x", altKey: true }), true);
  assert.equal(matchesEvent(parseAccelerator("Alt+X", "mac"), { key: "x", altKey: true }), true);
  const t = makeHost({ os: "windows" }); let n = 0;
  t.host.menu.setApplicationMenu([{ label: "M", submenu: [{ label: "S", accelerator: "Cmd+S", click: () => n++ }] }]);
  t.key("s", { metaKey: true }); t.key("s", { ctrlKey: true }); assert.equal(n, 0);
  assert.equal(t.host.shortcuts.register("Cmd+K", () => n++), true); assert.equal(t.host.shortcuts.press("Cmd+K"), false);
});

test("D46: numpad, media and other keys parse and match", () => {
  assert.equal(canonicalAccelerator(parseAccelerator("num0", "linux")), "Numpad0");
  assert.equal(canonicalAccelerator(parseAccelerator("Ctrl+numadd", "linux")), "Ctrl+NumpadAdd");
  assert.equal(matchesEvent(parseAccelerator("Ctrl+numadd", "linux"), { key: "+", code: "NumpadAdd", ctrlKey: true }), true);
  assert.equal(matchesEvent(parseAccelerator("MediaPlayPause", "linux"), { key: "MediaPlayPause" }), true);
  assert.equal(matchesEvent(parseAccelerator("VolumeUp", "linux"), { key: "AudioVolumeUp" }), true);
  assert.equal(matchesEvent(parseAccelerator("PrintScreen", "linux"), { key: "PrintScreen" }), true);
  assert.equal(matchesEvent(parseAccelerator("MediaNextTrack", "linux"), { key: "MediaTrackNext" }), true);
});

test("D47: role accelerators follow each platform", () => {
  assert.equal(roleAccelerator("redo", "windows"), "Ctrl+Y");
  assert.equal(roleAccelerator("redo", "linux"), "Shift+Ctrl+Z");
  assert.equal(roleAccelerator("redo", "mac"), "Shift+Cmd+Z");
  assert.equal(roleAccelerator("quit", "linux"), "Ctrl+Q");
  assert.equal(roleAccelerator("quit", "mac"), "Cmd+Q");
  assert.equal(roleAccelerator("quit", "windows"), undefined);
  assert.equal(roleAccelerator("hide", "mac"), "Cmd+H"); assert.equal(roleAccelerator("hide", "linux"), undefined);
  assert.equal(mnemonicOf({ label: "&File" }), "F"); assert.equal(mnemonicOf({ label: "Fi&&le" }), null); assert.equal(mnemonicOf({ label: "File" }), null);
});

// ---- D45 roles ----

function fakeField(value, start, end) {
  return {
    value, selectionStart: start, selectionEnd: end, events: [],
    setRangeText(text, s, e) { this.value = this.value.slice(0, s) + text + this.value.slice(e); this.selectionStart = this.selectionEnd = s + text.length; },
    select() { this.selectionStart = 0; this.selectionEnd = this.value.length; this.selected = true; },
    dispatchEvent(ev) { this.events.push(ev.type); return true; },
  };
}
const framed = (t, id = "main") => { const fr = t.host.windows.frameOf(id); fr.load(); return fr.contentWindow; };

test("D45: the menu's copy, cut, paste, delete and select all use the simulated clipboard and the focused window's field; the keyboard shortcuts stay the browser's", () => {
  const t = makeHost({ os: "linux" });
  t.host.windows.create({ id: "main" }); const cw = framed(t);
  const field = fakeField("hello world", 0, 5); cw.document.activeElement = field;
  t.host.menu.setApplicationMenu([{ label: "Edit", submenu: [{ role: "copy" }, { role: "cut" }, { role: "paste" }, { role: "delete" }, { role: "selectAll" }] }]);
  t.host.menu.click(["Edit", "Copy"]); assert.equal(t.host.clipboard.readText(), "hello");
  t.host.menu.click(["Edit", "Cut"]); assert.equal(field.value, " world"); assert.ok(field.events.includes("input"));
  field.selectionStart = field.selectionEnd = 0;
  t.host.control.setClipboard("big");
  t.host.menu.click(["Edit", "Paste"]); assert.equal(field.value, "big world");
  field.selectionStart = 0; field.selectionEnd = 4;
  t.host.menu.click(["Edit", "Delete"]); assert.equal(field.value, "world");
  t.host.menu.click(["Edit", "Select All"]); assert.equal(field.selected, true); assert.equal(field.selectionEnd, 5);
  field.selectionStart = field.selectionEnd = 0;
  // Ctrl+V is left to the browser (it reaches the real clipboard): not cancelled, not pasted by the host.
  const ev = t.key("v", { ctrlKey: true, preventDefault() { this.prevented = true; } }); assert.equal(ev.prevented, undefined); assert.equal(field.value, "world");
});

test("D45: undo and redo ask the document; contenteditable paste inserts text", () => {
  const t = makeHost({ os: "windows" }); t.host.windows.create({ id: "main" }); const cw = framed(t);
  const cmds = []; cw.document.execCommand = (...a) => { cmds.push(a); return true; };
  t.host.menu.setApplicationMenu([{ label: "E", submenu: [{ role: "undo" }, { role: "redo" }, { role: "paste" }] }]);
  t.host.menu.click(["E", "Undo"]); t.host.menu.click(["E", "Redo"]); assert.deepEqual(cmds.map((c) => c[0]), ["undo", "redo"]);
  cw.document.activeElement = { isContentEditable: true }; t.host.control.setClipboard("pasted");
  t.host.menu.click(["E", "Paste"]); assert.deepEqual(cmds.at(-1), ["insertText", false, "pasted"]);
});

test("D45: about shows a message box named after the app; zoom roles scale the frame by 10 percent", async () => {
  const t = makeHost({ os: "linux", app: "Notes" }); t.host.windows.create({ id: "main" });
  t.host.menu.setApplicationMenu([{ label: "H", submenu: [{ role: "about" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }] }]);
  t.host.menu.click(["H", "About"]);
  const d = t.part("dialog"); assert.equal(d.getAttribute("aria-label"), "About Notes"); assert.match(d.textContent, /simulator on Linux/);
  t.key("Escape");
  t.host.menu.click(["H", "Zoom In"]); assert.equal(t.host.windows.getZoom("main"), 1.1); assert.equal(t.host.windows.frameOf("main").style.zoom, "1.1");
  t.host.menu.click(["H", "Zoom Out"]); t.host.menu.click(["H", "Zoom Out"]); assert.equal(t.host.windows.getZoom("main"), 0.9);
  t.host.menu.click(["H", "Actual Size"]); assert.equal(t.host.windows.getZoom("main"), 1);
  t.host.windows.setZoom("main", 99); assert.equal(t.host.windows.getZoom("main"), 5);
});

test("D45: hide, show all and bring all to front", () => {
  const t = makeHost({ os: "mac" }); t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" }); t.host.windows.minimize("a");
  t.host.menu.click(["Notes", "Hide Notes"]); assert.equal(t.host.windows.get("b").minimized, true);
  t.host.menu.click(["Notes", "Show All"]); assert.equal(t.host.windows.get("b").minimized, false); assert.equal(t.host.windows.get("a").minimized, true);
  t.host.menu.click(["Window", "Bring All to Front"]); assert.equal(t.host.windows.get("b").focused, true);
});

// ---- D48 system shortcuts ----

test("D48: windows and linux: Alt+F4 closes, Alt+Tab switches, F10 and Alt+letter open menus", () => {
  for (const os of ["windows", "linux"]) {
    const t = makeHost({ os });
    t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
    t.host.menu.setApplicationMenu([{ label: "&File", submenu: [{ label: "One" }] }, { label: "&Edit", submenu: [{ label: "Two" }] }]);
    t.key("Tab", { altKey: true }); assert.equal(t.host.windows.get("a").focused, true, os);
    t.key("F10"); assert.equal(overlayMenu(t).getAttribute("aria-label"), "File"); t.host.menu.closeAll();
    t.key("e", { altKey: true }); assert.equal(overlayMenu(t).getAttribute("aria-label"), "Edit"); t.host.menu.closeAll();
    t.key("z", { altKey: true }); assert.equal(overlayMenu(t) === null, true);
    t.key("F4", { altKey: true }); assert.deepEqual(ids(t), ["b"], os);
    t.host.windows.onCloseRequested("b", () => false); t.key("F4", { altKey: true }); assert.deepEqual(ids(t), ["b"]);
    assert.ok(t.host.log().some((e) => e.kind === "shortcut.system" && e.detail.keys === "Alt+F4"));
  }
});

test("D48: Alt+F4 does not exist on mac; Cmd+W closes", () => {
  const t = makeHost({ os: "mac" }); t.host.windows.create({ id: "a" });
  t.key("F4", { altKey: true }); assert.deepEqual(ids(t), ["a"]);
  t.key("w", { metaKey: true }); assert.deepEqual(ids(t), []);
});

test("D48: mac: Cmd+M, Cmd+H, Cmd+backtick, Ctrl+Cmd+F and Cmd+Q", async () => {
  const t = makeHost({ os: "mac" });
  t.host.menu.setApplicationMenu([{ label: "Empty" }]);
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" }); t.host.windows.create({ id: "c" });
  t.key("`", { metaKey: true }); assert.equal(t.host.windows.get("b").focused, true);
  t.key("f", { ctrlKey: true, metaKey: true }); assert.equal(t.host.windows.get("b").fullscreen, true);
  t.key("m", { metaKey: true }); assert.equal(t.host.windows.get("b").minimized, true);
  t.key("h", { metaKey: true }); assert.ok(t.host.windows.list().every((w) => w.minimized));
  t.host.windows.restore("a"); t.key("q", { metaKey: true }); await flush(); assert.deepEqual(ids(t), []);
});

test("D61: Cmd+Period cancels a dialog on mac only", async () => {
  const t = makeHost({ os: "mac" }); const p = t.host.dialog.message({ message: "m", buttons: ["OK", "Cancel"] });
  t.key(".", { metaKey: true }); assert.equal((await p).response, 1);
  const w = makeHost({ os: "windows" }); const q = w.host.dialog.message({ message: "m" }); w.key(".", { metaKey: true });
  assert.ok(w.part("dialog")); w.key("Escape"); await q;
});

// ---- D60 ----

test("D60: right-clicking a title bar on windows shows the system menu", () => {
  const t = makeHost({ os: "windows" }); t.host.windows.create({ id: "a" });
  const bar = t.part("window-title-bar", winEl(t, "a"));
  const ev = { type: "contextmenu", clientX: 50, clientY: 20, bubbles: true }; bar.dispatchEvent(ev); assert.equal(ev.defaultPrevented, true);
  assert.deepEqual(items(t).map(label), ["Restore", "Move", "Size", "Minimize", "Maximize", "Close"]);
  assert.equal(items(t)[0].getAttribute("aria-disabled"), "true");
  t.click(items(t)[3]); assert.equal(t.host.windows.get("a").minimized, true);
  t.host.windows.restore("a"); bar.dispatchEvent({ type: "contextmenu", bubbles: true }); t.click(items(t)[5]); assert.deepEqual(ids(t), []);
  const m = makeHost({ os: "mac" }); m.host.windows.create({ id: "a" });
  m.part("window-title-bar").dispatchEvent({ type: "contextmenu", bubbles: true }); assert.equal(overlayMenu(m), null);
});

// ---- D05 / D06 browser-native UI in app frames ----

function nativeFrame(t, id = "main") {
  const cw = t.host.windows.frameOf(id).contentWindow;
  cw.File = class { constructor(parts, name) { this.parts = parts; this.name = name; } };
  cw.DataTransfer = class { constructor() { this.list = []; this.items = { add: (f) => this.list.push(f) }; } get files() { return this.list; } };
  cw.navigator.userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120";
  t.host.windows.frameOf(id).load();
  return cw;
}

test("D05: a web Notification becomes a simulated toast, and clicks and closes reach the page", async () => {
  const t = makeHost(); t.host.windows.create({ id: "main" }); const cw = nativeFrame(t);
  assert.equal(cw.Notification.permission, "granted"); assert.equal(await cw.Notification.requestPermission(), "granted");
  const n = new cw.Notification("Hi", { body: "there" }); const seen = [];
  n.onclick = () => seen.push("click"); n.addEventListener("close", () => seen.push("close"));
  assert.equal(t.part("toast").getAttribute("role"), "status"); assert.match(t.part("toast").textContent, /Hi/);
  t.host.notifications.click(t.host.notifications.list()[0].id);
  assert.deepEqual(seen, ["click", "close"]);
  new cw.Notification("Again").close(); assert.equal(t.parts("toast").length, 0);
  assert.ok(t.host.log().some((e) => e.kind === "window.native" && e.detail.api === "Notification"));
  assert.ok(t.host.log().every((e) => e.simulated === true));
});

test("D05: alert, confirm and prompt draw message boxes; a pre-answered dialog gives confirm and prompt their answer", async () => {
  const t = makeHost(); t.host.windows.create({ id: "main" }); const cw = nativeFrame(t);
  assert.equal(cw.alert("Saved!"), undefined);
  const d = t.part("dialog"); assert.equal(d.getAttribute("data-kind"), "message"); assert.match(d.textContent, /Saved!/); t.key("Escape"); await flush();
  assert.equal(cw.confirm("Sure?"), false); assert.equal(t.part("dialog").getAttribute("data-kind"), "message"); t.key("Escape"); await flush();
  t.host.control.answerDialog({ response: 0 }); assert.equal(cw.confirm("Sure?"), true);
  t.host.control.answerDialog({ response: 1 }); assert.equal(cw.confirm("Sure?"), false);
  assert.equal(cw.prompt("Name?", "dflt"), null); t.key("Escape"); await flush();
  t.host.control.answerDialog({ paths: ["Ann"] }); assert.equal(cw.prompt("Name?"), "Ann");
  t.host.control.answerDialog({}); assert.equal(cw.prompt("Name?", "dflt"), "dflt");
  t.host.control.answerDialog({ response: 1 }); assert.equal(cw.prompt("Name?"), null);
  const apis = t.host.log().filter((e) => e.kind === "window.native").map((e) => e.detail.api);
  assert.ok(["alert", "confirm", "prompt"].every((a) => apis.includes(a)));
  assert.equal(t.host.log().find((e) => e.detail.api === "confirm").detail.blocking, false);
});

test("D05: a click on a file input opens the simulated open dialog and fills the input", async () => {
  const t = makeHost({ os: "linux" }); t.host.windows.create({ id: "main" });
  t.host.control.seedFiles({ "/home/me/Downloads/pic.png": "PNG", "/home/me/Downloads/other.txt": "T" });
  const cw = nativeFrame(t); const input = cw.document.createElement("input");
  input.setAttribute("type", "file"); input.setAttribute("accept", ".png,image/*"); cw.document.body.appendChild(input);
  const fired = []; input.addEventListener("change", () => fired.push("change"));
  const ev = { type: "click", bubbles: true }; input.dispatchEvent(ev); assert.equal(ev.defaultPrevented, true);
  const dlg = t.part("dialog"); assert.equal(dlg.getAttribute("data-kind"), "open");
  assert.deepEqual(t.$$(".sd-file-row", dlg).map((r) => r.getAttribute("data-name")), ["pic.png"]);
  t.click(t.$(".sd-file-row", dlg)); t.click(t.$$("button", dlg).find((b) => b.textContent === "Open")); await flush();
  assert.equal(input.files.length, 1); assert.equal(input.files[0].name, "pic.png"); assert.deepEqual(fired, ["change"]);
  const other = cw.document.createElement("button"); other.dispatchEvent({ type: "click", bubbles: true }); assert.equal(t.part("dialog") === null, true);
  t.host.control.answerDialog({ paths: null }); input.dispatchEvent({ type: "click", bubbles: true }); await flush(); assert.equal(input.files.length, 1);
});

test("D05: navigator.clipboard is the simulated clipboard", async () => {
  const t = makeHost(); t.host.windows.create({ id: "main" }); const cw = nativeFrame(t);
  await cw.navigator.clipboard.writeText("from web"); assert.equal(t.host.clipboard.readText(), "from web");
  t.host.control.setClipboard("from host"); assert.equal(await cw.navigator.clipboard.readText(), "from host");
});

test("D06: the user agent and userAgentData follow the simulated OS", async () => {
  const t = makeHost({ os: "windows" }); t.host.windows.create({ id: "main" }); const cw = nativeFrame(t);
  assert.match(cw.navigator.userAgent, /\(Windows NT 10\.0; Win64; x64\) Chrome/); assert.equal(cw.navigator.userAgentData.platform, "Windows");
  t.host.set({ os: "mac" });
  assert.match(cw.navigator.userAgent, /\(Macintosh; Intel Mac OS X 10_15_7\) Chrome/); assert.equal(cw.navigator.userAgentData.platform, "macOS");
  assert.equal((await cw.navigator.userAgentData.getHighEntropyValues(["platform"])).platform, "macOS");
  t.host.set({ os: "linux" }); assert.match(cw.navigator.userAgent, /\(X11; Linux x86_64\)/); assert.equal(cw.navigator.userAgentData.platform, "Linux");
});

// ---- D49 / D61 dialogs ----

test("D49: on windows and linux a dialog cannot pick files and folders together; mac can", async () => {
  for (const [os, folderOnly] of [["windows", true], ["linux", true], ["mac", false]]) {
    const t = makeHost({ os }); t.host.control.seedFiles({ [t.host.paths.join(t.host.paths.get("downloads"), "f.txt")]: "x" });
    const p = t.host.dialog.open({ properties: ["openFile", "openDirectory"] });
    const row = t.$$(".sd-file-row", t.part("dialog")).find((r) => r.getAttribute("data-name") === "f.txt");
    assert.equal(row.getAttribute("aria-disabled") === "true", folderOnly, os);
    t.key("Escape"); await p;
  }
});

test("D49: the dialog starts in Downloads, honours buttonLabel, and hides dotfiles unless asked", async () => {
  const t = makeHost({ os: "linux" }); const dl = t.host.paths.get("downloads");
  t.host.control.seedFiles({ [dl + "/a.txt"]: "", [dl + "/.secret"]: "" });
  const p = t.host.dialog.open({ buttonLabel: "Attach" });
  const dlg = t.part("dialog"); assert.equal(t.$(".sd-dialog-path input", dlg).value, dl);
  assert.deepEqual(t.$$(".sd-file-row", dlg).map((r) => r.getAttribute("data-name")), ["a.txt"]);
  assert.ok(t.$$("button", dlg).some((b) => b.textContent === "Attach")); t.key("Escape"); await p;
  const q = t.host.dialog.save({ showHiddenFiles: true, buttonLabel: "Export" });
  assert.deepEqual(t.$$(".sd-file-row", t.part("dialog")).map((r) => r.getAttribute("data-name")), [".secret", "a.txt"]);
  assert.ok(t.$$("button", t.part("dialog")).some((b) => b.textContent === "Export")); t.key("Escape"); await q;
});

test("D61: message box buttons are ordered per platform; the cancel guess is only cancel or no", async () => {
  const order = async (os, opts) => {
    const t = makeHost({ os }); const p = t.host.dialog.message({ message: "m", ...opts });
    const names = t.$$(".sd-dialog-buttons button", t.part("dialog")).map((b) => b.textContent); t.key("Escape"); const r = await p; return { names, r };
  };
  const b = { buttons: ["Cancel", "Save", "Discard"], defaultId: 1 };
  assert.deepEqual((await order("windows", b)).names, ["Save", "Discard", "Cancel"]);
  assert.deepEqual((await order("mac", b)).names, ["Cancel", "Discard", "Save"]);
  assert.deepEqual((await order("linux", b)).names, ["Cancel", "Discard", "Save"]);
  assert.equal((await order("mac", b)).r.response, 0);
  const close = await order("windows", { buttons: ["Open", "Close"] }); assert.equal(close.r.response, 0);
  const no = await order("windows", { buttons: ["Yes", "No"] }); assert.equal(no.r.response, 1);
  const data = makeHost({ os: "windows" }); void data.host.dialog.message({ message: "x", buttons: ["Cancel", "Save"], defaultId: 1 });
  assert.deepEqual(data.$$(".sd-dialog-buttons button", data.part("dialog")).map((x) => x.getAttribute("data-index")), ["1", "0"]);
  assert.equal(data.doc.activeElement.textContent, "Save");
});

// ---- D63 Windows file names ----

test("D63: windows refuses reserved names and characters; mac and linux accept them", () => {
  for (const bad of ["a:b.txt", "CON.txt", "nul", "com1", "LPT9.log", "x?.txt", 'q"x', "a|b", "a<b", "name ", "name.", "a*b", "a\u0001b"]) assert.equal(isValidWindowsName(bad), false, bad);
  for (const good of ["ok.txt", "console.txt", "com10", ".gitignore", "a b.txt", "x.CON"]) assert.equal(isValidWindowsName(good), true, good);
  const w = createFs({ getOs: () => "windows", app: "A" }).fs; const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
  const d = "C:\\Users\\me\\Documents\\";
  assert.equal(code(() => w.writeFile(d + "a:b.txt", "x")), "EINVAL"); assert.equal(code(() => w.writeFile(d + "CON.txt", "x")), "EINVAL");
  assert.equal(code(() => w.mkdir(d + "bad?")), "EINVAL"); assert.equal(code(() => w.mkdir(d + "ok\\aux\\x", { recursive: true })), "EINVAL");
  w.writeFile(d + "fine.txt", "x"); assert.equal(code(() => w.rename(d + "fine.txt", d + "NUL")), "EINVAL"); assert.equal(w.exists(d + "fine.txt"), true);
  assert.equal(w.exists(d + "CON.txt"), false);
  for (const os of ["linux", "mac"]) { const f = createFs({ getOs: () => os, app: "A" }).fs; f.writeFile(os === "mac" ? "/tmp/a:b?.txt" : "/tmp/CON:x", "ok"); }
});

// ---- D51 notifications ----

test("D51: notifications can time out and are kept in a history", async () => {
  const t = makeHost(); const closed = [];
  t.host.notifications.on("close", (n) => closed.push(n.closed));
  t.host.notifications.show({ id: "a", title: "A", timeoutMs: 15 }); t.host.notifications.show({ id: "b", title: "B" });
  assert.equal(t.host.notifications.list().length, 2);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(t.host.notifications.list().map((n) => n.id), ["b"]); assert.equal(t.parts("toast").length, 1); assert.deepEqual(closed, ["timeout"]);
  t.host.notifications.click("b");
  assert.deepEqual(t.host.notifications.history().map((n) => [n.id, n.closed]), [["a", "timeout"], ["b", "click"]]);
  t.host.notifications.show({ id: "b", title: "B2" }); t.host.notifications.show({ id: "b", title: "B3" });
  assert.equal(t.host.notifications.history().filter((n) => n.closed === "replaced").length, 1);
  t.host.control.reset(); assert.deepEqual(t.host.notifications.history(), []);
});

// ---- extras ----

test("workArea reports the area windows can use", () => {
  const t = makeHost(); assert.deepEqual(t.host.windows.workArea(), { x: 0, y: 0, width: 1280, height: 800 });
});
