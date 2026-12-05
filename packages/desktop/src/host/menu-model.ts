// Menu logic with no DOM: labels, roles, default menus, finding items by path or accelerator, and checkbox and radio state.
import type { DesktopOS, MenuItem } from "../types.ts";
import { canonicalAccelerator, matchesEvent, parseAccelerator } from "./accel.ts";

const ROLE_LABELS: Record<string, string> = {
  undo: "Undo", redo: "Redo", cut: "Cut", copy: "Copy", paste: "Paste", pasteandmatchstyle: "Paste and Match Style", delete: "Delete",
  selectall: "Select All", quit: "Quit", close: "Close", closewindow: "Close Window", minimize: "Minimize", zoom: "Zoom",
  togglefullscreen: "Toggle Full Screen", reload: "Reload", forcereload: "Force Reload", toggledevtools: "Toggle Developer Tools",
  resetzoom: "Actual Size", zoomin: "Zoom In", zoomout: "Zoom Out", about: "About", front: "Bring All to Front", hide: "Hide",
  hideothers: "Hide Others", unhide: "Show All", services: "Services", help: "Help", appmenu: "App",
  filemenu: "File", editmenu: "Edit", viewmenu: "View", windowmenu: "Window",
};

/** The default accelerator a role carries when the item gives none, per OS. */
export function roleAccelerator(role: string | undefined, os: DesktopOS): string | undefined {
  switch ((role ?? "").toLowerCase()) {
    case "undo": return "CmdOrCtrl+Z";
    case "redo": return os === "windows" ? "Ctrl+Y" : os === "mac" ? "Shift+Cmd+Z" : "Shift+Ctrl+Z";
    case "cut": return "CmdOrCtrl+X";
    case "copy": return "CmdOrCtrl+C";
    case "paste": return "CmdOrCtrl+V";
    case "selectall": return "CmdOrCtrl+A";
    case "close": case "closewindow": return "CmdOrCtrl+W";
    case "quit": return os === "mac" ? "Cmd+Q" : os === "linux" ? "Ctrl+Q" : undefined;
    case "reload": return "CmdOrCtrl+R";
    case "forcereload": return "CmdOrCtrl+Shift+R";
    case "minimize": return "CmdOrCtrl+M";
    case "hide": return os === "mac" ? "Cmd+H" : undefined;
    case "hideothers": return os === "mac" ? "Alt+Cmd+H" : undefined;
    case "togglefullscreen": return os === "mac" ? "Ctrl+Cmd+F" : "F11";
    case "toggledevtools": return os === "mac" ? "Alt+Cmd+I" : "Ctrl+Shift+I";
    case "resetzoom": return "CmdOrCtrl+0";
    case "zoomin": return "CmdOrCtrl+Plus";
    case "zoomout": return "CmdOrCtrl+-";
    default: return undefined;
  }
}

/** The items under the mac application menu, named after the app. */
export function buildAppMenu(app: string): MenuItem[] {
  return [
    { label: `About ${app}`, role: "about" },
    { type: "separator" },
    { label: "Services", role: "services", enabled: false },
    { type: "separator" },
    { label: `Hide ${app}`, role: "hide" },
    { label: "Hide Others", role: "hideOthers" },
    { label: "Show All", role: "unhide" },
    { type: "separator" },
    { label: `Quit ${app}`, role: "quit" },
  ];
}

/** The menu an app gets when it never sets one (Electron's default template). */
export function defaultMenu(os: DesktopOS): MenuItem[] {
  const rest: MenuItem[] = [{ role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }];
  return os === "mac" ? [{ role: "appMenu" }, ...rest] : rest;
}

/** Menu roles that stand for a whole submenu. */
function expandRole(role: string, os: DesktopOS): MenuItem[] | null {
  const mac = os === "mac";
  switch (role.toLowerCase()) {
    case "filemenu": return mac ? [{ role: "close" }] : [{ role: "quit" }];
    case "editmenu": return [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "delete" }, { role: "selectAll" }];
    case "viewmenu": return [{ role: "reload" }, { role: "forceReload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }];
    case "windowmenu": return mac ? [{ role: "minimize" }, { role: "zoom" }, { type: "separator" }, { role: "front" }] : [{ role: "minimize" }, { role: "zoom" }, { role: "close" }];
    default: return null;
  }
}

/** A label with Windows-style `&` mnemonics removed (`&File` is `File`, `&&` is `&`). */
export function cleanLabel(label: string): string {
  return label.replace(/&(&?)/g, (_m, second) => (second ? "&" : ""));
}
/** The letter after a single `&` in a label (the Alt accelerator on windows and linux), upper case, or null. */
export function mnemonicOf(item: MenuItem): string | null {
  const m = /(?:^|[^&])&([^&])/.exec(item.label ?? "");
  return m ? m[1].toUpperCase() : null;
}

export function labelOf(item: MenuItem): string {
  if (item.label !== undefined && item.label !== "") return cleanLabel(item.label);
  if (item.role) return ROLE_LABELS[item.role.toLowerCase()] ?? item.role;
  return "";
}
export const isSeparator = (item: MenuItem) => item.type === "separator";
export const isVisible = (item: MenuItem) => item.visible !== false;
export const isEnabled = (item: MenuItem) => item.enabled !== false;
export function submenuOf(item: MenuItem, os: DesktopOS = "windows"): MenuItem[] | undefined {
  if (item.submenu) return item.submenu;
  if (item.role) return expandRole(item.role, os) ?? undefined;
  return undefined;
}
export const hasSubmenu = (item: MenuItem, os: DesktopOS = "windows") => !!submenuOf(item, os);
export function acceleratorOf(item: MenuItem, os: DesktopOS): string | undefined {
  return item.accelerator ?? roleAccelerator(item.role, os);
}
/** What `menu.popup` resolves with and what `data-item-id` carries: the id, else the label, else the role. */
export function idOf(item: MenuItem): string {
  return item.id ?? labelOf(item) ?? item.role ?? "";
}
export function kindOf(item: MenuItem, os: DesktopOS = "windows"): "separator" | "checkbox" | "radio" | "submenu" | "normal" {
  if (item.type === "separator") return "separator";
  if (item.type === "checkbox") return "checkbox";
  if (item.type === "radio") return "radio";
  if (item.type === "submenu" || hasSubmenu(item, os)) return "submenu";
  return "normal";
}

const same = (a: string, b: string) => cleanLabel(a).trim().toLowerCase() === cleanLabel(b).trim().toLowerCase();

/** Finds an item by label path, e.g. `["File","Save"]`. Matches an item's id too. Invisible items are skipped. */
export function findByPath(menu: MenuItem[], path: string[], os: DesktopOS = "windows"): MenuItem | null {
  if (!path.length) return null;
  let level: MenuItem[] | undefined = menu;
  let found: MenuItem | null = null;
  for (const step of path) {
    found = null;
    for (const item of level ?? []) {
      if (isSeparator(item) || !isVisible(item)) continue;
      if (same(labelOf(item), step) || (item.id !== undefined && item.id === step)) { found = item; break; }
    }
    if (!found) return null;
    level = submenuOf(found, os);
  }
  return found;
}

/** Finds the first enabled, visible item with this accelerator, with the label path to reach it. */
export function findByAccelerator(menu: MenuItem[], canonical: string, os: DesktopOS, trail: string[] = []): { item: MenuItem; path: string[]; siblings: MenuItem[] } | null {
  for (const item of menu) {
    if (isSeparator(item) || !isVisible(item)) continue;
    const here = [...trail, labelOf(item)];
    const sub = submenuOf(item, os);
    if (sub) { const r = findByAccelerator(sub, canonical, os, here); if (r) return r; continue; }
    const acc = acceleratorOf(item, os);
    if (!acc || !isEnabled(item)) continue;
    const parsed = parseAccelerator(acc, os);
    if (parsed && canonicalAccelerator(parsed) === canonical) return { item, path: here, siblings: menu };
  }
  return null;
}

/** Flips a checkbox or selects a radio item (clearing the other radio items next to it). */
export function applyCheck(item: MenuItem, siblings: MenuItem[]): void {
  if (item.type === "checkbox") item.checked = !item.checked;
  else if (item.type === "radio") {
    const i = siblings.indexOf(item);
    let a = i; while (a > 0 && siblings[a - 1].type === "radio") a--;
    let b = i; while (b < siblings.length - 1 && siblings[b + 1].type === "radio") b++;
    for (let k = a; k <= b; k++) siblings[k].checked = k === i;
  }
}

/** The siblings of `item` inside `menu` (needed for radio groups). */
export function siblingsOf(menu: MenuItem[], item: MenuItem, os: DesktopOS = "windows"): MenuItem[] {
  if (menu.includes(item)) return menu;
  for (const m of menu) { const sub = submenuOf(m, os); if (sub) { const r = siblingsOf(sub, item, os); if (r.length) return r; } }
  return [];
}

export function summarizeMenu(menu: MenuItem[]): string {
  return menu.filter((i) => !isSeparator(i) && isVisible(i)).map(labelOf).join(", ");
}

/** The enabled, visible item whose accelerator matches a keyboard event. */
export function findByEvent(menu: MenuItem[], e: Parameters<typeof matchesEvent>[1], os: DesktopOS, trail: string[] = []): { item: MenuItem; path: string[]; siblings: MenuItem[] } | null {
  for (const item of menu) {
    if (isSeparator(item) || !isVisible(item)) continue;
    const here = [...trail, labelOf(item)];
    const sub = submenuOf(item, os);
    if (sub) { const r = findByEvent(sub, e, os, here); if (r) return r; continue; }
    const acc = acceleratorOf(item, os);
    if (!acc || !isEnabled(item)) continue;
    const parsed = parseAccelerator(acc, os);
    if (parsed && matchesEvent(parsed, e)) return { item, path: here, siblings: menu };
  }
  return null;
}
