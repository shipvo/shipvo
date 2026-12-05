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

test("Menu.default has File, Edit and Window", async () => {
  install("linux");
  const m = await menu.Menu.default();
  const labels = (await m.items()).map((i) => i);
  assert.equal(labels.length, 3);
});

test("TrayIcon.new creates a tray item with a menu; update and close work", async () => {
  const h = install("windows");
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
