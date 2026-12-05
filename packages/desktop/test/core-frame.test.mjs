// The host drawn with the frame stream's chrome (packages/sim/desktop-frame.mjs): the names must line up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { makeHost } from "./core-helpers/make-host.mjs";

const frameUrl = new URL("../../sim/desktop-frame.mjs", import.meta.url);
const frame = existsSync(frameUrl) ? await import(frameUrl.href) : null;

test("with the frame's chrome: windows, menus, taskbar, tray and dialogs use the agreed parts", { skip: !frame }, async () => {
  const t = makeHost({ os: "windows", chrome: frame.desktopChrome });
  t.host.windows.create({ id: "main", title: "Notes" });
  t.host.menu.setApplicationMenu([{ label: "File", submenu: [{ label: "Save", accelerator: "CmdOrCtrl+S" }] }]);
  const win = t.part("window");
  assert.equal(win.getAttribute("data-focused"), "true");
  assert.equal(t.parts("resize-edge", win).length, 8);
  assert.equal(t.part("window-content", win).children[0].localName, "iframe");
  assert.equal(t.parts("window-button", win).length, 3);
  t.click(t.part("window-menu-item", win));
  assert.equal(t.part("menu", t.part("overlay")).getAttribute("role"), "menu");
  t.host.menu.closeAll();
  assert.equal(t.part("taskbar-item", t.part("taskbar")).getAttribute("data-window-id"), "main");
  t.host.tray.create({ id: "sync", tooltip: "Sync" });
  assert.equal(t.part("tray-item", t.part("tray")).getAttribute("data-tray-id"), "sync");
  t.host.set({ os: "mac" });
  assert.deepEqual(t.parts("menu-bar-item").map((b) => b.getAttribute("data-item-id")), ["app", "File"]);
  t.click(t.parts("menu-bar-item")[1]);
  assert.equal(t.host.menu.click(["File", "Save"]), true);
  assert.equal(t.part("dock") !== null, true);
  assert.equal(t.part("window-title", win).textContent, "Notes");
});
