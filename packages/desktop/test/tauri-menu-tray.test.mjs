import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./tauri-helpers/setup.mjs";
import { install } from "./tauri-helpers/fake-host.mjs";

const menu = await load("menu.ts");
const tray = await load("tray.ts");

test("Menu.setAsAppMenu pushes host items and actions run via click", async () => {
  const h = install("mac");
  const hits = [];
  const save = await menu.MenuItem.new({ id: "save", text: "Save", accelerator: "CommandOrControl+S", action: (id) => hits.push(id) });
  const file = await menu.Submenu.new({ text: "File", items: [save, await menu.PredefinedMenuItem.new({ item: "Separator" }), await menu.PredefinedMenuItem.new({ item: "Quit" })] });
  const m = await menu.Menu.new({ items: [file] });
  await m.setAsAppMenu();
  const items = h.menu.getApplicationMenu();
  assert.equal(items[0].label, "File");
  assert.equal(items[0].type, "submenu");
  const [s, sep, quit] = items[0].submenu;
  assert.equal(s.accelerator, "CmdOrCtrl+S");
  assert.equal(sep.type, "separator");
  assert.equal(quit.role, "quit");
  s.click();
  assert.deepEqual(hits, ["save"]);
});

test("changing an item re-pushes the application menu", async () => {
  const h = install("linux");
  const item = await menu.MenuItem.new({ text: "Run" });
  const m = await menu.Menu.new({ items: [await menu.Submenu.new({ text: "Tools", items: [item] })] });
  await m.setAsAppMenu();
  await item.setEnabled(false);
  await item.setText("Run now");
  assert.equal(h.menu.getApplicationMenu()[0].submenu[0].enabled, false);
  assert.equal(h.menu.getApplicationMenu()[0].submenu[0].label, "Run now");
  await m.append(await menu.Submenu.new({ text: "Help" }));
  assert.equal(h.menu.getApplicationMenu().length, 2);
  assert.equal((await m.get(item.id)).id, item.id);
});

test("CheckMenuItem toggles when clicked", async () => {
  const h = install("linux");
  const seen = [];
  const c = await menu.CheckMenuItem.new({ id: "c", text: "Wrap", checked: false, action: (id) => seen.push(id) });
  const m = await menu.Menu.new({ items: [await menu.Submenu.new({ text: "View", items: [c] })] });
  await m.setAsAppMenu();
  h.menu.getApplicationMenu()[0].submenu[0].click();
  assert.equal(await c.isChecked(), true);
  assert.equal(h.menu.getApplicationMenu()[0].submenu[0].checked, true);
  assert.deepEqual(seen, ["c"]);
});

test("setAsWindowMenu sets the window menu", async () => {
  const h = install("windows");
  const m = await menu.Menu.new({ items: [await menu.Submenu.new({ text: "File", items: [] })] });
  await m.setAsWindowMenu();
  assert.equal(h.windows.getMenu("main")[0].label, "File");
});

test("popup runs the action of the chosen item", async () => {
  const h = install("linux");
  const hits = [];
  const a = await menu.MenuItem.new({ id: "a", text: "A", action: () => hits.push("a") });
  const b = await menu.MenuItem.new({ id: "b", text: "B", action: () => hits.push("b") });
  const m = await menu.Menu.new({ items: [a, b] });
  h._setPopupAnswer("b");
  await m.popup({ x: 1, y: 2 });
  assert.deepEqual(hits, ["b"]);
  assert.deepEqual(h.menu.lastPopup.at, { x: 1, y: 2, windowId: undefined });
});

test("Menu.default differs by OS", async () => {
  const labels = async (os) => {
    install(os);
    const m = await menu.Menu.default();
    const out = [];
    for (const s of await m.items()) out.push(await s.text());
    return out;
  };
  assert.deepEqual(await labels("windows"), ["File", "Edit", "View", "Window", "Help"]);
  assert.deepEqual(await labels("linux"), ["Edit", "View", "Window", "Help"]);
  const mac = await labels("mac");
  assert.equal(mac[0], "My App");
  assert.deepEqual(mac.slice(1), ["File", "Edit", "View", "Window"]);
});

test("macOS has one global menu: setAsWindowMenu is ignored, non-submenu top items are warned about", async () => {
  const h = install("mac");
  const m = await menu.Menu.new({ items: [await menu.MenuItem.new({ text: "Loose" })] });
  await m.setAsAppMenu();
  assert.ok(h.log().some((e) => e.kind === "menu.warning"));
  await m.setAsWindowMenu();
  assert.equal(h.windows.getMenu("main"), null);
  assert.ok(h.log().some((e) => e.kind === "plugin.unsupported" && e.detail.function === "setAsWindowMenu"));
});

test("TrayIcon.new creates a tray item with a menu; update and close work", async () => {
  const h = install("mac");
  const hits = [];
  const m = await menu.Menu.new({ items: [await menu.MenuItem.new({ id: "show", text: "Show", action: () => hits.push("show") })] });
  const t = await tray.TrayIcon.new({ id: "main-tray", tooltip: "My app", menu: m });
  assert.equal(t.id, "main-tray");
  assert.equal(h.tray.list()[0].tooltip, "My app");
  h.tray.list()[0].menu[0].click();
  assert.deepEqual(hits, ["show"]);
  await t.setTooltip("Busy");
  await t.setTitle("1");
  assert.equal(h.tray.list()[0].tooltip, "Busy");
  assert.equal(h.tray.list()[0].title, "1");
  assert.equal((await tray.TrayIcon.getById("main-tray")).id, "main-tray");
  await t.close();
  assert.equal(h.tray.list().length, 0);
});

test("tray per-OS limits: no title on Windows, no tooltip on Linux", async () => {
  let h = install("windows");
  let t = await tray.TrayIcon.new({ id: "a", tooltip: "tip", title: "ttl" });
  assert.equal(h.tray.list()[0].tooltip, "tip");
  assert.equal(h.tray.list()[0].title, "");
  await t.setTitle("x");
  assert.equal(h.tray.list()[0].title, "");
  h = install("linux");
  t = await tray.TrayIcon.new({ id: "b", tooltip: "tip" });
  assert.equal(h.tray.list()[0].tooltip, "");
  await t.setTooltip("y");
  assert.equal(h.tray.list()[0].tooltip, "");
  // once a menu is set, setMenu(null) has no effect on Linux
  const m = await menu.Menu.new({ items: [await menu.MenuItem.new({ text: "A" })] });
  await t.setMenu(m);
  await t.setMenu(null);
  assert.equal(h.tray.list()[0].menu.length, 1);
});

test("tray action receives Click events from the host (not on Linux); setVisible re-creates the tray", async () => {
  const h = install("windows");
  const subs = {};
  h.tray.on = (name, cb) => { subs[name] = cb; return () => delete subs[name]; };
  const got = [];
  const t = await tray.TrayIcon.new({ id: "t", tooltip: "x", action: (e) => got.push([e.type, e.button, e.buttonState]) });
  subs["click"]("t");
  subs["right-click"]({ id: "t" });
  subs["double-click"]("t");
  subs["click"]("someone-else");
  assert.deepEqual(got, [["Click", "Left", "Down"], ["Click", "Left", "Up"], ["Click", "Right", "Down"], ["Click", "Right", "Up"], ["DoubleClick", "Left", undefined]]);
  await t.setVisible(false);
  assert.equal(h.tray.list().length, 0);
  await t.setVisible(true);
  assert.equal(h.tray.list()[0].id, "t");
  await t.showMenu();
  await t.close();
  assert.equal(Object.keys(subs).length, 0);
  const h2 = install("linux");
  h2.tray.on = () => { throw new Error("must not subscribe on linux"); };
  await tray.TrayIcon.new({ id: "l", action: () => {} });
});
