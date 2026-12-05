import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalAccelerator, formatAccelerator, matchesEvent, parseAccelerator } from "../src/host/accel.ts";
import { applyCheck, findByAccelerator, findByPath, labelOf, submenuOf } from "../src/host/menu-model.ts";
import { makeHost, flush } from "./core-helpers/make-host.mjs";

const fileMenu = (log = []) => [
  { label: "&File", submenu: [
    { label: "New", accelerator: "CmdOrCtrl+N", click: () => log.push("new") },
    { type: "separator" },
    { label: "Save", accelerator: "CmdOrCtrl+S", click: () => log.push("save") },
    { label: "Save As", accelerator: "CmdOrCtrl+Shift+S", click: () => log.push("saveas") },
    { label: "Locked", enabled: false, click: () => log.push("locked") },
    { label: "Recent", submenu: [{ label: "one.txt", click: () => log.push("one") }] },
  ] },
  { label: "View", submenu: [
    { label: "Word wrap", type: "checkbox", checked: false, click: () => log.push("wrap") },
    { label: "Small", type: "radio", checked: true }, { label: "Large", type: "radio" },
  ] },
];
const menuEl = (t) => t.part("menu", t.part("overlay"));
const rows = (t) => t.$$(".sd-menu-item", menuEl(t));
const row = (t, label) => rows(t).find((r) => r.querySelector(".sd-menu-label")?.textContent === label);

test("accelerators parse per OS: CmdOrCtrl is Cmd on mac and Ctrl elsewhere", () => {
  assert.equal(canonicalAccelerator(parseAccelerator("CmdOrCtrl+S", "mac")), "Meta+S");
  assert.equal(canonicalAccelerator(parseAccelerator("CmdOrCtrl+S", "windows")), "Ctrl+S");
  assert.equal(canonicalAccelerator(parseAccelerator("CommandOrControl+Shift+s", "linux")), "Ctrl+Shift+S");
  assert.equal(canonicalAccelerator(parseAccelerator("Alt+F4", "windows")), "Alt+F4");
  assert.equal(canonicalAccelerator(parseAccelerator("Ctrl++", "linux")), "Ctrl++");
  assert.equal(canonicalAccelerator(parseAccelerator("CmdOrCtrl+Plus", "linux")), "Ctrl++");
  assert.equal(canonicalAccelerator(parseAccelerator("Esc", "linux")), "Escape");
  assert.equal(canonicalAccelerator(parseAccelerator("Up", "linux")), "ArrowUp");
  assert.equal(parseAccelerator("", "linux"), null);
  assert.equal(parseAccelerator("Ctrl+Bogus", "linux"), null);
  assert.equal(parseAccelerator("Ctrl+A+B", "linux"), null);
  assert.equal(parseAccelerator("Ctrl", "linux"), null);
});

test("accelerators are shown the way each OS shows them", () => {
  assert.equal(formatAccelerator("CmdOrCtrl+S", "mac"), "⌘S");
  assert.equal(formatAccelerator("CmdOrCtrl+Shift+S", "mac"), "⇧⌘S");
  assert.equal(formatAccelerator("CmdOrCtrl+S", "windows"), "Ctrl+S");
  assert.equal(formatAccelerator("CmdOrCtrl+Shift+S", "linux"), "Ctrl+Shift+S");
  assert.equal(formatAccelerator("Alt+Left", "windows"), "Alt+Left");
});

test("key events match accelerators exactly, by OS", () => {
  const ctrlS = { key: "s", ctrlKey: true }; const cmdS = { key: "s", metaKey: true };
  assert.equal(matchesEvent(parseAccelerator("CmdOrCtrl+S", "windows"), ctrlS), true);
  assert.equal(matchesEvent(parseAccelerator("CmdOrCtrl+S", "windows"), cmdS), false);
  assert.equal(matchesEvent(parseAccelerator("CmdOrCtrl+S", "mac"), cmdS), true);
  assert.equal(matchesEvent(parseAccelerator("CmdOrCtrl+S", "mac"), ctrlS), false);
  assert.equal(matchesEvent(parseAccelerator("CmdOrCtrl+S", "linux"), { key: "s", ctrlKey: true, shiftKey: true }), false);
  assert.equal(matchesEvent(parseAccelerator("CmdOrCtrl+Shift+S", "linux"), { key: "S", ctrlKey: true, shiftKey: true }), true);
  assert.equal(matchesEvent(parseAccelerator("Ctrl+1", "linux"), { key: "!", code: "Digit1", ctrlKey: true }), true);
  assert.equal(matchesEvent(parseAccelerator("F11", "linux"), { key: "F11" }), true);
  assert.equal(matchesEvent(parseAccelerator("Escape", "linux"), { key: "Escape" }), true);
});

test("menu model: find by label path ignoring mnemonics, by accelerator, and radio and checkbox state", () => {
  const m = fileMenu();
  assert.equal(findByPath(m, ["File", "Save"]).label, "Save");
  assert.equal(findByPath(m, ["file", "SAVE AS"]).label, "Save As");
  assert.equal(findByPath(m, ["File", "Recent", "one.txt"]).label, "one.txt");
  assert.equal(findByPath(m, ["File", "Nope"]), null);
  assert.equal(findByPath(m, []), null);
  assert.equal(labelOf(m[0]), "File");
  assert.equal(findByAccelerator(m, "Ctrl+Shift+S", "windows").path.join(">"), "File>Save As");
  assert.equal(findByAccelerator(m, "Meta+S", "windows"), null);
  const radios = m[1].submenu;
  applyCheck(radios[2], radios);
  assert.deepEqual(radios.map((r) => !!r.checked), [false, false, true]);
  applyCheck(radios[1], radios); assert.deepEqual(radios.map((r) => !!r.checked), [false, true, false]);
  applyCheck(radios[0], radios); assert.equal(radios[0].checked, true);
  assert.equal(radios[1].checked, true);
  assert.equal(labelOf({ role: "selectAll" }), "Select All");
  assert.ok(submenuOf({ role: "editMenu" }).length > 3);
});

test("the in-window menu appears on windows and linux, from the application menu or the window's own", () => {
  const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  const winMenu = (id) => t.part("window-menu", t.parts("window").find((w) => w.getAttribute("data-window-id") === id));
  // An app that never sets a menu gets the default one.
  assert.deepEqual(t.parts("window-menu-item", winMenu("a")).map((b) => b.textContent), ["File", "Edit", "View", "Window"]);
  t.host.menu.setApplicationMenu(fileMenu());
  assert.deepEqual(t.parts("window-menu-item", winMenu("a")).map((b) => b.textContent), ["File", "View"]);
  assert.deepEqual(t.parts("window-menu-item", winMenu("b")).map((b) => b.textContent), ["File", "View"]);
  t.host.windows.setMenu("b", [{ label: "Only B", submenu: [{ label: "x" }] }]);
  assert.deepEqual(t.parts("window-menu-item", winMenu("b")).map((b) => b.textContent), ["Only B"]);
  assert.deepEqual(t.parts("window-menu-item", winMenu("a")).map((b) => b.textContent), ["File", "View"]);
  t.host.windows.setMenu("b", null);
  assert.equal(winMenu("b"), null);
  assert.equal(t.host.windows.getMenu("b"), null);
  t.host.menu.setApplicationMenu(null);
  assert.equal(t.host.menu.getApplicationMenu(), null);
  assert.equal(winMenu("a") === null, true);
});

test("mac draws the application menu in the global menu bar, not in the window", () => {
  const t = makeHost({ os: "mac", app: "Notes" });
  t.host.windows.create({ id: "main" });
  t.host.menu.setApplicationMenu(fileMenu());
  assert.equal(t.part("window-menu"), null);
  const items = t.parts("menu-bar-item", t.part("menu-bar"));
  assert.deepEqual(items.map((b) => b.textContent), ["Notes", "File", "View"]);
  assert.equal(items[0].getAttribute("data-item-id"), "app");
  t.host.set({ os: "windows" });
  assert.equal(t.parts("menu-bar-item").length, 0);
  assert.equal(t.parts("window-menu-item").length, 2);
  t.host.set({ os: "mac" });
  assert.equal(t.parts("menu-bar-item").length, 3); assert.equal(t.part("window-menu"), null);
});

test("clicking a menu bar button opens a role=menu in the overlay with accessible items", async () => {
  const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "main" }); t.host.menu.setApplicationMenu(fileMenu());
  const file = t.parts("window-menu-item")[0];
  t.click(file);
  assert.equal(file.getAttribute("aria-expanded"), "true");
  const m = menuEl(t);
  assert.equal(m.getAttribute("role"), "menu"); assert.ok((m.getAttribute("class") ?? "").includes("sd-menu"));
  assert.equal(m.getAttribute("aria-label"), "File");
  assert.ok(rows(t).every((r) => r.localName === "button" && r.getAttribute("role") === "menuitem" && r.getAttribute("data-item-id")));
  assert.equal(row(t, "Save").getAttribute("data-item-id"), "Save");
  assert.equal(row(t, "Save").querySelector(".sd-menu-accel").textContent, "Ctrl+S");
  assert.equal(row(t, "Save").getAttribute("aria-keyshortcuts"), "Control+S");
  assert.equal(row(t, "Locked").getAttribute("aria-disabled"), "true");
  assert.equal(row(t, "Recent").getAttribute("aria-haspopup"), "menu");
  assert.equal(t.$$("hr", m).length, 1);
  t.host.menu.closeAll(); await flush();
  assert.equal(menuEl(t), null); assert.equal(file.getAttribute("aria-expanded"), "false");
});

test("on mac the menu shows the Cmd symbol and the item runs its click", () => {
  const log = []; const t = makeHost({ os: "mac" });
  t.host.menu.setApplicationMenu(fileMenu(log));
  t.click(t.parts("menu-bar-item")[1]);
  assert.equal(row(t, "Save").querySelector(".sd-menu-accel").textContent, "⌘S");
  t.click(row(t, "Save"));
  assert.deepEqual(log, ["save"]); assert.equal(menuEl(t), null);
});

test("disabled items do nothing and keep the menu open; checkbox and radio items keep state", () => {
  const log = []; const t = makeHost({ os: "linux" });
  t.host.windows.create({ id: "main" }); t.host.menu.setApplicationMenu(fileMenu(log));
  t.click(t.parts("window-menu-item")[0]); t.click(row(t, "Locked"));
  assert.deepEqual(log, []); assert.ok(menuEl(t));
  t.host.menu.closeAll();
  t.click(t.parts("window-menu-item")[1]);
  assert.equal(row(t, "Word wrap").getAttribute("role"), "menuitemcheckbox"); assert.equal(row(t, "Word wrap").getAttribute("aria-checked"), "false");
  t.click(row(t, "Word wrap"));
  assert.deepEqual(log, ["wrap"]);
  t.click(t.parts("window-menu-item")[1]);
  assert.equal(row(t, "Word wrap").getAttribute("aria-checked"), "true");
  assert.equal(row(t, "Large").getAttribute("role"), "menuitemradio");
  t.click(row(t, "Large"));
  t.click(t.parts("window-menu-item")[1]);
  assert.equal(row(t, "Large").getAttribute("aria-checked"), "true"); assert.equal(row(t, "Small").getAttribute("aria-checked"), "false");
});

test("a submenu is an sd-menu nested inside its item and opens on click", () => {
  const log = []; const t = makeHost({ os: "windows" });
  t.host.menu.setApplicationMenu(fileMenu(log));
  t.host.windows.create({ id: "main" });
  t.click(t.parts("window-menu-item")[0]);
  const recent = row(t, "Recent");
  t.click(recent);
  assert.equal(recent.getAttribute("aria-expanded"), "true");
  const sub = recent.querySelector(".sd-menu");
  assert.ok(sub); assert.equal(sub.getAttribute("role"), "menu");
  t.click(sub.querySelector(".sd-menu-item"));
  assert.deepEqual(log, ["one"]); assert.equal(menuEl(t), null);
});

test("menu.click activates an item by label path, with the log and return value", () => {
  const log = []; const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "main" }); t.host.menu.setApplicationMenu(fileMenu(log));
  assert.equal(t.host.menu.click(["File", "Save"]), true);
  assert.equal(t.host.menu.click(["File", "Recent", "one.txt"]), true);
  assert.equal(t.host.menu.click(["File", "Locked"]), false);
  assert.equal(t.host.menu.click(["File", "Missing"]), false);
  assert.equal(t.host.menu.click(["File", "Recent"]), false);
  assert.equal(t.host.menu.click(["View", "Word wrap"]), true);
  assert.deepEqual(log, ["save", "one", "wrap"]);
  const e = t.host.log().filter((x) => x.kind === "menu.click");
  assert.deepEqual(e[0].detail.path, ["File", "Save"]);
  assert.equal(e[2].detail.checked, true);
  assert.ok(e.every((x) => x.simulated === true));
});

test("menu.click uses the focused window's own menu first", () => {
  const log = []; const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  t.host.menu.setApplicationMenu([{ label: "App", submenu: [{ label: "Go", click: () => log.push("app") }] }]);
  t.host.windows.setMenu("b", [{ label: "App", submenu: [{ label: "Go", click: () => log.push("b") }] }]);
  t.host.menu.click(["App", "Go"]);
  t.host.windows.focus("a"); t.host.menu.click(["App", "Go"]);
  assert.deepEqual(log, ["b", "app"]);
});

test("menu.popup resolves with the chosen item's id; dismissing resolves null", async () => {
  const t = makeHost();
  const p1 = t.host.menu.popup([{ id: "copy", label: "Copy" }, { label: "Paste" }], { x: 30, y: 40 });
  assert.equal(menuEl(t).style.left, "30px"); assert.equal(menuEl(t).style.top, "40px");
  t.click(row(t, "Copy"));
  assert.equal(await p1, "copy");
  const p2 = t.host.menu.popup([{ id: "copy", label: "Copy" }, { label: "Paste" }]);
  t.click(row(t, "Paste")); assert.equal(await p2, "Paste");
  const p3 = t.host.menu.popup([{ label: "x" }]);
  t.pointer(t.part("menu-backdrop"), "pointerdown");
  assert.equal(await p3, null); assert.equal(menuEl(t), null);
  const p4 = t.host.menu.popup([{ label: "x" }]);
  t.key("Escape");
  assert.equal(await p4, null);
});

test("menu.click reaches into an open popup and resolves it", async () => {
  const log = []; const t = makeHost();
  const p = t.host.menu.popup([{ id: "x", label: "Do it", click: () => log.push("did") }]);
  assert.equal(t.host.menu.click(["Do it"]), true);
  assert.equal(await p, "x"); assert.deepEqual(log, ["did"]);
});

test("arrow keys move through an open menu and ArrowRight opens a submenu", () => {
  const t = makeHost({ os: "linux" });
  t.host.menu.setApplicationMenu(fileMenu()); t.host.windows.create({ id: "main" });
  t.click(t.parts("window-menu-item")[0]);
  assert.equal(t.doc.activeElement, row(t, "New"));
  t.key("ArrowDown"); assert.equal(t.doc.activeElement, row(t, "Save"));
  t.key("ArrowUp"); assert.equal(t.doc.activeElement, row(t, "New"));
  t.key("ArrowUp"); assert.equal(t.doc.activeElement, row(t, "Recent"));
  t.key("ArrowRight"); assert.ok(row(t, "Recent").querySelector(".sd-menu"));
  t.key("ArrowLeft"); assert.equal(row(t, "Recent").querySelector(".sd-menu"), null);
  t.key("Escape"); assert.equal(menuEl(t), null);
});

test("roles give labels, default accelerators and actions", () => {
  const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  t.host.menu.setApplicationMenu([{ label: "Edit", submenu: [{ role: "copy" }, { role: "selectAll" }] }, { role: "windowMenu" }]);
  t.click(t.parts("window-menu-item")[0]);
  assert.equal(row(t, "Copy").querySelector(".sd-menu-accel").textContent, "Ctrl+C");
  assert.equal(row(t, "Select All").getAttribute("data-item-id"), "Select All");
  t.host.menu.closeAll();
  assert.equal(t.host.menu.click(["Window", "Minimize"]), true);
  assert.equal(t.host.windows.get("b").minimized, true);
  assert.equal(t.host.menu.click(["Window", "Close"]), true);
  assert.deepEqual(t.host.windows.list().map((w) => w.id), ["b"]);
  t.host.menu.setApplicationMenu([{ label: "F", submenu: [{ role: "quit" }] }]);
  t.host.menu.click(["F", "Quit"]);
  assert.deepEqual(t.host.windows.list(), []);
});

test("shortcuts: register, duplicate, press, unregister, unregisterAll", () => {
  const t = makeHost({ os: "linux" }); let n = 0;
  assert.equal(t.host.shortcuts.register("CmdOrCtrl+Shift+K", () => n++), true);
  assert.equal(t.host.shortcuts.register("Ctrl+Shift+K", () => n++), false);
  assert.equal(t.host.shortcuts.register("not a key", () => {}), false);
  assert.equal(t.host.shortcuts.isRegistered("Ctrl+Shift+K"), true);
  assert.equal(t.host.shortcuts.press("Ctrl+Shift+K"), true); assert.equal(n, 1);
  assert.equal(t.host.shortcuts.press("Ctrl+Alt+Z"), false);
  t.host.shortcuts.unregister("Ctrl+Shift+K");
  assert.equal(t.host.shortcuts.press("Ctrl+Shift+K"), false);
  t.host.shortcuts.register("F5", () => n++); t.host.shortcuts.register("F6", () => n++);
  t.host.shortcuts.unregisterAll();
  assert.equal(t.host.shortcuts.isRegistered("F5"), false);
  assert.ok(t.host.log().some((e) => e.kind === "shortcut.press" && e.simulated));
});

test("press falls back to an application menu item with that accelerator", () => {
  const log = []; const t = makeHost({ os: "mac" });
  t.host.menu.setApplicationMenu(fileMenu(log));
  assert.equal(t.host.shortcuts.press("Cmd+S"), true);
  assert.equal(t.host.shortcuts.press("CmdOrCtrl+Shift+S"), true);
  assert.equal(t.host.shortcuts.press("CmdOrCtrl+Alt+Z"), false);
  assert.deepEqual(log, ["save", "saveas"]);
});

test("real key events run shortcuts and menu accelerators; CmdOrCtrl follows the OS", () => {
  for (const [os, mods] of [["windows", { ctrlKey: true }], ["linux", { ctrlKey: true }], ["mac", { metaKey: true }]]) {
    const log = []; const t = makeHost({ os });
    t.host.menu.setApplicationMenu(fileMenu(log));
    t.host.shortcuts.register("CmdOrCtrl+J", () => log.push("j"));
    const wrong = os === "mac" ? { ctrlKey: true } : { metaKey: true };
    t.key("s", wrong); assert.deepEqual(log, [], os);
    const ev = t.key("s", mods); assert.equal(ev.defaultPrevented, true);
    t.key("S", { ...mods, shiftKey: true }); t.key("j", mods);
    assert.deepEqual(log, ["save", "saveas", "j"], os);
    t.key("s");
    assert.equal(log.length, 3);
  }
});

test("a disabled item's accelerator does nothing, and a key press is ignored while a dialog is open", async () => {
  const log = []; const t = makeHost({ os: "linux" });
  t.host.menu.setApplicationMenu([{ label: "M", submenu: [{ label: "Off", accelerator: "Ctrl+O", enabled: false, click: () => log.push("off") }, { label: "On", accelerator: "Ctrl+P", click: () => log.push("on") }] }]);
  t.key("o", { ctrlKey: true }); assert.deepEqual(log, []);
  const p = t.host.dialog.message({ message: "hi" });
  t.key("p", { ctrlKey: true }); assert.deepEqual(log, []);
  t.key("Escape"); await p;
  t.key("p", { ctrlKey: true }); assert.deepEqual(log, ["on"]);
});

test("a click handler that throws is logged, not thrown", () => {
  const t = makeHost();
  t.host.menu.setApplicationMenu([{ label: "M", submenu: [{ label: "Boom", click: () => { throw new Error("bad"); } }] }]);
  assert.equal(t.host.menu.click(["M", "Boom"]), true);
  assert.equal(t.host.log().find((e) => e.kind === "menu.error").detail.message, "bad");
});
