import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHost, flush } from "./core-helpers/make-host.mjs";

const ids = (t) => t.host.windows.list().map((w) => w.id);
const winEl = (t, id) => t.parts("window").find((w) => w.getAttribute("data-window-id") === id);
const z = (t, id) => Number(winEl(t, id).style.zIndex);

test("the first window is main; later ones get their own ids; a duplicate id throws", () => {
  const t = makeHost();
  const a = t.host.windows.create({ title: "Notes" });
  const b = t.host.windows.create({});
  const c = t.host.windows.create({ id: "prefs", title: "Preferences" });
  assert.equal(a.id, "main"); assert.notEqual(b.id, "main"); assert.equal(c.id, "prefs");
  assert.equal(a.title, "Notes"); assert.equal(b.title, "Notes");
  assert.throws(() => t.host.windows.create({ id: "prefs" }), /already exists/);
  assert.equal(ids(t).length, 3);
});

test("a window is drawn with the contract's parts and holds the app in an iframe", () => {
  const t = makeHost();
  t.host.windows.create({ title: "Notes" });
  const el = winEl(t, "main");
  assert.equal(el.getAttribute("data-focused"), "true");
  assert.equal(el.getAttribute("data-maximized"), "false");
  assert.equal(el.getAttribute("data-minimized"), "false");
  assert.ok(t.part("window-title-bar", el)); assert.equal(t.part("window-title", el).textContent, "Notes");
  const frame = t.part("window-content", el).children[0];
  assert.equal(frame.localName, "iframe"); assert.equal(frame.getAttribute("src"), "/app/");
  assert.equal(t.host.windows.frameOf("main"), frame);
  assert.equal(t.host.windows.frameOf("nope"), null);
  const buttons = t.parts("window-button", el);
  assert.deepEqual(buttons.map((b) => b.getAttribute("data-action")).sort(), ["close", "maximize", "minimize"]);
  assert.ok(buttons.every((b) => b.localName === "button" && b.getAttribute("aria-label")));
  assert.equal(t.part("taskbar").children[0].getAttribute("data-window-id"), "main");
});

test("the window layer is created when the frame did not provide it, and a given url is used", () => {
  const t = makeHost({ appUrl: "/x/" });
  t.host.windows.create({ url: "/other.html" });
  t.host.windows.create({ id: "b" });
  assert.equal(t.host.windows.get("main").url, "/other.html");
  assert.equal(t.host.windows.frameOf("b").getAttribute("src"), "/x/");
  assert.ok(t.part("windows")); assert.ok(t.part("overlay"));
});

test("windows stack by focus order and closing the top one focuses the next", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" }); t.host.windows.create({ id: "c" });
  assert.ok(z(t, "c") > z(t, "b") && z(t, "b") > z(t, "a"));
  assert.equal(t.host.windows.list().find((w) => w.focused).id, "c");
  t.host.windows.focus("a");
  assert.ok(z(t, "a") > z(t, "c"));
  assert.equal(winEl(t, "a").getAttribute("data-focused"), "true");
  assert.equal(winEl(t, "c").getAttribute("data-focused"), "false");
  t.host.windows.close("a");
  assert.equal(t.host.windows.list().find((w) => w.focused).id, "c");
  t.host.windows.close("c");
  assert.equal(t.host.windows.list().find((w) => w.focused).id, "b");
  t.host.windows.close("b");
  assert.deepEqual(ids(t), []);
  assert.equal(t.parts("window").length, 0);
  assert.equal(t.part("taskbar").children.length, 0);
});

test("clicking a window focuses it", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  t.pointer(winEl(t, "a"), "pointerdown");
  assert.equal(t.host.windows.get("a").focused, true);
  assert.equal(t.host.windows.get("b").focused, false);
});

test("minimize, maximize and restore change state, attributes and focus", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", x: 10, y: 20, width: 400, height: 300 }); t.host.windows.create({ id: "b" });
  t.host.windows.minimize("b");
  assert.equal(t.host.windows.get("b").minimized, true);
  assert.equal(winEl(t, "b").getAttribute("data-minimized"), "true");
  assert.equal(winEl(t, "b").style.display, "none");
  assert.equal(t.host.windows.get("a").focused, true);
  assert.equal(t.part("taskbar").children.find((i) => i.getAttribute("data-window-id") === "b").getAttribute("data-minimized"), "true");
  t.host.windows.restore("b");
  assert.equal(t.host.windows.get("b").minimized, false);
  assert.equal(t.host.windows.get("b").focused, true);
  t.host.windows.maximize("a");
  assert.equal(t.host.windows.get("a").maximized, true);
  assert.equal(winEl(t, "a").getAttribute("data-maximized"), "true");
  t.host.windows.restore("a");
  const a = t.host.windows.get("a");
  assert.deepEqual([a.maximized, a.x, a.y, a.width, a.height], [false, 10, 20, 400, 300]);
  t.host.windows.minimize("a"); t.host.windows.focus("a");
  assert.equal(t.host.windows.get("a").minimized, false);
});

test("the three window buttons are real buttons that work", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  const btn = (id, action) => t.parts("window-button", winEl(t, id)).find((b) => b.getAttribute("data-action") === action);
  t.click(btn("b", "minimize")); assert.equal(t.host.windows.get("b").minimized, true);
  t.click(btn("a", "maximize")); assert.equal(t.host.windows.get("a").maximized, true);
  assert.equal(btn("a", "maximize").getAttribute("aria-label"), "Restore window");
  t.click(btn("a", "maximize")); assert.equal(t.host.windows.get("a").maximized, false);
  t.click(btn("a", "close")); assert.deepEqual(ids(t), ["b"]);
});

test("a window that is not resizable has a disabled maximize button", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", resizable: false });
  const max = t.parts("window-button", winEl(t, "a")).find((b) => b.getAttribute("data-action") === "maximize");
  assert.equal(max.hasAttribute("disabled"), true);
  t.click(max); assert.equal(t.host.windows.get("a").maximized, false);
});

test("taskbar items focus, restore and minimize", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b" });
  const item = (id) => t.part("taskbar").children.find((i) => i.getAttribute("data-window-id") === id);
  t.click(item("a")); assert.equal(t.host.windows.get("a").focused, true);
  t.click(item("a")); assert.equal(t.host.windows.get("a").minimized, true);
  t.click(item("a")); assert.equal(t.host.windows.get("a").minimized, false);
  assert.equal(t.host.windows.get("a").focused, true);
});

test("setBounds, setTitle and the min size are applied to the window and the taskbar", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", minWidth: 300, minHeight: 200 });
  t.host.windows.setBounds("a", { x: 5, y: 6, width: 100, height: 100 });
  const a = t.host.windows.get("a");
  assert.deepEqual([a.x, a.y, a.width, a.height], [5, 6, 300, 200]);
  assert.equal(winEl(t, "a").style.left, "5px"); assert.equal(winEl(t, "a").style.width, "300px");
  t.host.windows.setTitle("a", "Renamed");
  assert.equal(t.host.windows.get("a").title, "Renamed");
  assert.equal(t.part("window-title", winEl(t, "a")).textContent, "Renamed");
  assert.equal(t.part("taskbar").children[0].getAttribute("aria-label"), "Renamed");
  assert.throws(() => t.host.windows.setBounds("zz", { x: 1 }), /No window/);
});

test("the window event reports each action with the window's info", () => {
  const t = makeHost(); const seen = [];
  const off = t.host.on("window", (e) => seen.push(e.action + ":" + e.id));
  t.host.windows.create({ id: "a" }); t.host.windows.setBounds("a", { x: 50 }); t.host.windows.setBounds("a", { width: 500 });
  t.host.windows.setTitle("a", "T"); t.host.windows.minimize("a"); t.host.windows.restore("a"); t.host.windows.maximize("a"); t.host.windows.close("a");
  off();
  t.host.windows.create({ id: "z" });
  assert.deepEqual(seen, ["create:a", "focus:a", "move:a", "resize:a", "title:a", "minimize:a", "focus:a", "restore:a", "maximize:a", "close-requested:a", "close:a"]);
  let closed; t.host.on("window", (e) => { if (e.action === "close") closed = e.info; });
  t.host.windows.close("z");
  assert.equal(closed.id, "z");
});

test("a modal window blocks its parent, takes focus back, and closing the parent closes the child", () => {
  const t = makeHost();
  t.host.windows.create({ id: "main" });
  t.host.windows.create({ id: "dlg", modal: true, parent: "main" });
  assert.equal(winEl(t, "main").getAttribute("data-blocked"), "true");
  assert.equal(winEl(t, "main").hasAttribute("inert"), true);
  t.host.windows.focus("main");
  assert.equal(t.host.windows.get("dlg").focused, true);
  t.host.windows.close("dlg");
  assert.equal(winEl(t, "main").hasAttribute("data-blocked"), false);
  assert.equal(t.host.windows.get("main").focused, true);
  t.host.windows.create({ id: "child", parent: "main" });
  t.host.windows.close("main");
  assert.deepEqual(ids(t), []);
});

test("a modal window with no parent blocks the focused window", () => {
  const t = makeHost();
  t.host.windows.create({ id: "main" }); t.host.windows.create({ id: "m", modal: true });
  assert.equal(winEl(t, "main").getAttribute("data-blocked"), "true");
});

test("dragging the title bar moves the window and stops on pointerup", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", x: 100, y: 100, width: 400, height: 300 });
  const bar = t.part("window-title-bar", winEl(t, "a"));
  t.pointer(bar, "pointerdown", 200, 110);
  t.pointer(t.doc, "pointermove", 260, 150);
  assert.deepEqual([t.host.windows.get("a").x, t.host.windows.get("a").y], [160, 140]);
  t.pointer(t.doc, "pointerup", 260, 150);
  t.pointer(t.doc, "pointermove", 900, 700);
  assert.deepEqual([t.host.windows.get("a").x, t.host.windows.get("a").y], [160, 140]);
});

test("dragging cannot take the title bar off the desktop; dragging a maximized window restores it", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", x: 100, y: 100, width: 400, height: 300 });
  const bar = t.part("window-title-bar", winEl(t, "a"));
  t.pointer(bar, "pointerdown", 0, 0); t.pointer(t.doc, "pointermove", 0, -500); t.pointer(t.doc, "pointerup");
  assert.equal(t.host.windows.get("a").y, 0);
  t.host.windows.maximize("a");
  t.pointer(bar, "pointerdown", 600, 10); t.pointer(t.doc, "pointermove", 610, 20); t.pointer(t.doc, "pointerup");
  assert.equal(t.host.windows.get("a").maximized, false);
});

test("double-clicking the title bar toggles maximize", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a" });
  const bar = t.part("window-title-bar", winEl(t, "a"));
  t.dblclick(bar); assert.equal(t.host.windows.get("a").maximized, true);
  t.dblclick(bar); assert.equal(t.host.windows.get("a").maximized, false);
});

test("resizing from an edge changes size and, for west and north edges, the position", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", x: 100, y: 100, width: 400, height: 300, minWidth: 200, minHeight: 150 });
  const edge = (e) => t.parts("resize-edge", winEl(t, "a")).find((x) => x.getAttribute("data-edge") === e);
  t.pointer(edge("se"), "pointerdown", 500, 400); t.pointer(t.doc, "pointermove", 540, 430); t.pointer(t.doc, "pointerup");
  let a = t.host.windows.get("a"); assert.deepEqual([a.x, a.y, a.width, a.height], [100, 100, 440, 330]);
  t.pointer(edge("nw"), "pointerdown", 100, 100); t.pointer(t.doc, "pointermove", 130, 120); t.pointer(t.doc, "pointerup");
  a = t.host.windows.get("a"); assert.deepEqual([a.x, a.y, a.width, a.height], [130, 120, 410, 310]);
  t.pointer(edge("w"), "pointerdown", 0, 0); t.pointer(t.doc, "pointermove", 1000, 0); t.pointer(t.doc, "pointerup");
  a = t.host.windows.get("a"); assert.equal(a.width, 200); assert.equal(a.x, 130 + 410 - 200);
});

test("a window that is not resizable ignores edge drags", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", width: 400, resizable: false });
  const e = t.parts("resize-edge", winEl(t, "a"))[0];
  t.pointer(e, "pointerdown", 0, 0); t.pointer(t.doc, "pointermove", 50, 50); t.pointer(t.doc, "pointerup");
  assert.equal(t.host.windows.get("a").width, 400);
});

test("show, hide, fullscreen and load", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a", show: false });
  assert.equal(t.host.windows.get("a").visible, false);
  assert.equal(winEl(t, "a").style.display, "none");
  assert.equal(t.part("taskbar").children.length, 0);
  t.host.windows.show("a"); assert.equal(t.host.windows.get("a").focused, true); assert.equal(t.part("taskbar").children.length, 1);
  t.host.windows.hide("a"); assert.equal(t.host.windows.get("a").visible, false);
  t.host.windows.show("a");
  t.host.windows.setFullscreen("a", true); assert.equal(t.host.windows.get("a").fullscreen, true);
  assert.equal(winEl(t, "a").style.width, "1280px");
  t.host.windows.restore("a"); assert.equal(t.host.windows.get("a").fullscreen, false);
  t.host.windows.load("a", "/next.html");
  assert.equal(t.host.windows.frameOf("a").getAttribute("src"), "/next.html"); assert.equal(t.host.windows.get("a").url, "/next.html");
});

test("set({ os }) re-skins the root, keeps every window and its iframe, and fires change", async () => {
  const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "main", title: "Notes" }); t.host.windows.create({ id: "b" });
  const frame = t.host.windows.frameOf("main"); const el = winEl(t, "main");
  const changes = [];
  t.host.on("change", (s) => changes.push(s));
  t.host.set({ os: "mac" });
  assert.equal(t.root.getAttribute("data-os"), "mac");
  assert.equal(t.host.os, "mac"); assert.equal(t.host.platform, "darwin");
  assert.deepEqual(ids(t), ["main", "b"]);
  assert.equal(t.host.windows.frameOf("main"), frame); assert.equal(winEl(t, "main"), el);
  assert.equal(t.part("window-content", el).children[0], frame);
  assert.equal(el.getAttribute("data-os"), "mac");
  const order = t.parts("window-button", el).map((b) => b.getAttribute("data-action"));
  assert.deepEqual(order, ["close", "minimize", "maximize"]);
  assert.equal(t.part("taskbar"), null); assert.ok(t.part("dock"));
  assert.equal(t.part("dock").children.length, 2);
  assert.equal(changes.length, 1); assert.equal(changes[0].os, "mac");
  t.host.set({ os: "linux" }); await flush();
  assert.equal(t.host.platform, "linux"); assert.ok(t.part("taskbar")); assert.equal(t.part("dock"), null);
  assert.equal(t.part("taskbar").children.length, 2);
  assert.equal(t.part("window-title", el).textContent, "Notes");
});

test("set({ os }) with the same os does nothing; dark is the string true or false on the root", () => {
  const t = makeHost({ os: "linux", dark: true });
  assert.equal(t.root.getAttribute("data-dark"), "true");
  let n = 0; t.host.on("change", () => n++);
  t.host.set({ os: "linux" }); assert.equal(n, 0);
  t.host.set({ dark: false }); assert.equal(t.root.getAttribute("data-dark"), "false"); assert.equal(n, 1);
  t.host.set({ online: false, locale: "fr-FR" });
  assert.equal(t.host.online, false); assert.equal(t.host.locale, "fr-FR"); assert.equal(n, 2);
});

test("a menu bar slot is filled again after the frame swaps the bar slots", async () => {
  const t = makeHost({ os: "windows" });
  t.host.windows.create({ id: "main" });
  t.part("taskbar").remove();
  const fresh = t.doc.createElement("div"); fresh.setAttribute("data-part", "taskbar"); t.root.appendChild(fresh);
  t.host.refresh();
  assert.equal(fresh.children.length, 1);
});

test("the frame loading sets the title from the page, unless the title was set explicitly; env and matchMedia reach the frame", () => {
  const t = makeHost({ os: "mac" });
  t.host.windows.create({ id: "a" }); t.host.windows.create({ id: "b", title: "Fixed" });
  const fa = t.host.windows.frameOf("a"); const fb = t.host.windows.frameOf("b");
  fa.contentDocument.title = "Page title"; fb.contentDocument.title = "Ignored";
  fa.load(); fb.load();
  assert.equal(t.host.windows.get("a").title, "Page title");
  assert.equal(t.host.windows.get("b").title, "Fixed");
  assert.equal(fa.contentWindow.navigator.platform, "MacIntel");
  assert.equal(fa.contentWindow.navigator.onLine, true);
  const mql = fa.contentWindow.matchMedia("(prefers-color-scheme: dark)");
  const seen = []; mql.addEventListener("change", (e) => seen.push(e.matches));
  assert.equal(mql.matches, false);
  t.host.set({ dark: true });
  assert.equal(mql.matches, true); assert.deepEqual(seen, [true]);
  assert.equal(fa.contentWindow.matchMedia("(min-width: 1px)").original, true);
  t.host.set({ online: false, locale: "de-DE" });
  assert.equal(fa.contentWindow.navigator.onLine, false); assert.equal(fa.contentWindow.navigator.language, "de-DE");
  assert.ok(fa.contentWindow.events.includes("offline")); assert.ok(fa.contentWindow.events.includes("languagechange"));
});

test("a keydown inside the app frame reaches the host's shortcuts", () => {
  const t = makeHost();
  t.host.windows.create({ id: "a" });
  const fa = t.host.windows.frameOf("a"); fa.load();
  let hit = 0; t.host.shortcuts.register("CmdOrCtrl+K", () => hit++);
  fa.contentDocument.dispatchEvent({ type: "keydown", key: "k", ctrlKey: true });
  assert.equal(hit, 1);
  fa.contentDocument.dispatchEvent({ type: "pointerdown" });
  assert.equal(t.host.windows.get("a").focused, true);
});
