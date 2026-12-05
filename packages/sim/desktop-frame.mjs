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
      light: { bg: "#ffffff", fg: "#1b1b1b", dim: "#5f5f5f", border: "#d1d1d1", title: "#f3f3f3", titleOff: "#fafafa", titleFg: "#1b1b1b", menuBg: "#fbfbfb", hover: "#e9e9e9", menuHover: "#e9e9e9", menuHoverFg: "#1b1b1b", accent: "#0067c0", accentFg: "#ffffff", barBg: "rgba(243,243,243,0.88)", barFg: "#1b1b1b", dockBg: "rgba(243,243,243,0.88)", field: "#ffffff", btn: "#fdfdfd", side: "#f3f3f3", btnOff: "#cfcfcf", shadow: "0 8px 32px rgba(0,0,0,0.28)", shadowOff: "0 2px 8px rgba(0,0,0,0.16)", scrim: "rgba(0,0,0,0.18)", wallpaper: "radial-gradient(110% 90% at 15% 105%, #4fa3ee 0, rgba(79,163,238,0) 55%), radial-gradient(80% 70% at 90% 0%, #a9d8ff 0, rgba(169,216,255,0) 60%), linear-gradient(135deg, #1b5fc4, #7ab9f2)" },
      dark: { bg: "#202020", fg: "#ffffff", dim: "#a6a6a6", border: "#3a3a3a", title: "#2b2b2b", titleOff: "#202020", titleFg: "#ffffff", menuBg: "#2c2c2c", hover: "#383838", menuHover: "#383838", menuHoverFg: "#ffffff", accent: "#60cdff", accentFg: "#000000", barBg: "rgba(32,32,32,0.88)", barFg: "#ffffff", dockBg: "rgba(32,32,32,0.88)", field: "#2d2d2d", btn: "#373737", side: "#272727", btnOff: "#4a4a4a", shadow: "0 8px 32px rgba(0,0,0,0.6)", shadowOff: "0 2px 8px rgba(0,0,0,0.4)", scrim: "rgba(0,0,0,0.4)", wallpaper: "radial-gradient(110% 90% at 15% 105%, #1c4f9c 0, rgba(28,79,156,0) 55%), radial-gradient(80% 70% at 90% 0%, #2a2f6b 0, rgba(42,47,107,0) 60%), linear-gradient(135deg, #0a1633, #1d3c78)" },
    },
  },
  mac: {
    label: "macOS", width: 1280, height: 800, titleBar: 28, buttons: "left", menu: "global", bar: "dock", tray: "menu-bar-right",
    toast: "top-right", dialogButtons: "primary-last", radius: 10, top: 24, bottom: 76,
    font: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", system-ui, "Segoe UI", sans-serif',
    colors: {
      light: { bg: "#ffffff", fg: "#1d1d1f", dim: "#6e6e73", border: "#d2d2d7", title: "#ececee", titleOff: "#f6f6f7", titleFg: "#1d1d1f", menuBg: "#f6f6f7", hover: "#e4e4e8", menuHover: "#2f6fe4", menuHoverFg: "#ffffff", accent: "#2f6fe4", accentFg: "#ffffff", barBg: "rgba(246,246,247,0.72)", barFg: "#1d1d1f", dockBg: "rgba(255,255,255,0.38)", field: "#ffffff", btn: "#ffffff", side: "#efeff2", btnOff: "#cfcfd3", shadow: "0 12px 40px rgba(0,0,0,0.32)", shadowOff: "0 3px 10px rgba(0,0,0,0.18)", scrim: "rgba(0,0,0,0.12)", wallpaper: "radial-gradient(90% 80% at 20% 10%, #f4a6c6 0, rgba(244,166,198,0) 60%), radial-gradient(80% 90% at 85% 90%, #6fb1ff 0, rgba(111,177,255,0) 60%), linear-gradient(160deg, #b48cf0, #6aa8f5)" },
      dark: { bg: "#1e1e20", fg: "#f5f5f7", dim: "#98989f", border: "#3a3a3d", title: "#2d2d30", titleOff: "#232325", titleFg: "#f5f5f7", menuBg: "#2a2a2d", hover: "#3a3a3e", menuHover: "#3d7bf0", menuHoverFg: "#ffffff", accent: "#3d7bf0", accentFg: "#ffffff", barBg: "rgba(30,30,32,0.72)", barFg: "#f5f5f7", dockBg: "rgba(40,40,44,0.5)", field: "#2a2a2d", btn: "#3a3a3e", side: "#252528", btnOff: "#55555a", shadow: "0 12px 40px rgba(0,0,0,0.65)", shadowOff: "0 3px 10px rgba(0,0,0,0.45)", scrim: "rgba(0,0,0,0.35)", wallpaper: "radial-gradient(90% 80% at 20% 10%, #5a2a6e 0, rgba(90,42,110,0) 60%), radial-gradient(80% 90% at 85% 90%, #1d3f78 0, rgba(29,63,120,0) 60%), linear-gradient(160deg, #1b1233, #14284d)" },
    },
  },
  linux: {
    label: "Linux", width: 1280, height: 800, titleBar: 38, buttons: "right", menu: "window", bar: "panel", tray: "panel-right",
    toast: "top-center", dialogButtons: "primary-last", radius: 12, top: 28, bottom: 60,
    font: 'Ubuntu, Cantarell, "Noto Sans", "DejaVu Sans", system-ui, sans-serif',
    colors: {
      light: { bg: "#fafafa", fg: "#2e3436", dim: "#6b7173", border: "#cdcfd0", title: "#ebebeb", titleOff: "#f6f5f4", titleFg: "#2e3436", menuBg: "#ffffff", hover: "#e4e4e4", menuHover: "#e1e8f4", menuHoverFg: "#2e3436", accent: "#3d7fd9", accentFg: "#ffffff", barBg: "rgba(34,34,38,0.94)", barFg: "#f2f2f2", dockBg: "rgba(34,34,38,0.82)", field: "#ffffff", btn: "#f2f2f2", side: "#efefef", btnOff: "#d4d4d4", shadow: "0 10px 34px rgba(0,0,0,0.3)", shadowOff: "0 2px 8px rgba(0,0,0,0.2)", scrim: "rgba(0,0,0,0.15)", wallpaper: "radial-gradient(90% 80% at 10% 100%, #f08a3c 0, rgba(240,138,60,0) 60%), radial-gradient(80% 70% at 90% 0%, #a64d9a 0, rgba(166,77,154,0) 60%), linear-gradient(150deg, #5b2a66, #d9663f)" },
      dark: { bg: "#303033", fg: "#eeeeec", dim: "#a0a0a4", border: "#1e1e20", title: "#3a3a3d", titleOff: "#2a2a2d", titleFg: "#eeeeec", menuBg: "#3a3a3d", hover: "#47474b", menuHover: "#46546b", menuHoverFg: "#ffffff", accent: "#5b9be8", accentFg: "#0b0b0c", barBg: "rgba(20,20,22,0.94)", barFg: "#f2f2f2", dockBg: "rgba(20,20,22,0.8)", field: "#262628", btn: "#444448", side: "#2a2a2d", btnOff: "#55555a", shadow: "0 10px 34px rgba(0,0,0,0.65)", shadowOff: "0 2px 8px rgba(0,0,0,0.5)", scrim: "rgba(0,0,0,0.4)", wallpaper: "radial-gradient(90% 80% at 10% 100%, #7a3a1c 0, rgba(122,58,28,0) 60%), radial-gradient(80% 70% at 90% 0%, #4c1f55 0, rgba(76,31,85,0) 60%), linear-gradient(150deg, #200f26, #5a2a22)" },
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
const itemLabel = (m) => String(m.label ?? m.role ?? "");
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
  const icon = `<span class="sd-window-icon" aria-hidden="true" style="--sd-hue:${hue(w.title)}">${glyphLetter(w.title)}</span>`;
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
  return `<button type="button" class="sd-taskbar-item" data-part="taskbar-item" data-window-id="${esc(w.id)}" data-focused="${w.focused === true}" data-minimized="${w.minimized === true}" aria-label="${t}" aria-pressed="${w.focused === true}" title="${t}"><span class="sd-taskbar-icon" aria-hidden="true" style="--sd-hue:${hue(w.title)}">${glyphLetter(w.title)}</span><span class="sd-taskbar-label">${t}</span></button>`;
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

  // Windows: full-width taskbar at the bottom, start button, tray and two-line clock on the right.
  add(osRule("windows", ".sd-bar", "left:0;right:0;bottom:0;height:48px;padding:0 200px 0 56px;background:var(--sd-bar-bg);border-top:1px solid var(--sd-border);backdrop-filter:blur(16px)"));
  add(osRule("windows", ".sd-start", "left:10px;bottom:6px;width:36px;height:36px;justify-content:center;border-radius:6px"));
  add(osRule("windows", ".sd-start-glyph", "width:16px;height:16px;background:linear-gradient(var(--sd-accent),var(--sd-accent)) 0 0/7px 7px no-repeat,linear-gradient(var(--sd-accent),var(--sd-accent)) 100% 0/7px 7px no-repeat,linear-gradient(var(--sd-accent),var(--sd-accent)) 0 100%/7px 7px no-repeat,linear-gradient(var(--sd-accent),var(--sd-accent)) 100% 100%/7px 7px no-repeat"));
  add(osRule("windows", ".sd-start-label", "display:none"));
  add(osRule("windows", ".sd-panel", "right:0;bottom:0;height:48px;padding:0 8px"));
  add(osRule("windows", ".sd-clock", "flex-direction:column;align-items:flex-end;margin-left:8px;font-size:12px;line-height:1.25"));
  add(osRule("windows", ".sd-taskbar-item", "width:44px;height:40px"));
  add(osRule("windows", ".sd-taskbar-icon", "width:24px;height:24px;border-radius:6px"));
  add(osRule("windows", ".sd-taskbar-item::after", "bottom:2px;left:50%;width:6px;height:3px;border-radius:2px;transform:translateX(-50%)"));
  add(osRule("windows", '.sd-taskbar-item[data-focused="true"]::after', "width:16px"));
  add(osRule("windows", ".sd-tray", "margin-right:4px"));

  // macOS: global menu bar on top, status items and clock at its right, floating dock at the bottom.
  add(osRule("mac", '.sd-menu-bar|[data-part="menu-bar"]', "position:absolute;left:0;right:0;top:0;height:24px;z-index:4;display:block;padding:0 8px;background:var(--sd-bar-bg);color:var(--sd-bar-fg);backdrop-filter:blur(16px)"));
  add(osRule("mac", ".sd-menu-bar .sd-menubar-item", "padding:0 9px;font-size:13px"));
  add(osRule("mac", ".sd-panel", "right:8px;top:0;height:24px;gap:2px"));
  add(osRule("mac", ".sd-clock", "flex-direction:row-reverse;gap:8px;margin-left:8px;font-size:13px"));
  add(osRule("mac", ".sd-start", "display:none"));
  add(osRule("mac", ".sd-bar", "left:50%;bottom:8px;transform:translateX(-50%);height:64px;padding:6px 12px;background:var(--sd-dock-bg);border:1px solid var(--sd-border);border-radius:20px;backdrop-filter:blur(18px)"));
  add(osRule("mac", ".sd-taskbar-item", "width:50px;height:50px;border-radius:12px"));
  add(osRule("mac", ".sd-taskbar-icon", "width:44px;height:44px;border-radius:11px;font-size:18px"));
  add(osRule("mac", ".sd-taskbar-item::after", "bottom:-5px;left:50%;width:4px;height:4px;border-radius:50%;transform:translateX(-50%)"));

  // Linux: dark top panel with Activities at the left, clock in the middle and tray at the right; floating bar at the bottom.
  add(osRule("linux", ".sd-panel", "left:0;right:0;top:0;height:28px;padding:0 8px;justify-content:flex-end;background:var(--sd-bar-bg)"));
  add(osRule("linux", ".sd-clock", "position:absolute;left:50%;top:0;height:28px;align-items:center;flex-direction:row-reverse;gap:8px;transform:translateX(-50%);font-weight:600"));
  add(osRule("linux", ".sd-start", "left:0;top:0;height:28px;padding:0 12px;border-radius:0 0 8px 0"));
  add(osRule("linux", ".sd-start-glyph", "width:12px;height:12px;border-radius:50%;border:2px solid var(--sd-bar-fg)"));
  add(osRule("linux", ".sd-bar", "left:50%;bottom:8px;transform:translateX(-50%);height:48px;padding:4px 10px;background:var(--sd-dock-bg);border-radius:14px;backdrop-filter:blur(14px)"));
  add(osRule("linux", ".sd-taskbar-item", "width:44px;height:40px;color:#f2f2f2"));
  add(osRule("linux", ".sd-taskbar-icon", "width:30px;height:30px;border-radius:8px"));
  add(osRule("linux", ".sd-taskbar-item::after", "bottom:0;left:50%;width:5px;height:5px;border-radius:50%;transform:translateX(-50%)"));
  add(osRule("linux", '.sd-taskbar-item[data-focused="true"]::after', "background:var(--sd-accent)"));

  // Dark-mode touches that vars alone do not cover.
  for (const os of Object.keys(DESKTOP_SKINS)) add(darkRule(os, ".sd-window-content iframe", "background:var(--sd-bg)"));
  return out.join("\n");
}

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
    + `<div class="sd-menu-bar" data-part="menu-bar"></div>`
    + `<div class="sd-windows" data-part="windows"></div>`
    + `<button type="button" class="sd-start" data-part="start" aria-label="${start[0]}"><span class="sd-start-glyph" aria-hidden="true"></span>${start[1] ? `<span class="sd-start-label">${start[1]}</span>` : ""}</button>`
    + `<div class="sd-bar" data-part="bar"><div class="sd-${slot}" data-part="${slot}" role="toolbar" aria-label="Running apps"></div></div>`
    + `<div class="sd-panel" data-part="panel"><div class="sd-tray" data-part="tray" role="group" aria-label="System tray"></div><div class="sd-clock" data-part="clock"><span class="sd-clock-time" data-part="clock-time">${esc(clock.time)}</span><span class="sd-clock-date" data-part="clock-date">${esc(clock.date)}</span></div></div>`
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
