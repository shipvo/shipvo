// The desktop body: Windows-like, macOS-like and Linux-like desktops drawn with plain HTML and one stylesheet.
// Pure: no DOM, no timers, no imports. The run page loads this file in the browser as is, and Node imports it too.
// Our own artwork: generic shapes, gradients and system font stacks. No vendor icons, logos, fonts or exact window outlines.
// Scaling to fit the tab is done by the page with a CSS transform on the element this markup sits in.

export const DESKTOP_SKINS = {
  windows: {
    label: "Windows", width: 1280, height: 800, titleBar: 32, buttons: "right", menu: "window", bar: "taskbar", tray: "bar-right",
    toast: "bottom-right", dialogButtons: "primary-first", radius: 8, top: 0, bottom: 48,
    font: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
    colors: {
      light: { bg: "#ffffff", fg: "#1b1b1b", dim: "#5f5f5f", border: "#d1d1d1", title: "#f3f3f3", titleOff: "#fafafa", titleFg: "#1b1b1b", menuBg: "#fbfbfb", hover: "#e9e9e9", menuHover: "#e9e9e9", menuHoverFg: "#1b1b1b", accent: "#0067c0", accentFg: "#ffffff", barBg: "rgba(243,243,243,0.88)", barFg: "#1b1b1b", dockBg: "rgba(243,243,243,0.88)", field: "#ffffff", btn: "#fdfdfd", side: "#f3f3f3", btnOff: "#cfcfcf", shadow: "0 8px 32px rgba(0,0,0,0.28)", shadowOff: "0 2px 8px rgba(0,0,0,0.16)", scrim: "rgba(0,0,0,0.18)", flyout: "rgba(243,243,243,0.9)", tile: "rgba(255,255,255,0.75)", tileHover: "rgba(255,255,255,0.95)", hair: "rgba(0,0,0,0.08)", ov: "rgba(243,243,243,0.82)", foot: "rgba(0,0,0,0.035)", wallpaper: "radial-gradient(110% 90% at 15% 105%, #4fa3ee 0, rgba(79,163,238,0) 55%), radial-gradient(80% 70% at 90% 0%, #a9d8ff 0, rgba(169,216,255,0) 60%), linear-gradient(135deg, #1b5fc4, #7ab9f2)" },
      dark: { bg: "#202020", fg: "#ffffff", dim: "#a6a6a6", border: "#3a3a3a", title: "#2b2b2b", titleOff: "#202020", titleFg: "#ffffff", menuBg: "#2c2c2c", hover: "#383838", menuHover: "#383838", menuHoverFg: "#ffffff", accent: "#60cdff", accentFg: "#000000", barBg: "rgba(32,32,32,0.88)", barFg: "#ffffff", dockBg: "rgba(32,32,32,0.88)", field: "#2d2d2d", btn: "#373737", side: "#272727", btnOff: "#4a4a4a", shadow: "0 8px 32px rgba(0,0,0,0.6)", shadowOff: "0 2px 8px rgba(0,0,0,0.4)", scrim: "rgba(0,0,0,0.4)", flyout: "rgba(44,44,44,0.9)", tile: "rgba(255,255,255,0.06)", tileHover: "rgba(255,255,255,0.1)", hair: "rgba(255,255,255,0.09)", ov: "rgba(32,32,32,0.82)", foot: "rgba(0,0,0,0.18)", wallpaper: "radial-gradient(110% 90% at 15% 105%, #1c4f9c 0, rgba(28,79,156,0) 55%), radial-gradient(80% 70% at 90% 0%, #2a2f6b 0, rgba(42,47,107,0) 60%), linear-gradient(135deg, #0a1633, #1d3c78)" },
    },
  },
  mac: {
    label: "macOS", width: 1280, height: 800, titleBar: 28, buttons: "left", menu: "global", bar: "dock", tray: "menu-bar-right",
    toast: "top-right", dialogButtons: "primary-last", radius: 10, top: 24, bottom: 76,
    font: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", system-ui, "Segoe UI", sans-serif',
    colors: {
      light: { bg: "#ffffff", fg: "#1d1d1f", dim: "#6e6e73", border: "#d2d2d7", title: "#ececee", titleOff: "#f6f6f7", titleFg: "#1d1d1f", menuBg: "#f6f6f7", hover: "#e4e4e8", menuHover: "#2f6fe4", menuHoverFg: "#ffffff", accent: "#2f6fe4", accentFg: "#ffffff", barBg: "rgba(246,246,247,0.72)", barFg: "#1d1d1f", dockBg: "rgba(255,255,255,0.38)", field: "#ffffff", btn: "#ffffff", side: "#efeff2", btnOff: "#cfcfd3", shadow: "0 12px 40px rgba(0,0,0,0.32)", shadowOff: "0 3px 10px rgba(0,0,0,0.18)", scrim: "rgba(0,0,0,0.12)", flyout: "rgba(246,246,248,0.74)", tile: "rgba(255,255,255,0.62)", tileHover: "rgba(255,255,255,0.85)", hair: "rgba(0,0,0,0.1)", ov: "rgba(24,26,44,0.42)", foot: "rgba(255,255,255,0.3)", wallpaper: "radial-gradient(90% 80% at 20% 10%, #f4a6c6 0, rgba(244,166,198,0) 60%), radial-gradient(80% 90% at 85% 90%, #6fb1ff 0, rgba(111,177,255,0) 60%), linear-gradient(160deg, #b48cf0, #6aa8f5)" },
      dark: { bg: "#1e1e20", fg: "#f5f5f7", dim: "#98989f", border: "#3a3a3d", title: "#2d2d30", titleOff: "#232325", titleFg: "#f5f5f7", menuBg: "#2a2a2d", hover: "#3a3a3e", menuHover: "#3d7bf0", menuHoverFg: "#ffffff", accent: "#3d7bf0", accentFg: "#ffffff", barBg: "rgba(30,30,32,0.72)", barFg: "#f5f5f7", dockBg: "rgba(40,40,44,0.5)", field: "#2a2a2d", btn: "#3a3a3e", side: "#252528", btnOff: "#55555a", shadow: "0 12px 40px rgba(0,0,0,0.65)", shadowOff: "0 3px 10px rgba(0,0,0,0.45)", scrim: "rgba(0,0,0,0.35)", flyout: "rgba(44,44,48,0.7)", tile: "rgba(255,255,255,0.08)", tileHover: "rgba(255,255,255,0.14)", hair: "rgba(255,255,255,0.12)", ov: "rgba(20,20,26,0.5)", foot: "rgba(0,0,0,0.12)", wallpaper: "radial-gradient(90% 80% at 20% 10%, #5a2a6e 0, rgba(90,42,110,0) 60%), radial-gradient(80% 90% at 85% 90%, #1d3f78 0, rgba(29,63,120,0) 60%), linear-gradient(160deg, #1b1233, #14284d)" },
    },
  },
  linux: {
    label: "Linux", width: 1280, height: 800, titleBar: 38, buttons: "right", menu: "window", bar: "panel", tray: "panel-right",
    toast: "top-center", dialogButtons: "primary-last", radius: 12, top: 28, bottom: 60,
    font: 'Ubuntu, Cantarell, "Noto Sans", "DejaVu Sans", system-ui, sans-serif',
    colors: {
      light: { bg: "#fafafa", fg: "#2e3436", dim: "#6b7173", border: "#cdcfd0", title: "#ebebeb", titleOff: "#f6f5f4", titleFg: "#2e3436", menuBg: "#ffffff", hover: "#e4e4e4", menuHover: "#e1e8f4", menuHoverFg: "#2e3436", accent: "#3d7fd9", accentFg: "#ffffff", barBg: "rgba(34,34,38,0.94)", barFg: "#f2f2f2", dockBg: "rgba(34,34,38,0.82)", field: "#ffffff", btn: "#f2f2f2", side: "#efefef", btnOff: "#d4d4d4", shadow: "0 10px 34px rgba(0,0,0,0.3)", shadowOff: "0 2px 8px rgba(0,0,0,0.2)", scrim: "rgba(0,0,0,0.15)", flyout: "rgba(30,30,34,0.97)", tile: "rgba(255,255,255,0.08)", tileHover: "rgba(255,255,255,0.14)", hair: "rgba(255,255,255,0.1)", ov: "rgba(18,18,22,0.78)", foot: "rgba(255,255,255,0.03)", wallpaper: "radial-gradient(90% 80% at 10% 100%, #f08a3c 0, rgba(240,138,60,0) 60%), radial-gradient(80% 70% at 90% 0%, #a64d9a 0, rgba(166,77,154,0) 60%), linear-gradient(150deg, #5b2a66, #d9663f)" },
      dark: { bg: "#303033", fg: "#eeeeec", dim: "#a0a0a4", border: "#1e1e20", title: "#3a3a3d", titleOff: "#2a2a2d", titleFg: "#eeeeec", menuBg: "#3a3a3d", hover: "#47474b", menuHover: "#46546b", menuHoverFg: "#ffffff", accent: "#5b9be8", accentFg: "#0b0b0c", barBg: "rgba(20,20,22,0.94)", barFg: "#f2f2f2", dockBg: "rgba(20,20,22,0.8)", field: "#262628", btn: "#444448", side: "#2a2a2d", btnOff: "#55555a", shadow: "0 10px 34px rgba(0,0,0,0.65)", shadowOff: "0 2px 8px rgba(0,0,0,0.5)", scrim: "rgba(0,0,0,0.4)", flyout: "rgba(24,24,27,0.97)", tile: "rgba(255,255,255,0.08)", tileHover: "rgba(255,255,255,0.14)", hair: "rgba(255,255,255,0.1)", ov: "rgba(14,14,16,0.8)", foot: "rgba(255,255,255,0.03)", wallpaper: "radial-gradient(90% 80% at 10% 100%, #7a3a1c 0, rgba(122,58,28,0) 60%), radial-gradient(80% 70% at 90% 0%, #4c1f55 0, rgba(76,31,85,0) 60%), linear-gradient(150deg, #200f26, #5a2a22)" },
    },
  },
};

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const skinOf = (os) => DESKTOP_SKINS[os] ?? DESKTOP_SKINS.windows;
const osOf = (os) => (DESKTOP_SKINS[os] ? os : "windows");
const hue = (s) => [...String(s ?? "")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const glyphLetter = (s) => esc(([...String(s ?? "").trim()][0] ?? "?").toUpperCase());

/** Shows an Electron-style accelerator the way the OS shows it: "CmdOrCtrl+Shift+S" is "⌘⇧S" on mac and "Ctrl+Shift+S" elsewhere. */
export function formatAccelerator(accelerator, os = "windows") {
  const mac = os === "mac";
  const map = { cmdorctrl: mac ? "⌘" : "Ctrl", commandorcontrol: mac ? "⌘" : "Ctrl", cmd: mac ? "⌘" : "Meta", command: mac ? "⌘" : "Meta", ctrl: mac ? "⌃" : "Ctrl", control: mac ? "⌃" : "Ctrl", alt: mac ? "⌥" : "Alt", option: mac ? "⌥" : "Alt", shift: mac ? "⇧" : "Shift", super: mac ? "⌘" : "Super", meta: mac ? "⌘" : "Meta", plus: "+", esc: "Esc", escape: "Esc" };
  const parts = String(accelerator ?? "").split("+").filter((p) => p !== "").map((p) => map[p.toLowerCase()] ?? (p.length === 1 ? p.toUpperCase() : p));
  return mac ? parts.join("") : parts.join("+");
}

/** The clock text for an OS: { time, date }. The status script embeds this function, so it uses nothing from outside. */
export function formatClock(os, date) {
  const D = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const h = date.getHours(), mm = String(date.getMinutes()).padStart(2, "0"), h12 = h % 12 || 12, ap = h < 12 ? "AM" : "PM";
  if (os === "mac") return { time: h12 + ":" + mm + " " + ap, date: D[date.getDay()] + " " + M[date.getMonth()] + " " + date.getDate() };
  if (os === "linux") return { time: String(h).padStart(2, "0") + ":" + mm, date: M[date.getMonth()] + " " + date.getDate() };
  return { time: h12 + ":" + mm + " " + ap, date: date.getMonth() + 1 + "/" + date.getDate() + "/" + date.getFullYear() };
}

// A fixed moment for the first paint; the status script replaces it with the real time.
const PLACEHOLDER_TIME = new Date(2026, 0, 5, 9, 41);

const topLevel = (menu) => (Array.isArray(menu) ? menu : []).filter((m) => m && m.visible !== false && m.type !== "separator");
// A role-only item shows the label the OS gives that role ("fileMenu" is "File"), the same text the
// host's menu model uses (packages/desktop/src/host/menu-model.ts ROLE_LABELS), so ids match too.
const ROLE_TEXT = { filemenu: "File", editmenu: "Edit", viewmenu: "View", windowmenu: "Window", appmenu: "App", help: "Help", helpmenu: "Help", sharemenu: "Share", recentdocuments: "Open Recent" };
const itemLabel = (m) => String(m.label ?? (m.role ? (ROLE_TEXT[String(m.role).toLowerCase()] ?? m.role) : ""));
const itemId = (m) => String(m.id ?? itemLabel(m));

function menuButtons(items, part, extra = "") {
  return items.map((m) => `<button type="button" class="sd-menubar-item${extra}" role="menuitem" aria-haspopup="menu" aria-expanded="false" data-part="${part}" data-item-id="${esc(itemId(m))}"${m.enabled === false ? ' aria-disabled="true"' : ""}>${esc(itemLabel(m))}</button>`).join("");
}

function windowButtonsHtml(os, maximized) {
  const label = { close: "Close window", minimize: "Minimize window", maximize: maximized ? "Restore window" : "Maximize window" };
  const order = os === "mac" ? ["close", "minimize", "maximize"] : ["minimize", "maximize", "close"];
  return `<div class="sd-window-buttons" data-part="window-buttons">${order.map((a) => `<button type="button" class="sd-window-button" data-part="window-button" data-action="${a}" aria-label="${label[a]}"></button>`).join("")}</div>`;
}

const EDGES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** One window: title bar with the three buttons, the in-window menu slot (windows and linux), the empty content slot and eight resize edges. */
function windowHtml(w) {
  const os = osOf(w.os), skin = skinOf(os), id = esc(w.id), title = esc(w.title ?? "");
  const maximized = w.maximized === true;
  const attrs = `class="sd-window" data-part="window" data-window-id="${id}" data-os="${os}" data-focused="${w.focused === true}" data-maximized="${maximized}" data-minimized="${w.minimized === true}" data-frameless="${w.frameless === true}"`;
  const edges = EDGES.map((e) => `<span class="sd-resize" data-part="resize-edge" data-edge="${e}" aria-hidden="true"></span>`).join("");
  const content = `<div class="sd-window-content" data-part="window-content"></div>`;
  if (w.frameless === true) return `<div ${attrs} role="group" aria-label="${title}">${content}${edges}</div>`;
  const icon = w.icon ? `<span class="sd-window-icon sd-sys-win-icon" aria-hidden="true">${w.icon}</span>` : `<span class="sd-window-icon" aria-hidden="true" style="--sd-hue:${hue(w.title)}">${glyphLetter(w.title)}</span>`;
  const name = `<span class="sd-window-title" data-part="window-title" id="sd-title-${id}">${title}</span>`;
  const buttons = windowButtonsHtml(os, maximized);
  const bar = skin.buttons === "left" ? buttons + name : icon + name + buttons;
  const menu = skin.menu === "window" ? `<div class="sd-window-menu" data-part="window-menu" role="menubar" aria-label="Application menu">${menuButtons(topLevel(w.menu), "window-menu-item")}</div>` : "";
  return `<div ${attrs} role="group" aria-labelledby="sd-title-${id}"><div class="sd-titlebar" data-part="window-title-bar">${bar}</div>${menu}${content}${edges}</div>`;
}

/** The content for the mac global bar: the app name in bold, then each top-level menu. "" on windows and linux. */
function menuBarHtml(os, appName, menu) {
  if (skinOf(osOf(os)).menu !== "global") return "";
  const app = `<button type="button" class="sd-menubar-item sd-menubar-app" role="menuitem" aria-haspopup="menu" aria-expanded="false" data-part="menu-bar-item" data-item-id="app">${esc(appName)}</button>`;
  return `<div class="sd-menubar" role="menubar" aria-label="Menu bar">${app}${menuButtons(topLevel(menu), "menu-bar-item")}</div>`;
}

/** One running app in the taskbar or dock. The label is for assistive tech and tooltips; the icon is a generic tile. */
function taskbarItemHtml(w) {
  const t = esc(w.title ?? "");
  const tile = w.icon ? `<span class="sd-taskbar-icon sd-sys-icon" aria-hidden="true">${w.icon}</span>` : `<span class="sd-taskbar-icon" aria-hidden="true" style="--sd-hue:${hue(w.title)}">${glyphLetter(w.title)}</span>`;
  const app = w.appId ? ` data-app-id="${esc(w.appId)}" data-tip="${t}"` : ` data-tip="${t}"`;
  return `<button type="button" class="sd-taskbar-item" data-part="taskbar-item" data-window-id="${esc(w.id)}" data-focused="${w.focused === true}" data-minimized="${w.minimized === true}" aria-label="${t}" aria-pressed="${w.focused === true}" title="${t}"${app}>${tile}<span class="sd-taskbar-label">${t}</span></button>`;
}

/** One tray icon. Its name is the tooltip, else the title, else the id. */
function trayItemHtml(t) {
  const name = esc(t.tooltip || t.title || t.id);
  const title = t.title ? `<span class="sd-tray-title">${esc(t.title)}</span>` : "";
  return `<button type="button" class="sd-tray-item" data-part="tray-item" data-tray-id="${esc(t.id)}" aria-label="${name}" title="${name}"><span class="sd-tray-glyph" aria-hidden="true" style="--sd-hue:${hue(t.id)}">${glyphLetter(t.tooltip || t.title || t.id)}</span>${title}</button>`;
}

export const desktopChrome = { windowHtml, menuBarHtml, taskbarItemHtml, trayItemHtml };

// ---------- the stylesheet ----------

const D = '[data-part="desktop"]';
// rule("a|b", decl): each alternative is scoped under the desktop root.
const rule = (sels, decl) => `${sels.split("|").map((s) => `${D} ${s.trim()}`).join(",")}{${decl}}`;
const osRule = (os, sels, decl) => `${sels.split("|").map((s) => `${D}[data-os="${os}"] ${s.trim()}`).join(",")}{${decl}}`;
const darkRule = (os, sels, decl) => `${sels.split("|").map((s) => `${D}[data-os="${os}"][data-dark="true"] ${s.trim()}`).join(",")}{${decl}}`;
const vars = (c) => Object.entries(c).map(([k, v]) => `--sd-${k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())}:${v}`).join(";");

const WIN = '.sd-window|[data-part="window"]';
const TB = '.sd-titlebar|[data-part="window-title-bar"]';
const TT = '.sd-window-title|[data-part="window-title"]';
const WM = '.sd-window-menu|[data-part="window-menu"]';
const WC = '.sd-window-content|[data-part="window-content"]';
const WB = '.sd-window-button|[data-part="window-button"]';
const MENU = '.sd-menu|[data-part="menu"]';
const TRAYI = '.sd-tray-item|[data-part="tray-item"]';
const TASKI = '.sd-taskbar-item|[data-part="taskbar-item"]';
const DLG = '.sd-dialog|[data-part="dialog"]';
const TOAST = '.sd-toast|[data-part="toast"]';

function desktopCss() {
  const out = [];
  const add = (...r) => out.push(...r);

  // Variables: light first, dark overrides, per OS.
  for (const [os, s] of Object.entries(DESKTOP_SKINS)) {
    add(`${D}[data-os="${os}"]{${vars(s.colors.light)};--sd-font:${s.font};--sd-radius:${s.radius}px;--sd-title-h:${s.titleBar}px;--sd-top-h:${s.top}px;--sd-bottom-h:${s.bottom}px}`);
    add(`${D}[data-os="${os}"][data-dark="true"]{${vars(s.colors.dark)}}`);
  }

  // The desktop itself.
  add(`${D}{position:relative;width:1280px;height:800px;overflow:hidden;box-sizing:border-box;font:13px/1.4 var(--sd-font);color:var(--sd-fg);background:#000;user-select:none;-webkit-user-select:none;cursor:default}`);
  add(rule("*|*::before|*::after", "box-sizing:border-box"));
  add(rule("button", "font:inherit;color:inherit;margin:0"));
  add(rule("input|select", "font:inherit;color:var(--sd-fg);background:var(--sd-field);border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) / 2.5);padding:4px 8px;min-width:0;user-select:text;-webkit-user-select:text"));
  add(rule(":focus-visible", "outline:2px solid var(--sd-accent);outline-offset:1px"));
  add(rule(".sd-wallpaper", "position:absolute;inset:0;z-index:0;background:var(--sd-wallpaper);pointer-events:none"));
  add(rule('.sd-windows|[data-part="windows"]', "position:absolute;left:0;right:0;top:var(--sd-top-h);bottom:var(--sd-bottom-h);z-index:1;overflow:hidden;pointer-events:none"));

  // Windows: frame, title bar, menu, content.
  add(rule(WIN, "position:absolute;display:flex;flex-direction:column;min-width:160px;min-height:80px;background:var(--sd-bg);color:var(--sd-fg);border:1px solid var(--sd-border);border-radius:var(--sd-radius);box-shadow:var(--sd-shadow-off);pointer-events:auto"));
  add(rule('.sd-window[data-focused="true"]', "box-shadow:var(--sd-shadow)"));
  add(rule('.sd-window[data-maximized="true"]', "left:0!important;top:0!important;width:100%!important;height:100%!important;border-radius:0;border-width:0"));
  add(rule('.sd-window[data-minimized="true"]', "display:none"));
  add(rule('.sd-window[data-frameless="true"]', "border-width:0;background:transparent;box-shadow:none"));
  add(rule(TB, "flex:0 0 var(--sd-title-h);display:flex;align-items:center;min-width:0;background:var(--sd-title-off);color:var(--sd-dim);border-radius:calc(var(--sd-radius) - 1px) calc(var(--sd-radius) - 1px) 0 0;touch-action:none"));
  add(rule('.sd-window[data-focused="true"] .sd-titlebar', "background:var(--sd-title);color:var(--sd-title-fg)"));
  add(rule('.sd-window[data-maximized="true"] .sd-titlebar', "border-radius:0"));
  add(rule(TT, "flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:0 10px"));
  add(rule(".sd-window-icon", "flex:none;width:16px;height:16px;margin-left:10px;border-radius:4px;background:linear-gradient(135deg,hsl(var(--sd-hue) 70% 62%),hsl(calc(var(--sd-hue) + 40) 70% 42%));color:#fff;font-size:10px;font-weight:700;line-height:16px;text-align:center"));
  add(rule(WM, "flex:0 0 auto;display:flex;align-items:center;min-height:28px;padding:0 4px;background:var(--sd-menu-bg);border-bottom:1px solid var(--sd-border)"));
  add(rule(".sd-window-menu:empty", "display:none"));
  add(rule(WC, "position:relative;flex:1;min-height:0;overflow:hidden;background:var(--sd-bg);border-radius:0 0 calc(var(--sd-radius) - 1px) calc(var(--sd-radius) - 1px)"));
  add(rule('.sd-window[data-frameless="true"] .sd-window-content', "border-radius:var(--sd-radius)"));
  add(rule(".sd-window-content iframe", "display:block;width:100%;height:100%;border:0;background:#fff"));

  // Menu bars (the global one on mac, the in-window one elsewhere).
  add(rule(".sd-menubar", "display:flex;align-items:center;height:100%"));
  add(rule(".sd-menubar-item", "height:100%;padding:0 10px;border:0;border-radius:4px;background:transparent;color:inherit;white-space:nowrap;cursor:default"));
  add(rule(".sd-menubar-item:hover|.sd-menubar-item[aria-expanded=\"true\"]", "background:var(--sd-hover)"));
  add(rule('.sd-menubar-item[aria-disabled="true"]', "opacity:0.45"));
  add(rule(".sd-menubar-app", "font-weight:700"));
  add(rule('.sd-menu-bar|[data-part="menu-bar"]', "display:none"));

  // Resize edges.
  add(rule(".sd-resize", "position:absolute;z-index:2;background:transparent"));
  add(rule('.sd-resize[data-edge="n"]', "left:8px;right:8px;top:-3px;height:6px;cursor:ns-resize"));
  add(rule('.sd-resize[data-edge="s"]', "left:8px;right:8px;bottom:-3px;height:6px;cursor:ns-resize"));
  add(rule('.sd-resize[data-edge="e"]', "top:8px;bottom:8px;right:-3px;width:6px;cursor:ew-resize"));
  add(rule('.sd-resize[data-edge="w"]', "top:8px;bottom:8px;left:-3px;width:6px;cursor:ew-resize"));
  add(rule('.sd-resize[data-edge="ne"]', "top:-3px;right:-3px;width:12px;height:12px;cursor:nesw-resize"));
  add(rule('.sd-resize[data-edge="sw"]', "bottom:-3px;left:-3px;width:12px;height:12px;cursor:nesw-resize"));
  add(rule('.sd-resize[data-edge="nw"]', "top:-3px;left:-3px;width:12px;height:12px;cursor:nwse-resize"));
  add(rule('.sd-resize[data-edge="se"]', "bottom:-3px;right:-3px;width:12px;height:12px;cursor:nwse-resize"));
  add(rule('.sd-window[data-maximized="true"] .sd-resize|.sd-window[data-minimized="true"] .sd-resize', "display:none"));

  // Window buttons: shared parts, then each OS.
  add(rule(".sd-window-buttons", "display:flex;align-items:center;flex:none;align-self:stretch"));
  add(rule(WB, "position:relative;flex:none;padding:0;border:0;background:transparent;color:var(--sd-title-fg);cursor:default"));
  add(rule('.sd-window[data-focused="false"] .sd-window-button', "color:var(--sd-dim)"));
  add(rule(".sd-window-button::before|.sd-window-button::after", "content:'';position:absolute;left:50%;top:50%;box-sizing:border-box"));
  add(rule('.sd-window-button[data-action="minimize"]::before', "width:10px;height:1px;background:currentColor;transform:translate(-50%,-50%)"));
  add(rule('.sd-window-button[data-action="maximize"]::before', "width:9px;height:9px;border:1px solid currentColor;transform:translate(-50%,-50%)"));
  add(rule('.sd-window[data-maximized="true"] .sd-window-button[data-action="maximize"]::before', "width:8px;height:8px;transform:translate(-65%,-35%)"));
  add(rule('.sd-window[data-maximized="true"] .sd-window-button[data-action="maximize"]::after', "width:8px;height:8px;border:1px solid currentColor;transform:translate(-35%,-65%)"));
  add(rule('.sd-window-button[data-action="close"]::before|.sd-window-button[data-action="close"]::after', "width:12px;height:1px;background:currentColor"));
  add(rule('.sd-window-button[data-action="close"]::before', "transform:translate(-50%,-50%) rotate(45deg)"));
  add(rule('.sd-window-button[data-action="close"]::after', "transform:translate(-50%,-50%) rotate(-45deg)"));

  // Windows skin: flat rectangular buttons on the right, icon and title on the left.
  add(osRule("windows", ".sd-window-button", "width:46px;height:100%"));
  add(osRule("windows", ".sd-window-button:hover", "background:var(--sd-hover)"));
  add(osRule("windows", '.sd-window-button[data-action="close"]:hover', "background:#c42b1c;color:#fff"));
  add(osRule("windows", ".sd-window", "border-radius:8px"));

  // macOS skin: round coloured buttons on the left, centred title, no in-window menu.
  add(osRule("mac", ".sd-window-icon", "display:none"));
  add(osRule("mac", ".sd-window-buttons", "gap:8px;padding:0 0 0 12px"));
  add(osRule("mac", ".sd-window-title", "text-align:center;padding-right:76px;font-weight:600"));
  add(osRule("mac", ".sd-window-button", "width:12px;height:12px;border-radius:50%;background:var(--sd-btn-off)"));
  add(osRule("mac", ".sd-window-button::before|.sd-window-button::after", "display:none"));
  add(osRule("mac", '.sd-window[data-focused="true"] .sd-window-button[data-action="close"]', "background:#e0524a"));
  add(osRule("mac", '.sd-window[data-focused="true"] .sd-window-button[data-action="minimize"]', "background:#e2a931"));
  add(osRule("mac", '.sd-window[data-focused="true"] .sd-window-button[data-action="maximize"]', "background:#3cb44b"));

  // Linux skin: tall header bar, round buttons on the right, centred bold title.
  add(osRule("linux", ".sd-window-icon", "display:none"));
  add(osRule("linux", ".sd-window-buttons", "gap:6px;padding:0 10px 0 0"));
  add(osRule("linux", ".sd-window-title", "text-align:center;font-weight:700;padding-left:96px"));
  add(osRule("linux", ".sd-window-button", "width:26px;height:26px;border-radius:50%;background:var(--sd-hover)"));
  add(osRule("linux", ".sd-window-button:hover", "background:var(--sd-btn-off)"));
  add(osRule("linux", '.sd-window-button[data-action="close"]:hover', "background:#d4483f;color:#fff"));

  // Menus and submenus.
  add(rule(MENU, "position:absolute;z-index:20;min-width:200px;padding:4px;background:var(--sd-menu-bg);color:var(--sd-fg);border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) - 2px);box-shadow:var(--sd-shadow);pointer-events:auto"));
  add(rule(".sd-menu-item", "position:relative;display:flex;align-items:center;gap:8px;width:100%;padding:5px 10px 5px 26px;border:0;border-radius:calc(var(--sd-radius) / 2.5);background:transparent;color:inherit;text-align:left;white-space:nowrap;cursor:default"));
  add(rule(".sd-menu-item:hover|.sd-menu-item:focus-visible|.sd-menu-item[aria-expanded=\"true\"]", "background:var(--sd-menu-hover);color:var(--sd-menu-hover-fg);outline:0"));
  add(rule('.sd-menu-item[aria-disabled="true"]', "opacity:0.45;pointer-events:none"));
  add(rule(".sd-menu-accel", "margin-left:auto;padding-left:28px;color:var(--sd-dim)"));
  add(rule(".sd-menu-item:hover .sd-menu-accel|.sd-menu-item:focus-visible .sd-menu-accel", "color:inherit;opacity:0.8"));
  add(rule('.sd-menu-item[aria-checked="true"]::before', "content:'\\2713';position:absolute;left:8px"));
  add(rule('.sd-menu-item[role="menuitemradio"][aria-checked="true"]::before', "content:'\\25CF';font-size:8px;left:10px"));
  add(rule('.sd-menu-item[aria-haspopup="menu"]::after', "content:'\\25B8';margin-left:auto;padding-left:16px"));
  add(rule(".sd-menu-item > .sd-menu|.sd-menu .sd-menu", "left:100%;top:-5px"));
  add(rule(".sd-menu-sep", "display:block;height:1px;margin:4px 6px;border:0;background:var(--sd-border)"));

  // Overlay: dialogs, menus, toasts.
  add(rule('.sd-overlay|[data-part="overlay"]', "position:absolute;inset:0;z-index:10;pointer-events:none"));
  add(rule('.sd-overlay > *|[data-part="overlay"] > *', "pointer-events:auto"));
  add(rule(".sd-toasts", "position:absolute;display:flex;flex-direction:column;gap:8px;pointer-events:none"));
  add(rule(".sd-toasts > *", "pointer-events:auto"));
  add(osRule("windows", ".sd-toasts", "right:12px;bottom:60px;align-items:flex-end;flex-direction:column-reverse"));
  add(osRule("mac", ".sd-toasts", "right:12px;top:34px;align-items:flex-end"));
  add(osRule("linux", ".sd-toasts", "left:50%;top:38px;transform:translateX(-50%);align-items:center"));

  // Dialogs: message box, open and save.
  add(rule(DLG, "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;gap:12px;min-width:340px;max-width:620px;padding:16px;background:var(--sd-bg);color:var(--sd-fg);border:1px solid var(--sd-border);border-radius:var(--sd-radius);box-shadow:var(--sd-shadow),0 0 0 2400px var(--sd-scrim);z-index:1"));
  add(rule(".sd-dialog-title", "grid-area:title;margin:0;font-size:14px;font-weight:600"));
  add(rule(".sd-dialog-buttons", "grid-area:buttons;display:flex;justify-content:flex-end;gap:8px"));
  add(rule('.sd-dialog[data-kind="message"]', "grid-template-columns:44px 1fr;grid-template-areas:'title title' 'icon text' 'buttons buttons'"));
  add(rule(".sd-dialog-icon", "grid-area:icon;display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:50%;background:var(--sd-accent);color:var(--sd-accent-fg);font-weight:700;font-size:20px"));
  add(rule('.sd-dialog-icon[data-type="none"]', "display:none"));
  add(rule('.sd-dialog-icon[data-type="info"]::before', "content:'i'"));
  add(rule('.sd-dialog-icon[data-type="question"]::before', "content:'?'"));
  add(rule('.sd-dialog-icon[data-type="warning"]', "background:#e0a100;color:#1b1b1b;border-radius:6px;clip-path:polygon(50% 0,100% 100%,0 100%);padding-top:10px"));
  add(rule('.sd-dialog-icon[data-type="warning"]::before', "content:'!';font-size:16px"));
  add(rule('.sd-dialog-icon[data-type="error"]', "background:#d13438;color:#fff"));
  add(rule('.sd-dialog-icon[data-type="error"]::before', "content:'\\00D7'"));
  add(rule(".sd-dialog-text", "grid-area:text;min-width:0;overflow-wrap:anywhere"));
  add(rule(".sd-dialog-detail", "display:block;margin-top:4px;color:var(--sd-dim)"));
  add(rule('.sd-dialog[data-kind="open"]|.sd-dialog[data-kind="save"]', "grid-template-columns:150px 1fr 170px;grid-template-rows:auto auto 260px auto auto;grid-template-areas:'title title title' 'path path path' 'places list list' 'fname fname filter' 'buttons buttons buttons';width:640px;max-width:none"));
  add(rule(".sd-dialog-path", "grid-area:path;width:100%"));
  add(rule(".sd-dialog-places", "grid-area:places;display:flex;flex-direction:column;gap:2px;padding:6px;overflow:auto;background:var(--sd-side);border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) / 2)"));
  add(rule(".sd-dialog-place", "padding:5px 8px;border:0;border-radius:calc(var(--sd-radius) / 2.5);background:transparent;color:inherit;text-align:left;cursor:default"));
  add(rule(".sd-dialog-place:hover", "background:var(--sd-hover)"));
  add(rule('.sd-dialog-place[aria-current="true"]', "background:var(--sd-accent);color:var(--sd-accent-fg)"));
  add(rule(".sd-file-list", "grid-area:list;display:flex;flex-direction:column;overflow:auto;margin:0;padding:2px;list-style:none;background:var(--sd-field);border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) / 2)"));
  add(rule(".sd-file-row", "display:flex;align-items:center;gap:8px;width:100%;padding:4px 8px;border:0;border-radius:calc(var(--sd-radius) / 3);background:transparent;color:inherit;text-align:left;white-space:nowrap;cursor:default"));
  add(rule(".sd-file-row::before", "content:'';flex:none;width:12px;height:15px;border:1px solid var(--sd-dim);border-radius:2px;background:var(--sd-bg)"));
  add(rule('.sd-file-row[data-directory="true"]::before', "width:16px;height:12px;border:0;border-radius:3px;background:linear-gradient(180deg,#f0b84a,#d99a22)"));
  add(rule(".sd-file-row:hover", "background:var(--sd-hover)"));
  add(rule('.sd-file-row[aria-selected="true"]|.sd-file-row[data-selected="true"]', "background:var(--sd-accent);color:var(--sd-accent-fg)"));
  add(rule(".sd-dialog-filename", "grid-area:fname;width:100%"));
  add(rule(".sd-dialog-filter", "grid-area:filter;width:100%"));

  // Buttons and the usual button order for each OS.
  add(rule(".sd-button", "min-width:76px;padding:5px 16px;border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) / 2);background:var(--sd-btn);color:var(--sd-fg);cursor:default"));
  add(rule(".sd-button:hover", "background:var(--sd-hover)"));
  add(rule(".sd-button:disabled|.sd-button[aria-disabled=\"true\"]", "opacity:0.5"));
  add(rule(".sd-button-primary", "background:var(--sd-accent);border-color:var(--sd-accent);color:var(--sd-accent-fg)"));
  add(rule(".sd-button-primary:hover", "background:var(--sd-accent);filter:brightness(1.1)"));
  add(osRule("windows", ".sd-dialog-buttons .sd-button-primary", "order:-1"));
  add(osRule("mac", ".sd-dialog-buttons .sd-button-primary", "order:1"));
  add(osRule("linux", ".sd-dialog-buttons .sd-button-primary", "order:1"));
  add(osRule("mac", ".sd-dialog-title", "text-align:center"));
  add(osRule("mac", ".sd-dialog-buttons", "gap:10px"));
  add(osRule("linux", ".sd-dialog-title", "text-align:center;font-weight:700"));

  // Toasts.
  add(rule(TOAST, "width:320px;padding:12px 14px;background:var(--sd-menu-bg);color:var(--sd-fg);border:1px solid var(--sd-border);border-radius:var(--sd-radius);box-shadow:var(--sd-shadow)"));
  add(rule(".sd-toast-title", "display:block;font-weight:600"));
  add(rule(".sd-toast-body", "display:block;margin-top:2px;color:var(--sd-dim)"));
  add(osRule("windows", '.sd-overlay > .sd-toast|[data-part="overlay"] > [data-part="toast"]', "position:absolute;right:12px;bottom:60px"));
  add(osRule("mac", '.sd-overlay > .sd-toast|[data-part="overlay"] > [data-part="toast"]', "position:absolute;right:12px;top:34px"));
  add(osRule("linux", '.sd-overlay > .sd-toast|[data-part="overlay"] > [data-part="toast"]', "position:absolute;left:50%;top:38px;transform:translateX(-50%)"));

  // Taskbar, dock, panel, tray, clock, start button.
  add(rule(".sd-bar", "position:absolute;z-index:3;display:flex;align-items:center;color:var(--sd-bar-fg)"));
  add(rule(".sd-panel", "position:absolute;z-index:4;display:flex;align-items:center;color:var(--sd-bar-fg)"));
  add(rule('.sd-taskbar|[data-part="taskbar"]|[data-part="dock"]', "display:flex;align-items:center;gap:4px;min-width:0"));
  add(rule(TASKI, "position:relative;display:flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:calc(var(--sd-radius) / 1.5);background:transparent;color:inherit;cursor:default"));
  add(rule(".sd-taskbar-item:hover", "background:rgba(128,128,128,0.25)"));
  add(rule('.sd-taskbar-item[data-minimized="true"]', "opacity:0.6"));
  add(rule(".sd-taskbar-icon|.sd-tray-glyph", "display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,hsl(var(--sd-hue) 70% 62%),hsl(calc(var(--sd-hue) + 40) 70% 42%));color:#fff;font-weight:700"));
  add(rule(".sd-taskbar-label", "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap"));
  add(rule(".sd-taskbar-item::after", "content:'';position:absolute;background:var(--sd-bar-fg);opacity:0.55"));
  add(rule('.sd-taskbar-item[data-focused="true"]::after', "opacity:1;background:var(--sd-accent)"));
  add(rule('.sd-tray|[data-part="tray"]', "display:flex;align-items:center;gap:2px"));
  add(rule(TRAYI, "display:flex;align-items:center;gap:6px;height:100%;padding:0 6px;border:0;border-radius:4px;background:transparent;color:inherit;cursor:default"));
  add(rule(".sd-tray-item:hover", "background:rgba(128,128,128,0.28)"));
  add(rule(".sd-tray-glyph", "width:16px;height:16px;border-radius:50%;font-size:10px"));
  add(rule(".sd-tray-title", "font-size:12px"));
  add(rule('.sd-clock|[data-part="clock"]', "display:flex;white-space:nowrap;color:var(--sd-bar-fg)"));
  add(rule(".sd-start", "position:absolute;z-index:5;display:flex;align-items:center;gap:8px;padding:0;border:0;background:transparent;color:var(--sd-bar-fg);cursor:default"));
  add(rule(".sd-start:hover", "background:rgba(128,128,128,0.28)"));
  add(rule(".sd-start-glyph", "display:block"));

  // The bars, panels and flyouts of each OS live in sysCss() below.
  add(sysCss());

  // Dark-mode touches that vars alone do not cover.
  for (const os of Object.keys(DESKTOP_SKINS)) add(darkRule(os, ".sd-window-content iframe", "background:var(--sd-bg)"));
  return out.join("\n");
}

// ---------- the system layer: shell surfaces and the shared look of the system apps ----------

export const WALLPAPER_IDS = ["default", "aurora", "dunes", "midnight", "meadow", "peaks", "bloom", "paper"];

// Own artwork, plain CSS. Keys are the ids the settings store uses.
const WALLPAPER_CSS = {
  aurora: "radial-gradient(60% 45% at 18% 18%,rgba(90,255,200,.55),transparent 70%),radial-gradient(50% 50% at 82% 28%,rgba(150,95,255,.6),transparent 70%),radial-gradient(80% 50% at 50% 105%,rgba(30,130,210,.75),transparent 70%),linear-gradient(180deg,#0b1b2e,#123055)",
  dunes: "radial-gradient(120% 60% at 18% 112%,#c98a4b 0 46%,transparent 47%),radial-gradient(120% 55% at 92% 122%,#e0a868 0 50%,transparent 51%),radial-gradient(100% 60% at 52% 128%,#a96a3a 0 46%,transparent 47%),radial-gradient(40% 40% at 78% 22%,rgba(255,244,214,.9),transparent 62%),linear-gradient(180deg,#f6d9a8,#f1b777 58%,#e49a5a)",
  midnight: "radial-gradient(1.6px 1.6px at 12% 22%,#fff,transparent 60%),radial-gradient(1.2px 1.2px at 28% 64%,#cfe3ff,transparent 60%),radial-gradient(1.8px 1.8px at 44% 18%,#fff,transparent 60%),radial-gradient(1.2px 1.2px at 58% 48%,#fff,transparent 60%),radial-gradient(1.6px 1.6px at 71% 27%,#ffe9c7,transparent 60%),radial-gradient(1.2px 1.2px at 83% 70%,#fff,transparent 60%),radial-gradient(1.4px 1.4px at 92% 14%,#cfe3ff,transparent 60%),radial-gradient(1.2px 1.2px at 8% 82%,#fff,transparent 60%),radial-gradient(70% 55% at 50% 118%,rgba(80,70,200,.55),transparent 70%),linear-gradient(180deg,#04060f,#121a3c)",
  meadow: "radial-gradient(130% 55% at 14% 116%,#2f7d3a 0 50%,transparent 51%),radial-gradient(120% 50% at 88% 122%,#3f9a4a 0 50%,transparent 51%),radial-gradient(70% 50% at 100% 112%,#58b15a 0 45%,transparent 46%),radial-gradient(32% 32% at 74% 20%,rgba(255,247,205,.95),rgba(255,247,205,0) 70%),linear-gradient(180deg,#8fd0f0,#cfeec8 72%)",
  peaks: "linear-gradient(180deg,#f2b27a 0,#f8d9b0 46%,#ffeed3 62%)",
  bloom: "radial-gradient(42% 52% at 24% 34%,rgba(255,110,165,.85),transparent 70%),radial-gradient(46% 56% at 76% 66%,rgba(255,190,90,.85),transparent 70%),radial-gradient(36% 42% at 62% 18%,rgba(170,120,255,.7),transparent 70%),linear-gradient(135deg,#ff9fb8,#ffc58a)",
  paper: "repeating-linear-gradient(0deg,rgba(0,0,0,.018) 0 1px,transparent 1px 3px),linear-gradient(180deg,#f6f4ef,#e7e3d9)",
};

function sysCss() {
  const T = { "@win-dark": `${D}[data-os="windows"][data-dark="true"] `, "@mac-dark": `${D}[data-os="mac"][data-dark="true"] `, "@lin-dark": `${D}[data-os="linux"][data-dark="true"] `, "@win": `${D}[data-os="windows"] `, "@mac": `${D}[data-os="mac"] `, "@lin": `${D}[data-os="linux"] `, "@dark": `${D}[data-dark="true"] `, "@all": `${D} `, "@root": D };
  // Each rule line is "selectors { declarations }". A selector list can use the @tokens above on every item.
  const out = [];
  for (const line of SYS_RULES.split(String.fromCharCode(10))) {
    const t = line.trim();
    if (!t || t.startsWith("/*")) continue;
    out.push(t.replace(/@(win-dark|mac-dark|lin-dark|win|mac|lin|dark|all) |@root/g, (m) => T[m.trimEnd()] ?? m));
  }
  const walls = Object.entries(WALLPAPER_CSS).map(([id, bg]) => `${D}[data-wallpaper="${id}"] .sd-wallpaper{background:${bg}}`);
  const extra = [
    `${D}[data-wallpaper="peaks"] .sd-wallpaper::before{content:'';position:absolute;left:0;right:0;bottom:0;height:62%;background:linear-gradient(180deg,#7e6f9a,#3c3f6e);clip-path:polygon(0 100%,0 58%,12% 30%,22% 52%,36% 14%,52% 56%,66% 28%,80% 54%,92% 38%,100% 52%,100% 100%)}`,
    `${D}[data-wallpaper="peaks"] .sd-wallpaper::after{content:'';position:absolute;left:0;right:0;bottom:0;height:40%;background:linear-gradient(180deg,#34406e,#1a2142);clip-path:polygon(0 100%,0 66%,18% 44%,30% 64%,48% 36%,64% 66%,78% 48%,90% 62%,100% 50%,100% 100%)}`,
    `${D}[data-dark="true"][data-wallpaper]:not([data-wallpaper="default"]) .sd-wallpaper{filter:brightness(.66) saturate(1.05)}`,
  ];
  return [...out, ...walls, ...extra].join("\n");
}

const SYS_RULES = `
@all {--sd-screen-dim:0}
@all .sd-sys-icons, @all [data-part="sys-icons"] {position:absolute;left:0;right:0;top:var(--sd-top-h);bottom:var(--sd-bottom-h);z-index:1;pointer-events:none;display:grid;grid-auto-flow:column;grid-template-rows:repeat(auto-fill,96px);grid-auto-columns:88px;justify-content:start;align-content:start;padding:12px 8px}
@mac .sd-sys-icons, @lin .sd-sys-icons {direction:rtl;justify-content:start}
@all .sd-sys-icons > * {direction:ltr}
@all [data-part="sys-full"] {position:absolute;left:0;right:0;top:0;bottom:0;z-index:2;pointer-events:none}
@all [data-part="sys-full"] > * {pointer-events:auto}
@all [data-part="sys-flyouts"] {position:absolute;left:0;right:0;top:0;bottom:0;z-index:8;pointer-events:none}
@all [data-part="sys-flyouts"] > * {pointer-events:auto}
@all [data-part="sys-lock"] {position:absolute;left:0;right:0;top:0;bottom:0;z-index:30;pointer-events:none}
@all [data-part="sys-lock"] > * {pointer-events:auto}
@all [data-part="sys-screen"] {position:absolute;left:0;right:0;top:0;bottom:0;z-index:40;pointer-events:none;background:rgba(0,0,0,var(--sd-screen-dim))}
@root[data-night-light="true"] [data-part="sys-screen"] {box-shadow:inset 0 0 0 9999px rgba(255,150,40,.13)}
@all *, @all *::before, @all *::after {scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.45) transparent}

@all .sd-sys-ico svg, @all .sd-sys-icon svg {display:block}
@root[data-focus="true"] .sd-toast {display:none}
@root[data-flyout] .sd-toasts, @root[data-overview] .sd-toasts {visibility:hidden}
@root[data-overview] .sd-windows {visibility:hidden}
@all .sd-toast {position:relative;padding:0;background:var(--sd-flyout);border-color:var(--sd-hair);backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5);animation:sd-sys-pop .16s ease-out;overflow:hidden}
@all .sd-toast-main {display:flex;flex-direction:column;gap:2px;width:100%;padding:12px 38px 12px 14px;border:0;border-radius:inherit;background:transparent;color:inherit;text-align:left;cursor:default}
@all .sd-toast-main:hover {background:var(--sd-tile-hover)}
@all .sd-toast-title {font-weight:600}
@all .sd-toast-body {color:var(--sd-dim);overflow-wrap:anywhere}
@all .sd-toast-close {position:absolute;top:8px;right:8px;display:flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:4px;background:transparent;color:var(--sd-dim);font-size:17px;line-height:1;cursor:default}
@all .sd-toast-close:hover {background:var(--sd-hover);color:var(--sd-fg)}
@lin .sd-toast {--sd-fg:#f2f2f2;--sd-dim:#b4b4ba;--sd-hover:rgba(255,255,255,.12);--sd-tile-hover:rgba(255,255,255,.12);color:#f2f2f2;border-radius:18px}

/* desktop icons */
@all .sd-sys-dicon {width:84px;height:92px;margin:2px;padding:6px 4px;display:flex;flex-direction:column;align-items:center;gap:4px;border:1px solid transparent;border-radius:6px;background:transparent;color:#fff;pointer-events:auto;cursor:default;text-shadow:0 1px 3px rgba(0,0,0,.6)}
@all .sd-sys-dicon-ico {display:flex;width:44px;height:44px;align-items:center;justify-content:center;filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))}
@all .sd-sys-dicon-ico svg {width:36px;height:36px}
@all .sd-sys-dicon-label {max-width:80px;font-size:12px;line-height:1.25;text-align:center;overflow-wrap:anywhere}
@all .sd-sys-dicon:hover {background:rgba(255,255,255,.14)}
@all .sd-sys-dicon[aria-selected="true"] {background:rgba(255,255,255,.22);border-color:rgba(255,255,255,.35)}
@mac .sd-sys-dicon[aria-selected="true"] .sd-sys-dicon-label {background:var(--sd-accent);border-radius:4px;padding:0 5px;text-shadow:none}

/* app icon tiles: colour per app through --sd-ic1/--sd-ic2 */
@all .sd-sys-icon, @all .sd-sys-app-ico {background:none;color:inherit;filter:drop-shadow(0 1px 2px rgba(0,0,0,.3))}
@all .sd-sys-icon svg, @all .sd-sys-app-ico svg {width:100%;height:100%}
@all .sd-sys-win-icon {background:none;display:flex;align-items:center;justify-content:center;color:currentColor;border-radius:0}
@all .sd-sys-win-icon svg {width:16px;height:16px}
@all .sd-sys-pinned::after, @all [data-part="launchpad-button"]::after, @all .sd-sys-dock-trash::after, @all .sd-sys-show-apps::after {display:none}
@all [data-part="launchpad-button"] .sd-sys-icon, @all .sd-sys-show-apps .sd-sys-icon {background:linear-gradient(150deg,#f1f3f8,#b8bfd0);color:#3a4252;filter:none;box-shadow:inset 0 0 0 1px rgba(255,255,255,.4),0 1px 2px rgba(0,0,0,.25)}
@all [data-part="launchpad-button"] .sd-sys-icon svg, @all .sd-sys-show-apps .sd-sys-icon svg, @all .sd-sys-dock-trash .sd-sys-icon svg {width:62%;height:62%}
@all .sd-sys-dock-trash .sd-sys-icon {background:linear-gradient(150deg,#e1e5ee,#9aa3b5);color:#323847;filter:none;box-shadow:inset 0 0 0 1px rgba(255,255,255,.4),0 1px 2px rgba(0,0,0,.25)}

/* generic flyout */
@all .sd-sys-flyout {position:absolute;display:flex;flex-direction:column;color:var(--sd-fg);background:var(--sd-flyout);border:1px solid var(--sd-hair);border-radius:12px;box-shadow:var(--sd-shadow);backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5);animation:sd-sys-pop .14s ease-out;overflow:hidden}
@supports not (backdrop-filter:blur(1px)) {
@all .sd-sys-flyout {background:var(--sd-menu-bg)}
}
@keyframes sd-sys-pop {from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes sd-sys-fade {from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce) {
@all .sd-sys-flyout, @all .sd-sys-overview, @all .sd-sys-launchpad {animation:none}
}
@all .sd-sys-h {margin:0;font-size:13px;font-weight:600;color:var(--sd-fg)}
@all .sd-sys-empty {margin:0;padding:18px 12px;text-align:center;color:var(--sd-dim)}
@all .sd-sys-link {border:0;background:transparent;color:var(--sd-accent);padding:4px 6px;border-radius:4px;cursor:default;font-size:12px}
@all .sd-sys-link:hover:not(:disabled) {background:var(--sd-tile-hover)}
@all .sd-sys-link:disabled {color:var(--sd-dim);opacity:.6}
@all .sd-sys-avatar {display:inline-flex;width:28px;height:28px;border-radius:50%;align-items:center;justify-content:center;background:var(--sd-accent);color:var(--sd-accent-fg);font-weight:600;font-size:13px;flex:none}
@all .sd-sys-icon-btn {display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:0;border-radius:6px;background:transparent;color:inherit;cursor:default;flex:none}
@all .sd-sys-icon-btn:hover {background:var(--sd-tile-hover)}
@all .sd-sys-icon-btn[aria-pressed="true"] {color:var(--sd-accent)}
@all .sd-sys-menu {display:flex;flex-direction:column;padding:4px;gap:1px;background:var(--sd-menu-bg);border:1px solid var(--sd-border);border-radius:8px;box-shadow:var(--sd-shadow);min-width:168px;position:absolute;right:16px;bottom:56px;z-index:2}
@all .sd-sys-menu-item {display:flex;align-items:center;gap:10px;padding:7px 10px;border:0;border-radius:5px;background:transparent;color:inherit;text-align:left;cursor:default}
@all .sd-sys-menu-item:hover, @all .sd-sys-menu-item:focus-visible {background:var(--sd-menu-hover);color:var(--sd-menu-hover-fg);outline:0}

/* tiles (quick settings, control centre, system menu) */
@all .sd-sys-tile {display:flex;align-items:center;gap:10px;min-width:0;padding:8px 10px;border:1px solid var(--sd-hair);border-radius:8px;background:var(--sd-tile);color:var(--sd-fg);text-align:left;cursor:default}
@all .sd-sys-tile:hover {background:var(--sd-tile-hover)}
@all .sd-sys-tile:active, @all .sd-sys-icon-btn:active, @all .sd-sys-app-tile:active, @all .sd-sys-app-row:active, @all .sd-sys-day:active, @all .sd-sys-notif-main:active {transform:scale(.97)}
@all .sd-sys-tile[aria-pressed="true"]:hover {filter:brightness(1.08)}
@all .sd-sys-tile, @all .sd-sys-icon-btn, @all .sd-sys-app-tile, @all .sd-sys-app-row, @all .sd-sys-day {transition:background-color .12s,transform .1s,filter .12s}
@all .sd-sys-tile-ico {display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px}
@all .sd-sys-tile-text {display:flex;flex-direction:column;min-width:0;line-height:1.25}
@all .sd-sys-tile-label {font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@all .sd-sys-tile-sub {font-size:11px;color:var(--sd-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@all .sd-sys-tile[aria-pressed="true"] {background:var(--sd-accent);border-color:var(--sd-accent);color:var(--sd-accent-fg)}
@all .sd-sys-tile[aria-pressed="true"] .sd-sys-tile-sub {color:inherit;opacity:.8}
@all .sd-sys-slider-row {display:flex;align-items:center;gap:12px;height:36px}
@all .sd-sys-slider-ico {display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center;flex:none}
@all .sd-sys-slider {-webkit-appearance:none;appearance:none;flex:1;min-width:0;height:20px;margin:0;padding:0;border:0;background:transparent;cursor:default}
@all .sd-sys-slider::-webkit-slider-runnable-track {height:4px;border-radius:2px;background:linear-gradient(to right,var(--sd-accent) var(--val,50%),rgba(128,128,128,.4) var(--val,50%))}
@all .sd-sys-slider::-webkit-slider-thumb {-webkit-appearance:none;width:16px;height:16px;margin-top:-6px;border-radius:50%;background:#fff;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.28),0 1px 3px rgba(0,0,0,.35)}
@all .sd-sys-slider::-moz-range-track {height:4px;border-radius:2px;background:rgba(128,128,128,.4)}
@all .sd-sys-slider::-moz-range-progress {height:4px;border-radius:2px;background:var(--sd-accent)}
@all .sd-sys-slider::-moz-range-thumb {width:16px;height:16px;border-radius:50%;background:#fff;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.28)}
@all .sd-sys-slider:focus-visible {outline:2px solid var(--sd-accent);outline-offset:2px;border-radius:4px}
@all .sd-sys-battery {display:flex;align-items:center;gap:8px}
@all .sd-sys-battery-ico {display:inline-flex}
@all .sd-sys-qs-foot {display:flex;align-items:center;justify-content:space-between;padding:10px 16px;border-top:1px solid var(--sd-hair);background:var(--sd-foot)}

/* calendar and notifications */
@all .sd-sys-cal {display:flex;flex-direction:column;gap:4px}
@all .sd-sys-cal-today {font-size:14px;font-weight:600;padding:2px 4px 6px}
@all .sd-sys-cal-head {display:flex;align-items:center;justify-content:space-between;padding:0 0 2px 4px}
@all .sd-sys-cal-title {font-weight:600}
@all .sd-sys-cal-nav {display:flex;gap:2px}
@all .sd-sys-cal-nav .sd-sys-icon-btn {width:28px;height:28px}
@all .sd-sys-cal-dow, @all .sd-sys-cal-grid {display:grid;grid-template-columns:repeat(7,1fr);justify-items:center}
@all .sd-sys-cal-dow {color:var(--sd-dim);font-size:11px;padding:4px 0}
@all .sd-sys-cal-dow span {width:36px;text-align:center}
@all .sd-sys-day {width:36px;height:34px;display:flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:50%;background:transparent;color:var(--sd-fg);font-variant-numeric:tabular-nums;cursor:default}
@all .sd-sys-day[data-in-month="false"] {color:var(--sd-dim);opacity:.7}
@all .sd-sys-day:hover {background:var(--sd-tile-hover)}
@all .sd-sys-day[aria-selected="true"] {box-shadow:inset 0 0 0 1.5px var(--sd-accent)}
@all .sd-sys-day[data-today="true"] {background:var(--sd-accent);color:var(--sd-accent-fg);font-weight:600}
@all .sd-sys-notifs {display:flex;flex-direction:column;gap:8px;min-height:0}
@all .sd-sys-notifs-head {display:flex;align-items:center;justify-content:space-between}
@all .sd-sys-notif-list {list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;overflow:auto;min-height:0}
@all .sd-sys-notif {position:relative;display:flex;align-items:flex-start;border:1px solid var(--sd-hair);border-radius:8px;background:var(--sd-tile)}
@all .sd-sys-notif-main {flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;padding:9px 34px 9px 12px;border:0;background:transparent;color:inherit;text-align:left;cursor:default;border-radius:8px}
@all .sd-sys-notif-main:hover {background:var(--sd-tile-hover)}
@all .sd-sys-notif-title {font-weight:600}
@all .sd-sys-notif-body {color:var(--sd-dim);overflow-wrap:anywhere}
@all .sd-sys-notif-time {color:var(--sd-dim);font-size:11px;margin-top:2px}
@all .sd-sys-notif-x {position:absolute;right:4px;top:4px;width:24px;height:24px}

/* app grid tiles */
@all .sd-sys-app-tile {display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px 8px;border:0;border-radius:8px;background:transparent;color:inherit;cursor:default;min-width:0}
@all .sd-sys-app-tile:hover, @all .sd-sys-app-tile[data-selected="true"] {background:var(--sd-tile-hover)}
@all .sd-sys-app-ico {display:flex;align-items:center;justify-content:center;width:40px;height:40px;flex:none}
@all .sd-sys-app-name {max-width:100%;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@all .sd-sys-app-row {display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:6px 10px;border:0;border-radius:6px;background:transparent;color:inherit;text-align:left;cursor:default}
@all .sd-sys-app-row:hover, @all .sd-sys-app-row[data-selected="true"] {background:var(--sd-tile-hover)}
@all .sd-sys-app-row .sd-sys-app-ico {width:32px;height:32px}
@all .sd-sys-app-kind {color:var(--sd-dim);font-size:11px}
@all .sd-sys-rec-text {display:flex;flex-direction:column;min-width:0;line-height:1.25}

/* lock and power */
@all .sd-sys-lock {position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#fff;background:#000;animation:sd-sys-fade .2s ease-out}
@all .sd-sys-lock[data-mode="lock"] {background:linear-gradient(rgba(10,12,20,.55),rgba(10,12,20,.55)),var(--sd-wallpaper);backdrop-filter:blur(24px)}
@all .sd-sys-lock-clock {font-size:88px;font-weight:300;line-height:1;font-variant-numeric:tabular-nums}
@all .sd-sys-lock-date {font-size:18px;margin-bottom:28px}
@all .sd-sys-lock-user {display:flex;align-items:center;gap:10px;font-size:15px}
@all .sd-sys-lock-note {color:rgba(255,255,255,.7)}
@all .sd-sys-spinner {width:32px;height:32px;border-radius:50%;border:3px solid rgba(255,255,255,.25);border-top-color:#fff;animation:sd-sys-spin .9s linear infinite}
@keyframes sd-sys-spin {to{transform:rotate(360deg)}}

/* ---------------- Windows ---------------- */
@win .sd-bar {left:0;right:0;bottom:0;transform:none;height:48px;padding:0;justify-content:center;gap:4px;background:var(--sd-bar-bg);border:0;border-top:1px solid var(--sd-hair);border-radius:0;backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5)}
@win .sd-start {position:static;flex:none;width:40px;height:40px;border-radius:6px;color:var(--sd-accent);justify-content:center}
@win .sd-start:hover, @win .sd-sys-search:hover, @win .sd-taskbar-item:hover, @win .sd-sys-tray-btn:hover, @win .sd-clock:hover, @win .sd-start[aria-expanded="true"] {background:var(--sd-tile-hover)}
@win .sd-start-label {display:none}
@win .sd-start-glyph {display:none}
@win .sd-sys-start-glyph {display:flex}
@win .sd-sys-search {display:flex;align-items:center;gap:8px;flex:none;width:168px;height:32px;margin:0 4px 0 2px;padding:0 12px;border:1px solid var(--sd-hair);border-radius:16px;background:var(--sd-tile);color:var(--sd-dim);cursor:default}
@win .sd-taskbar {gap:4px}
@win .sd-taskbar-item {width:40px;height:40px;border-radius:6px}
@win .sd-taskbar-icon {width:24px;height:24px;border-radius:6px}
@win .sd-taskbar-item::after {bottom:2px;left:50%;width:6px;height:3px;border-radius:2px;transform:translateX(-50%);background:var(--sd-dim);opacity:1}
@win .sd-taskbar-item[data-focused="true"]::after {width:16px;background:var(--sd-accent)}
@win .sd-taskbar-item[data-minimized="true"] {opacity:1}
@win .sd-panel {right:0;bottom:0;height:48px;padding:0;gap:0;color:var(--sd-bar-fg)}
@win .sd-tray {margin:0}
@win .sd-tray-item {height:32px;padding:0 6px}
@win .sd-sys-tray-btn {display:flex;align-items:center;justify-content:center;gap:12px;height:36px;min-width:32px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--sd-bar-fg);cursor:default}
@win .sd-sys-cluster {gap:12px;padding:0 12px}
@win .sd-sys-st {display:flex}
@win .sd-clock {order:3;height:40px;padding:0 8px;border:0;border-radius:6px;background:transparent;flex-direction:column;align-items:flex-end;justify-content:center;margin:0 4px 0 0;min-width:84px;font-size:12px;line-height:1.25;font-variant-numeric:tabular-nums;position:relative;cursor:default}
@win .sd-clock[data-unread="true"]::before {content:'';position:absolute;left:8px;top:9px;width:6px;height:6px;border-radius:50%;background:var(--sd-accent)}
@win .sd-sys-sliver {order:4;width:8px;height:100%;padding:0;border:0;border-left:1px solid var(--sd-hair);background:transparent;cursor:default}
@win .sd-sys-sliver:hover {background:var(--sd-tile-hover)}
@win .sd-sys-overflow {order:0}
@win .sd-tray {order:1}
@win .sd-sys-cluster {order:2}
@win .sd-sys-flyout {border-radius:8px}
@win .sd-sys-start {left:calc(50% - 300px);bottom:60px;width:600px;height:540px;border-radius:8px}
@win .sd-sys-start-search {display:flex;align-items:center;gap:10px;margin:20px 28px 8px;padding:0 14px;height:40px;border:1px solid var(--sd-hair);border-radius:20px;background:var(--sd-tile);color:var(--sd-dim);flex:none}
@win .sd-sys-start-search input {flex:1;height:100%;padding:0;border:0;border-radius:0;background:transparent;outline:0;color:var(--sd-fg)}
@win .sd-sys-start-search input::placeholder {color:var(--sd-dim)}
@all .sd-sys-search span {color:var(--sd-dim)}
@win .sd-sys-start-search:focus-within {border-color:var(--sd-accent);box-shadow:0 0 0 1px var(--sd-accent)}
@win .sd-sys-start-body {flex:1;min-height:0;overflow-y:auto;padding:4px 28px 12px}
@win .sd-sys-start-head {display:flex;align-items:center;justify-content:space-between;margin:12px 0 6px;min-height:28px}
@win .sd-sys-start-head .sd-sys-btn {display:inline-flex;align-items:center;gap:2px;min-height:24px;padding:2px 8px;font-size:12px}
@win .sd-sys-start-grid {display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
@win .sd-sys-start-rec {display:grid;grid-template-columns:1fr 1fr;gap:2px 12px}
@win .sd-sys-start-results, @win .sd-sys-start-all {display:flex;flex-direction:column;gap:2px}
@win .sd-sys-letter {padding:8px 10px 2px;font-weight:600;color:var(--sd-dim)}
@win .sd-sys-start-foot {position:relative;display:flex;align-items:center;justify-content:space-between;height:64px;flex:none;padding:0 28px;border-top:1px solid var(--sd-hair);background:var(--sd-foot)}
@win .sd-sys-user {display:flex;align-items:center;gap:10px;height:40px;padding:0 10px 0 6px;border:0;border-radius:6px;background:transparent;color:inherit;cursor:default}
@win .sd-sys-user:hover, @win .sd-sys-power:hover {background:var(--sd-tile-hover)}
@win .sd-sys-start-foot .sd-sys-menu {right:20px;bottom:56px;left:auto}
@win .sd-sys-start-foot .sd-sys-menu[data-kind="user"] {left:20px;right:auto}
@win .sd-sys-qs {right:12px;bottom:60px;width:360px}
@win .sd-sys-qs-tiles {display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:16px 16px 8px}
@win .sd-sys-qs .sd-sys-tile {flex-direction:column;align-items:flex-start;justify-content:space-between;gap:6px;height:84px;padding:10px 10px 10px 12px}
@win .sd-sys-qs .sd-sys-tile-label {font-size:12px;max-width:100%}
@win .sd-sys-qs-sliders {display:flex;flex-direction:column;gap:4px;padding:8px 20px 12px}
@win .sd-sys-calfly {right:12px;bottom:60px;width:376px;max-height:calc(100% - 72px)}
@win .sd-sys-calfly > [data-slot="notif"] {padding:16px 16px 12px;max-height:300px;display:flex;flex-direction:column;min-height:0;overflow:hidden}
@win .sd-sys-calfly > [data-slot="cal"] {padding:12px 16px 16px;border-top:1px solid var(--sd-hair);background:var(--sd-foot)}
@win .sd-sys-overflow-pop {right:204px;bottom:60px;flex-direction:row;flex-wrap:wrap;gap:4px;padding:8px;width:180px}

/* ---------------- macOS ---------------- */
@mac .sd-menu-bar {position:absolute;left:0;right:0;top:0;z-index:4;display:flex;align-items:center;height:24px;padding:0 6px;border-bottom:1px solid var(--sd-hair);backdrop-filter:blur(30px) saturate(1.6);-webkit-backdrop-filter:blur(30px) saturate(1.6)}
@mac .sd-menu-bar .sd-menubar-item {padding:0 9px;height:22px;font-size:13px;font-weight:400}
@mac .sd-menu-bar .sd-menubar-app {font-weight:700}
@mac .sd-sys-mb-btn {display:flex;align-items:center;justify-content:center;gap:5px;height:22px;padding:0 8px;border:0;border-radius:4px;background:transparent;color:var(--sd-bar-fg);cursor:default;font-size:13px}
@mac .sd-sys-mb-btn:hover, @mac .sd-sys-mb-btn[aria-expanded="true"], @mac .sd-clock:hover, @mac .sd-clock[aria-expanded="true"] {background:rgba(128,128,128,.3)}
@mac .sd-sys-mb-system {padding:0 11px 0 9px}
@mac .sd-sys-mb-pct {font-size:12px}
@mac .sd-panel {right:6px;top:0;height:24px;gap:0}
@mac .sd-tray-item {height:22px;padding:0 6px}
@mac .sd-clock {height:22px;padding:0 8px;border:0;border-radius:4px;background:transparent;flex-direction:row-reverse;gap:5px;margin:0;font-size:13px;line-height:22px;align-items:center;font-variant-numeric:tabular-nums;cursor:default}
@mac .sd-start {display:none}
@mac .sd-bar {left:50%;bottom:8px;transform:translateX(-50%);height:64px;padding:6px 8px;background:var(--sd-dock-bg);border:1px solid var(--sd-hair);border-radius:20px;box-shadow:0 8px 30px rgba(0,0,0,.28);backdrop-filter:blur(26px) saturate(1.6);-webkit-backdrop-filter:blur(26px) saturate(1.6)}
@mac .sd-dock {gap:4px;align-items:flex-end;height:100%}
@mac .sd-taskbar-item {width:52px;height:52px;border-radius:12px;transition:transform .14s ease-out,margin .14s ease-out}
@mac .sd-taskbar-item:hover {background:transparent;transform:translateY(-5px) scale(1.14);margin:0 3px}
@mac .sd-taskbar-item:has(+ .sd-taskbar-item:hover), @mac .sd-taskbar-item:hover + .sd-taskbar-item {transform:translateY(-2px) scale(1.06)}
@mac .sd-taskbar-icon {width:46px;height:46px;border-radius:11px;font-size:18px}
@mac .sd-taskbar-item::after {bottom:-5px;left:50%;width:4px;height:4px;border-radius:50%;transform:translateX(-50%);background:var(--sd-bar-fg);opacity:.75}
@mac .sd-taskbar-item[data-focused="true"]::after {background:var(--sd-bar-fg);opacity:.95}
@mac .sd-taskbar-item[data-minimized="true"] {opacity:.7}
@mac .sd-taskbar-item[data-tip]:hover::before {content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 10px);transform:translateX(-50%);padding:3px 10px;border-radius:6px;background:var(--sd-menu-bg);color:var(--sd-fg);border:1px solid var(--sd-hair);font-size:12px;white-space:nowrap;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.25)}
@mac .sd-sys-dock-sep {order:900;align-self:center;flex:none;width:1px;height:42px;margin:0 5px;background:var(--sd-hair)}
@mac .sd-sys-flyout {border-radius:18px}
@mac .sd-sys-cc {right:8px;top:30px;width:348px;padding:12px;gap:10px;border-radius:18px}
@mac .sd-sys-cc-top {display:grid;grid-template-columns:1.5fr 1fr;gap:10px}
@mac .sd-sys-cc-card {display:flex;flex-direction:column;gap:2px;padding:8px;border:1px solid var(--sd-hair);border-radius:14px;background:var(--sd-tile)}
@mac .sd-sys-cc-cap {padding:2px 4px 4px;font-weight:600;font-size:12px}
@mac .sd-sys-cc-card .sd-sys-tile {border:0;background:transparent;padding:6px 6px}
@mac .sd-sys-cc-card .sd-sys-tile:hover {background:var(--sd-tile-hover)}
@mac .sd-sys-cc-card .sd-sys-tile-ico, @mac .sd-sys-cc-side .sd-sys-tile-ico {width:30px;height:30px;border-radius:50%;background:rgba(128,128,128,.32);color:inherit}
@mac .sd-sys-cc .sd-sys-tile[aria-pressed="true"] {background:transparent;color:var(--sd-fg);border-color:transparent}
@mac .sd-sys-cc .sd-sys-tile[aria-pressed="true"] .sd-sys-tile-ico {background:var(--sd-accent);color:var(--sd-accent-fg)}
@mac .sd-sys-cc .sd-sys-tile[aria-pressed="true"] .sd-sys-tile-sub {color:var(--sd-dim);opacity:1}
@mac .sd-sys-cc-side {display:grid;grid-template-rows:1fr 1fr;gap:10px}
@mac .sd-sys-cc-side .sd-sys-tile {flex-direction:column;align-items:flex-start;justify-content:center;gap:6px;padding:8px 10px;border:1px solid var(--sd-hair);background:var(--sd-tile);border-radius:14px}
@mac .sd-sys-cc-side .sd-sys-tile-sub {display:none}
@mac .sd-sys-cc-one {padding:4px 8px}
@mac .sd-sys-cc .sd-sys-slider-row {padding:0 2px}
@mac .sd-sys-cc .sd-sys-qs-foot {margin:0 -12px -12px;padding:8px 18px;background:transparent}
@mac .sd-sys-calfly {right:8px;top:30px;width:372px;max-height:calc(100% - 114px);overflow-y:auto;padding:12px;gap:12px;border-radius:18px}
@mac .sd-sys-calfly > [data-slot="notif"] {display:flex;flex-direction:column;min-height:0}
@mac .sd-sys-widget {padding:12px;border:1px solid var(--sd-hair);border-radius:14px;background:var(--sd-tile)}
@mac .sd-sys-launchpad {position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding:56px 0 110px;background:var(--sd-ov);backdrop-filter:blur(40px) saturate(1.4);-webkit-backdrop-filter:blur(40px) saturate(1.4);color:#fff;--sd-fg:#fff;--sd-dim:rgba(255,255,255,.72);--sd-tile-hover:rgba(255,255,255,.16);animation:sd-sys-fade .16s ease-out}
@mac .sd-sys-lp-search {display:flex;align-items:center;gap:6px;width:240px;height:28px;padding:0 10px;border-radius:8px;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.22);color:#fff;flex:none}
@mac .sd-sys-lp-search input {flex:1;min-width:0;padding:0;height:100%;border:0;background:transparent;color:#fff;outline:0;text-align:left}
@mac .sd-sys-lp-search input::placeholder {color:rgba(255,255,255,.75)}
@mac .sd-sys-lp-grid {display:grid;grid-template-columns:repeat(7,104px);gap:24px 28px;justify-content:center;align-content:start;margin-top:56px;flex:1;min-height:0;overflow:auto}
@mac .sd-sys-launchpad .sd-sys-app-tile {gap:8px;padding:6px 0;border-radius:12px}
@mac .sd-sys-launchpad .sd-sys-app-ico {width:68px;height:68px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.32))}
@mac .sd-sys-launchpad .sd-sys-app-name {font-size:12px;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.45)}
@mac .sd-sys-launchpad .sd-sys-empty {grid-column:1/-1;color:#fff}
@mac .sd-sys-lp-dots {position:absolute;left:0;right:0;bottom:92px;display:flex;justify-content:center}
@mac .sd-sys-lp-dots span {width:7px;height:7px;border-radius:50%;background:#fff}
@mac .sd-sys-tile {border-radius:12px}

/* ---------------- Linux ---------------- */
@lin .sd-panel {left:0;right:0;top:0;height:28px;padding:0 8px;gap:2px;justify-content:flex-end;background:var(--sd-bar-bg);color:#f2f2f2}
@lin .sd-start {left:6px;top:3px;height:22px;padding:0 14px;border-radius:11px;color:#f2f2f2;font-weight:600;font-size:13px;gap:0;justify-content:center}
@lin .sd-start:hover, @lin .sd-start[aria-expanded="true"], @lin .sd-clock:hover, @lin .sd-clock[aria-expanded="true"], @lin .sd-sys-sysmenu:hover, @lin .sd-sys-sysmenu[aria-expanded="true"] {background:rgba(255,255,255,.16)}
@lin .sd-start-glyph {display:none}
@lin .sd-sys-act-label {line-height:22px}
@lin .sd-clock {position:absolute;left:50%;top:3px;height:22px;padding:0 14px;border:0;border-radius:11px;background:transparent;transform:translateX(-50%);flex-direction:row-reverse;gap:8px;align-items:center;font-weight:600;font-size:13px;line-height:22px;min-width:112px;justify-content:center;font-variant-numeric:tabular-nums;color:#f2f2f2;cursor:default}
@lin .sd-clock[data-unread="true"]::after {content:'';width:6px;height:6px;border-radius:50%;background:var(--sd-accent);margin-right:2px}
@lin .sd-tray-item {height:22px;padding:0 6px;border-radius:11px}
@lin .sd-sys-sysmenu {display:flex;align-items:center;gap:10px;height:22px;padding:0 12px;border:0;border-radius:11px;background:transparent;color:#f2f2f2;cursor:default}
@lin .sd-sys-st {display:flex}
@lin .sd-bar {left:50%;bottom:8px;transform:translateX(-50%);height:48px;padding:4px 10px;background:var(--sd-dock-bg);border:1px solid rgba(255,255,255,.1);border-radius:16px;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)}
@lin .sd-taskbar {gap:6px;height:100%}
@lin .sd-taskbar-item {width:42px;height:40px;border-radius:10px;color:#f2f2f2}
@lin .sd-taskbar-icon {width:34px;height:34px;border-radius:9px}
@lin .sd-taskbar-item::after {bottom:-1px;left:50%;width:5px;height:5px;border-radius:50%;transform:translateX(-50%);background:#f2f2f2;opacity:.8}
@lin .sd-taskbar-item[data-focused="true"]::after {background:var(--sd-accent);opacity:1}
@lin .sd-taskbar-item[data-tip]:hover::before {content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 10px);transform:translateX(-50%);padding:3px 10px;border-radius:8px;background:#1d1d20;color:#f2f2f2;font-size:12px;white-space:nowrap;pointer-events:none}
@lin .sd-sys-dock-sep {align-self:center;flex:none;width:1px;height:28px;margin:0 6px;background:rgba(255,255,255,.2)}
@lin .sd-sys-flyout, @lin .sd-sys-overview {--sd-fg:#f2f2f2;--sd-dim:#b4b4ba;--sd-border:rgba(255,255,255,.16);--sd-hover:rgba(255,255,255,.12);--sd-field:rgba(255,255,255,.08);--sd-menu-bg:#2c2c30;--sd-menu-hover:rgba(255,255,255,.14);--sd-menu-hover-fg:#fff;--sd-btn:rgba(255,255,255,.1);--sd-foot:rgba(255,255,255,.03);--sd-tile-hover:rgba(255,255,255,.15);--sd-hair:rgba(255,255,255,.1);color:#f2f2f2}
@lin .sd-sys-flyout {border-radius:20px;top:34px}
@lin .sd-sys-sysm {right:8px;width:352px;padding:12px;gap:8px}
@lin .sd-sys-sysm-top {display:flex;align-items:center;gap:2px;padding:0 0 4px 4px}
@lin .sd-sys-sysm-gap {flex:1}
@lin .sd-sys-sysm .sd-sys-icon-btn {width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.1)}
@lin .sd-sys-sysm .sd-sys-icon-btn:hover {background:rgba(255,255,255,.18)}
@lin .sd-sys-sysm .sd-sys-menu {position:static;margin:2px 0 6px;min-width:0;background:rgba(255,255,255,.07)}
@lin .sd-sys-sysm-sliders {display:flex;flex-direction:column;gap:2px;padding:0 4px}
@lin .sd-sys-sysm-tiles {display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:6px 0 4px}
@lin .sd-sys-sysm .sd-sys-tile, @lin .sd-sys-dnd {height:48px;border-radius:24px;padding:0 14px 0 10px;border-color:transparent}
@lin .sd-sys-sysm .sd-sys-qs-foot {border:0;background:transparent;padding:4px 4px 0;justify-content:flex-end}
@lin .sd-sys-calfly {left:calc(50% - 340px);width:680px;display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:20px;max-height:calc(100% - 100px)}
@lin .sd-sys-calfly > [data-slot="notif"] {display:flex;flex-direction:column;gap:8px;min-height:0;min-width:0}
@lin .sd-sys-calfly .sd-sys-notif-list {max-height:262px}
@lin .sd-sys-dnd {align-self:stretch;margin-top:auto;justify-content:flex-start}
@lin .sd-sys-day {width:38px;height:34px}
@lin .sd-sys-cal-dow span {width:38px}
@lin .sd-sys-overview {position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding:44px 0 76px;background:var(--sd-ov);backdrop-filter:blur(30px);-webkit-backdrop-filter:blur(30px);animation:sd-sys-fade .16s ease-out;--sd-ov-fg:#fff}
@lin .sd-sys-ov-search {display:flex;align-items:center;gap:10px;width:380px;height:40px;padding:0 16px;border-radius:20px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.14);color:#f2f2f2;flex:none}
@lin .sd-sys-ov-search:focus-within {border-color:var(--sd-accent);box-shadow:0 0 0 1px var(--sd-accent)}
@lin .sd-sys-ov-search input {flex:1;min-width:0;height:100%;padding:0;border:0;background:transparent;color:#f2f2f2;outline:0}
@lin .sd-sys-ov-search input::placeholder {color:#b4b4ba}
@lin .sd-sys-ov-windows {display:flex;justify-content:center;gap:16px;height:150px;margin-top:22px;flex:none;min-width:0}
@lin .sd-sys-ov-windows[hidden] {display:none}
@lin .sd-sys-thumb {display:flex;flex-direction:column;align-items:center;gap:8px;width:208px;padding:6px;border:2px solid transparent;border-radius:12px;background:transparent;color:#f2f2f2;cursor:default}
@lin .sd-sys-thumb:hover {border-color:rgba(255,255,255,.3)}
@lin .sd-sys-thumb-view {display:flex;align-items:center;justify-content:center;width:100%;height:106px;border-radius:8px;background:linear-gradient(160deg,rgba(255,255,255,.2),rgba(255,255,255,.07));border:1px solid rgba(255,255,255,.14)}
@lin .sd-sys-thumb-ico {display:flex;align-items:center;justify-content:center;width:44px;height:44px}
@lin .sd-sys-thumb-ico svg {width:100%;height:100%}
@lin .sd-sys-thumb-cap {font-size:12px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@lin .sd-sys-ov-windows .sd-sys-empty {color:#b4b4ba}
@lin .sd-sys-ov-grid {display:grid;grid-template-columns:repeat(6,112px);gap:18px 24px;justify-content:center;align-content:start;margin-top:18px;flex:1;min-height:0;overflow:auto;color:#f2f2f2}
@lin .sd-sys-overview .sd-sys-app-tile {gap:8px;padding:8px 0;border-radius:14px;color:#f2f2f2}
@lin .sd-sys-overview .sd-sys-app-ico {width:64px;height:64px}
@lin .sd-sys-overview .sd-sys-empty {grid-column:1/-1}
@lin .sd-sys-tile {border-radius:24px}

/* ---------------- shared look for the system apps (stream B) ---------------- */
@all .sd-sys-app {display:flex;flex-direction:column;box-sizing:border-box;width:100%;height:100%;min-height:0;min-width:0;background:var(--sd-bg);color:var(--sd-fg);font:13px/1.4 var(--sd-font);user-select:none;-webkit-user-select:none}
@all .sd-sys-app *, @all .sd-sys-app *::before, @all .sd-sys-app *::after {box-sizing:border-box}
@all .sd-sys-app-root {background:var(--sd-bg);color:var(--sd-fg)}
@all .sd-sys-toolbar {display:flex;align-items:center;gap:6px;flex:none;min-height:40px;padding:6px 10px;background:var(--sd-menu-bg);border-bottom:1px solid var(--sd-border)}
@all .sd-sys-toolbar-sep {width:1px;align-self:stretch;margin:4px 4px;background:var(--sd-border)}
@all .sd-sys-toolbar-grow {flex:1;min-width:0}
@all .sd-sys-sidebar {display:flex;flex-direction:column;gap:2px;flex:none;width:200px;padding:8px;overflow:auto;background:var(--sd-side);border-right:1px solid var(--sd-border)}
@all .sd-sys-sidebar-title {padding:8px 10px 4px;font-size:11px;font-weight:600;letter-spacing:.02em;text-transform:uppercase;color:var(--sd-dim)}
@all .sd-sys-sidebar-item {display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:4px 10px;border:0;border-radius:calc(var(--sd-radius) / 2.5);background:transparent;color:inherit;text-align:left;cursor:default}
@all .sd-sys-sidebar-item:hover {background:var(--sd-hover)}
@all .sd-sys-sidebar-item[aria-current="true"], @all .sd-sys-sidebar-item[aria-selected="true"] {background:var(--sd-accent);color:var(--sd-accent-fg)}
@all .sd-sys-list {list-style:none;margin:0;padding:4px;display:flex;flex-direction:column;gap:1px;overflow:auto;min-height:0;background:var(--sd-field)}
@all .sd-sys-list > li, @all .sd-sys-list-item {display:flex;align-items:center;gap:10px;min-height:30px;padding:4px 10px;border:0;border-radius:calc(var(--sd-radius) / 2.5);background:transparent;color:inherit;text-align:left;cursor:default}
@all .sd-sys-list > li:hover, @all .sd-sys-list-item:hover {background:var(--sd-hover)}
@all .sd-sys-list > li[aria-selected="true"], @all .sd-sys-list-item[aria-selected="true"] {background:var(--sd-accent);color:var(--sd-accent-fg)}
@all .sd-sys-btn {display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:28px;padding:3px 14px;border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) / 2.5);background:var(--sd-btn);color:var(--sd-fg);cursor:default;white-space:nowrap}
@all .sd-sys-btn:hover:not(:disabled) {background:var(--sd-hover)}
@all .sd-sys-btn:active:not(:disabled) {filter:brightness(.94)}
@all .sd-sys-btn:disabled, @all .sd-sys-btn[aria-disabled="true"] {opacity:.5}
@all .sd-sys-btn-primary {background:var(--sd-accent);border-color:var(--sd-accent);color:var(--sd-accent-fg)}
@all .sd-sys-btn-primary:hover:not(:disabled) {background:var(--sd-accent);filter:brightness(1.08)}
@all .sd-sys-btn-icon {width:30px;min-width:30px;padding:0}
@all .sd-sys-btn-ghost {border-color:transparent;background:transparent}
@all .sd-sys-btn[aria-pressed="true"] {background:var(--sd-accent);border-color:var(--sd-accent);color:var(--sd-accent-fg)}
@all .sd-sys-input {min-height:28px;padding:3px 8px;border:1px solid var(--sd-border);border-radius:calc(var(--sd-radius) / 2.5);background:var(--sd-field);color:var(--sd-fg);user-select:text;-webkit-user-select:text}
@all .sd-sys-input:focus {outline:0;border-color:var(--sd-accent);box-shadow:0 0 0 1px var(--sd-accent)}
@all .sd-sys-input::placeholder {color:var(--sd-dim)}
@all .sd-sys-card {padding:12px;border:1px solid var(--sd-border);border-radius:var(--sd-radius);background:var(--sd-field)}
@all .sd-sys-note {font-size:11px;color:var(--sd-dim)}
@all .sd-sys-statusbar {display:flex;align-items:center;gap:12px;flex:none;min-height:24px;padding:2px 10px;border-top:1px solid var(--sd-border);background:var(--sd-menu-bg);color:var(--sd-dim);font-size:12px}
`;

/**
 * The desktop surface: wallpaper, mac menu-bar slot, windows layer, start button, taskbar or dock, tray, clock and overlay.
 * The markup has the same shape for every OS; `css` keys everything off `data-os` and `data-dark` on the root.
 */
export function renderDesktop({ os = "windows", dark = false, app = "" } = {}) {
  const o = osOf(os), skin = skinOf(o);
  const slot = skin.bar === "dock" ? "dock" : "taskbar";
  const clock = formatClock(o, PLACEHOLDER_TIME);
  const start = o === "linux" ? ["Activities", "Activities"] : o === "windows" ? ["Start", ""] : ["Launchpad", ""];
  const html = `<div class="sd-desktop" data-part="desktop" data-os="${o}" data-dark="${dark === true}" data-app="${esc(app)}">`
    + `<div class="sd-wallpaper" data-part="wallpaper" aria-hidden="true"></div>`
    + `<div class="sd-sys-icons" data-part="sys-icons" aria-label="Desktop"></div>`
    + `<div class="sd-menu-bar" data-part="menu-bar"></div>`
    + `<div class="sd-windows" data-part="windows"></div>`
    + `<button type="button" class="sd-start" data-part="start" aria-label="${start[0]}"><span class="sd-start-glyph" aria-hidden="true"></span>${start[1] ? `<span class="sd-start-label">${start[1]}</span>` : ""}</button>`
    + `<div class="sd-bar" data-part="bar"><div class="sd-${slot}" data-part="${slot}" role="toolbar" aria-label="Running apps"></div></div>`
    + `<div class="sd-panel" data-part="panel"><div class="sd-tray" data-part="tray" role="group" aria-label="System tray"></div><button type="button" class="sd-clock" data-part="clock" aria-label="Date and time"><span class="sd-clock-time" data-part="clock-time">${esc(clock.time)}</span><span class="sd-clock-date" data-part="clock-date">${esc(clock.date)}</span></button></div>`
    + `<div class="sd-sys-full" data-part="sys-full"></div><div class="sd-sys-flyouts" data-part="sys-flyouts"></div><div class="sd-sys-lock-slot" data-part="sys-lock"></div><div class="sd-sys-screen" data-part="sys-screen" aria-hidden="true"></div>`
    + `<div class="sd-overlay" data-part="overlay"><div class="sd-toasts" data-part="toasts" aria-label="Notifications"></div></div>`
    + `</div>`;
  return { width: skin.width, height: skin.height, html, css: desktopCss() };
}

/** A small browser script that keeps the clock live. It reads `data-os` each tick, so switching OS changes the format at once. */
export function desktopStatusScript() {
  return `(function(){var formatClock=${formatClock.toString()};
function tick(){var r=document.querySelector('[data-part="desktop"]');if(!r)return;var c=formatClock(r.getAttribute("data-os")||"windows",new Date());
var t=r.querySelector('[data-part="clock-time"]'),d=r.querySelector('[data-part="clock-date"]'),k=r.querySelector('[data-part="clock"]');
if(t&&t.textContent!==c.time)t.textContent=c.time;if(d&&d.textContent!==c.date)d.textContent=c.date;if(k)k.setAttribute("title",c.date+" "+c.time)}
tick();setInterval(tick,1000);
var root=document.querySelector('[data-part="desktop"]');if(root&&typeof MutationObserver==="function")new MutationObserver(tick).observe(root,{attributes:true,attributeFilter:["data-os"]})})();`;
}
