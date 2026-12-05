// A plain built-in chrome, so the host works with no frame package. The real look comes through the `chrome` option
// (see `desktopChrome` in @shipvo/sim/desktop-frame.mjs). Inline styles keep it usable with no stylesheet.
import type { DesktopChrome, DesktopOS, MenuItem } from "../types.ts";
import { escapeHtml } from "./dom.ts";
import { idOf, isSeparator, isVisible, labelOf } from "./menu-model.ts";

const EDGE_POS: Record<string, string> = { n: "left:8px;right:8px;top:-3px;height:6px;cursor:ns-resize", s: "left:8px;right:8px;bottom:-3px;height:6px;cursor:ns-resize", e: "top:8px;bottom:8px;right:-3px;width:6px;cursor:ew-resize", w: "top:8px;bottom:8px;left:-3px;width:6px;cursor:ew-resize", ne: "top:-3px;right:-3px;width:12px;height:12px;cursor:nesw-resize", sw: "bottom:-3px;left:-3px;width:12px;height:12px;cursor:nesw-resize", nw: "top:-3px;left:-3px;width:12px;height:12px;cursor:nwse-resize", se: "bottom:-3px;right:-3px;width:12px;height:12px;cursor:nwse-resize" };
const EDGES = Object.entries(EDGE_POS).map(([e, pos]) => `<span class="sd-resize" data-part="resize-edge" data-edge="${e}" aria-hidden="true" style="position:absolute;z-index:2;${pos}"></span>`).join("");
const BAR = "display:flex;align-items:center;gap:2px;font:13px system-ui,sans-serif;";

function buttons(os: DesktopOS, maximized: boolean): string {
  const b = (action: string, label: string, glyph: string) =>
    `<button type="button" data-part="window-button" data-action="${action}" aria-label="${label}" style="min-width:28px;height:24px;border:0;background:transparent;cursor:pointer">${glyph}</button>`;
  const min = b("minimize", "Minimize", "–");
  const max = b("maximize", maximized ? "Restore" : "Maximize", maximized ? "❐" : "□");
  const close = b("close", "Close", "×");
  return os === "mac" ? close + min + max : min + max + close;
}

function menuButtons(menu: MenuItem[], part: string): string {
  return menu.filter((i) => !isSeparator(i) && isVisible(i))
    .map((i) => `<button type="button" class="sd-menubar-item" data-part="${part}" role="menuitem" aria-expanded="false" data-item-id="${escapeHtml(idOf(i))}" aria-haspopup="menu" style="border:0;background:transparent;padding:2px 8px;font:inherit;cursor:pointer">${escapeHtml(labelOf(i))}</button>`)
    .join("");
}

export const defaultChrome: DesktopChrome = {
  windowHtml(w) {
    const bar = w.frameless ? "" :
      `<div data-part="window-title-bar" class="sd-titlebar" style="${BAR}padding:4px 6px;background:#e8e8e8;color:#111;user-select:none;flex:none">` +
      (w.os === "mac" ? buttons(w.os, w.maximized) : "") +
      `<span data-part="window-title" style="flex:1;text-align:${w.os === "mac" ? "center" : "left"};overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(w.title)}</span>` +
      (w.os === "mac" ? "" : buttons(w.os, w.maximized)) + `</div>`;
    const menu = w.os !== "mac" && w.menu && w.menu.length
      ? `<div data-part="window-menu" class="sd-window-menu" role="menubar" aria-label="Application menu" style="${BAR}padding:0 4px;background:#f4f4f4;color:#111;flex:none">${menuButtons(w.menu, "window-menu-item")}</div>` : "";
    return `<div data-part="window" class="sd-window" data-os="${w.os}" data-window-id="${escapeHtml(w.id)}" data-focused="${w.focused}" data-maximized="${w.maximized}" data-minimized="false" ` +
      `style="display:flex;flex-direction:column;background:#fff;border:1px solid #888;box-sizing:border-box;overflow:hidden;position:absolute">${bar}${menu}` +
      `<div class="sd-window-content" data-part="window-content" style="flex:1;position:relative;min-height:0"></div>${EDGES}</div>`;
  },
  menuBarHtml(os, appName, menu) {
    if (os !== "mac") return "";
    return `<div class="sd-menubar" role="menubar" aria-label="Menu bar" style="${BAR}padding:0 8px;background:#f0f0f0;color:#111"><button type="button" class="sd-menubar-item sd-menubar-app" data-part="menu-bar-item" role="menuitem" data-item-id="app" style="border:0;background:transparent;font-weight:700">${escapeHtml(appName)}</button>${menuButtons(menu, "menu-bar-item")}</div>`;
  },
  taskbarItemHtml(w) {
    return `<button type="button" data-part="taskbar-item" class="sd-taskbar-item" data-window-id="${escapeHtml(w.id)}" data-focused="${w.focused}" data-minimized="${w.minimized}" aria-label="${escapeHtml(w.title)}" aria-pressed="${w.focused && !w.minimized}" style="font:13px system-ui,sans-serif;padding:4px 10px">${escapeHtml(w.title)}</button>`;
  },
  trayItemHtml(t) {
    return `<button type="button" data-part="tray-item" class="sd-tray-item" data-tray-id="${escapeHtml(t.id)}" aria-label="${escapeHtml(t.tooltip || t.title || t.id)}" title="${escapeHtml(t.tooltip)}" style="font:13px system-ui,sans-serif;padding:2px 6px">${escapeHtml(t.title ?? "●")}</button>`;
  },
};
