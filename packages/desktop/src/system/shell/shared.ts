// Markup and behaviour the three shells share: toggle tiles, sliders, the calendar and the notification list.
// Everything is an HTML string plus delegated events, so a panel can be redrawn in place without losing focus.
import { fallbackAppIcon, svg, batterySvg } from "./icons.ts";
import { ago, batteryText, gridMove, longDate, monthGrid, monthTitle, volumeKind } from "./pure.ts";
import { NETWORK_NAME, esc, setAttr, setText, wifiState } from "./ui.ts";
import type { AppEntry, ShellCtx } from "./ui.ts";

export const appIcon = (a: { icon: string; name: string }) => (a.icon && a.icon.includes("<svg") ? a.icon : fallbackAppIcon(a.name));

// ---- toggles ----

const LABELS = {
  windows: { wifi: "Wi-Fi", bluetooth: "Bluetooth", airplane: "Airplane mode", "night-light": "Night light", focus: "Focus", dark: "Dark mode" },
  mac: { wifi: "Wi-Fi", bluetooth: "Bluetooth", airplane: "Airplane Mode", "night-light": "Night Shift", focus: "Focus", dark: "Dark Mode" },
  linux: { wifi: "Wi-Fi", bluetooth: "Bluetooth", airplane: "Airplane Mode", "night-light": "Night Light", focus: "Do Not Disturb", dark: "Dark Style" },
} as const;

export type Tile = { id: string; label: string; icon: string; on: boolean; sub: string };

export function tiles(ctx: ShellCtx): Tile[] {
  const s = ctx.settings, L = LABELS[ctx.os], air = s.get("airplane");
  const wifiOn = s.get("wifi") && !air, btOn = s.get("bluetooth") && !air;
  return [
    { id: "wifi", label: L.wifi, icon: wifiOn ? "wifi" : "wifi-off", on: wifiOn, sub: wifiOn ? NETWORK_NAME : air ? "Airplane mode" : "Off" },
    { id: "bluetooth", label: L.bluetooth, icon: "bluetooth", on: btOn, sub: btOn ? "On" : "Off" },
    { id: "airplane", label: L.airplane, icon: "airplane", on: air, sub: air ? "On" : "Off" },
    { id: "night-light", label: L["night-light"], icon: "night-light", on: s.get("nightLight"), sub: s.get("nightLight") ? "On" : "Off" },
    { id: "focus", label: L.focus, icon: "focus", on: s.get("focus"), sub: s.get("focus") ? "On" : "Off" },
    { id: "dark", label: L.dark, icon: "moon", on: ctx.host.dark, sub: ctx.host.dark ? "On" : "Off" },
  ];
}

const remembered = new WeakMap<object, { wifi: boolean; bluetooth: boolean }>();

/** What a click on a toggle does. Wi-Fi and Bluetooth follow the real systems: airplane mode switches both radios off and can be undone. */
export function toggle(ctx: ShellCtx, id: string): void {
  const s = ctx.settings;
  const air = s.get("airplane");
  let on: boolean;
  switch (id) {
    case "wifi": on = !(s.get("wifi") && !air); if (on && air) s.set("airplane", false); s.set("wifi", on); break;
    case "bluetooth": on = !(s.get("bluetooth") && !air); if (on && air) s.set("airplane", false); s.set("bluetooth", on); break;
    case "airplane":
      on = !air;
      if (on) { remembered.set(s, { wifi: s.get("wifi"), bluetooth: s.get("bluetooth") }); s.set("airplane", true); s.set("wifi", false); s.set("bluetooth", false); }
      else { const r = remembered.get(s) ?? { wifi: true, bluetooth: true }; s.set("airplane", false); s.set("wifi", r.wifi); s.set("bluetooth", r.bluetooth); }
      break;
    case "night-light": on = !s.get("nightLight"); s.set("nightLight", on); break;
    case "focus": on = !s.get("focus"); s.set("focus", on); break;
    case "dark": on = !ctx.host.dark; ctx.host.set({ dark: on }); break;
    default: return;
  }
  ctx.record("system.toggle", { id, on });
}

export function tileHtml(t: Tile, part = "qs-tile"): string {
  return `<button type="button" class="sd-sys-tile" data-part="${part}" data-tile="${t.id}" data-action="tile" role="switch" aria-checked="${t.on}" aria-pressed="${t.on}" aria-label="${esc(t.label)}">`
    + `<span class="sd-sys-tile-ico">${svg(t.icon, 20)}</span><span class="sd-sys-tile-text"><span class="sd-sys-tile-label">${esc(t.label)}</span><span class="sd-sys-tile-sub">${esc(t.sub)}</span></span></button>`;
}

export function sliderHtml(name: "volume" | "brightness", ctx: ShellCtx): string {
  const s = ctx.settings;
  const value = s.get(name), label = name === "volume" ? "Volume" : "Brightness";
  const icon = name === "brightness" ? "sun" : { mute: "volume-mute", low: "volume-low", high: "volume" }[volumeKind(value, s.get("muted"))];
  const ico = name === "volume"
    ? `<button type="button" class="sd-sys-icon-btn" data-part="qs-mute" data-action="mute" aria-label="${s.get("muted") ? "Unmute" : "Mute"}" aria-pressed="${s.get("muted")}">${svg(icon, 20)}</button>`
    : `<span class="sd-sys-slider-ico">${svg(icon, 20)}</span>`;
  const shown = name === "volume" && s.get("muted") ? 0 : value;
  return `<div class="sd-sys-slider-row" data-row="${name}">${ico}<input type="range" class="sd-sys-slider" min="${name === "brightness" ? 5 : 0}" max="100" step="1" value="${shown}" data-part="qs-slider" data-slider="${name}" aria-label="${label}" style="--val:${shown}%"></div>`;
}

export function batteryHtml(ctx: ShellCtx): string {
  const s = ctx.settings, lvl = Math.round(s.get("battery")), ch = s.get("charging");
  return `<div class="sd-sys-battery" data-part="qs-battery"><span class="sd-sys-battery-ico" data-field="battery-ico">${batterySvg(lvl, ch, 20)}</span><span class="sd-sys-battery-text" data-field="battery-text">${esc(batteryText(lvl, ch))}</span>`
    + `<button type="button" class="sd-sys-link" data-part="qs-plug" data-action="plug" aria-pressed="${ch}">${ch ? "Unplug (simulated)" : "Plug in (simulated)"}</button></div>`;
}

/** Wires a panel's tiles, sliders and buttons. Call `updateQuick` after the state changes. */
export function bindQuick(panel: HTMLElement, ctx: ShellCtx, after: () => void): void {
  panel.addEventListener("click", (e) => {
    const t = (e.target as Element).closest?.("[data-action]") as HTMLElement | null;
    if (!t || !panel.contains(t)) return;
    const a = t.getAttribute("data-action");
    if (a === "tile") toggle(ctx, t.getAttribute("data-tile") ?? "");
    else if (a === "mute") { ctx.settings.set("muted", !ctx.settings.get("muted")); ctx.record("system.toggle", { id: "mute", on: ctx.settings.get("muted") }); }
    else if (a === "plug") { ctx.settings.set("charging", !ctx.settings.get("charging")); ctx.record("system.toggle", { id: "charging", on: ctx.settings.get("charging") }); }
    else if (a === "open-settings") { ctx.launch("settings", t.getAttribute("data-page") ? { page: t.getAttribute("data-page") } : undefined); return; }
    after();
  });
  panel.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    const name = t.getAttribute?.("data-slider");
    if (name !== "volume" && name !== "brightness") return;
    const v = Number(t.value);
    t.style.setProperty("--val", v + "%");
    if (name === "volume") { ctx.settings.set("volume", v); if (v > 0 && ctx.settings.get("muted")) ctx.settings.set("muted", false); }
    else ctx.settings.set("brightness", v);
    ctx.record("system.slider", { id: name, value: v });
    after();
  });
}

/** Brings tiles, sliders and the battery line up to date without replacing nodes (so a slider being dragged keeps working). */
export function updateQuick(panel: HTMLElement, ctx: ShellCtx): void {
  const byId = new Map(tiles(ctx).map((t) => [t.id, t]));
  for (const b of Array.from(panel.querySelectorAll('[data-action="tile"]'))) {
    const t = byId.get(b.getAttribute("data-tile") ?? ""); if (!t) continue;
    setAttr(b, "aria-pressed", String(t.on)); setAttr(b, "aria-checked", String(t.on));
    setText(b.querySelector(".sd-sys-tile-sub"), t.sub);
    const ico = b.querySelector(".sd-sys-tile-ico"); const want = svg(t.icon, 20);
    if (ico && ico.getAttribute("data-icon") !== t.icon) { ico.innerHTML = want; ico.setAttribute("data-icon", t.icon); }
  }
  const s = ctx.settings;
  for (const name of ["volume", "brightness"] as const) {
    const row = panel.querySelector(`[data-row="${name}"]`); if (!row) continue;
    const input = row.querySelector("input") as HTMLInputElement | null;
    const shown = name === "volume" && s.get("muted") ? 0 : s.get(name);
    if (input && Number(input.value) !== shown && ctx.doc.activeElement !== input) { input.value = String(shown); input.style.setProperty("--val", shown + "%"); }
    if (name === "volume") {
      const mute = row.querySelector("[data-action=mute]");
      const kind = volumeKind(s.get("volume"), s.get("muted"));
      if (mute) { setAttr(mute, "aria-pressed", String(s.get("muted"))); setAttr(mute, "aria-label", s.get("muted") ? "Unmute" : "Mute"); if (mute.getAttribute("data-kind") !== kind) { mute.innerHTML = svg({ mute: "volume-mute", low: "volume-low", high: "volume" }[kind], 20); mute.setAttribute("data-kind", kind); } }
    }
  }
  const lvl = Math.round(s.get("battery")), ch = s.get("charging");
  const bi = panel.querySelector('[data-field="battery-ico"]'); if (bi) { const k = lvl + ":" + ch; if (bi.getAttribute("data-k") !== k) { bi.innerHTML = batterySvg(lvl, ch, 20); bi.setAttribute("data-k", k); } }
  setText(panel.querySelector('[data-field="battery-text"]'), batteryText(lvl, ch));
  const plug = panel.querySelector("[data-action=plug]"); if (plug) { setAttr(plug, "aria-pressed", String(ch)); setText(plug, ch ? "Unplug (simulated)" : "Plug in (simulated)"); }
}

// ---- calendar ----

const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function calendarHtml(ctx: ShellCtx, heading = true): string {
  const now = ctx.now();
  const grid = monthGrid(ctx.cal.year, ctx.cal.month, now);
  const days = grid.map((row) => row.map((c) => {
    const label = new Date(c.year, c.month, c.day);
    const sel = ctx.cal.selected === c.iso;
    return `<button type="button" class="sd-sys-day" role="gridcell" data-part="calendar-day" data-action="day" data-date="${c.iso}" data-today="${c.today}" data-in-month="${c.inMonth}"${sel ? ' aria-selected="true"' : ""}${c.today ? ' aria-current="date"' : ""} tabindex="${sel || (c.today && !ctx.cal.selected) ? 0 : -1}" aria-label="${esc(longDate(label) + ", " + c.year)}">${c.day}</button>`;
  }).join("")).join("");
  return `<section class="sd-sys-cal" data-part="calendar" data-month="${ctx.cal.year}-${String(ctx.cal.month + 1).padStart(2, "0")}" aria-label="Calendar">`
    + (heading ? `<div class="sd-sys-cal-today" data-part="calendar-today">${esc(longDate(now))}</div>` : "")
    + `<div class="sd-sys-cal-head"><div class="sd-sys-cal-title" data-part="calendar-title" aria-live="polite">${esc(monthTitle(ctx.cal.year, ctx.cal.month))}</div>`
    + `<div class="sd-sys-cal-nav"><button type="button" class="sd-sys-icon-btn" data-part="calendar-prev" data-action="cal-prev" aria-label="Previous month">${svg("chevron-up", 16)}</button>`
    + `<button type="button" class="sd-sys-icon-btn" data-part="calendar-next" data-action="cal-next" aria-label="Next month">${svg("chevron-down", 16)}</button></div></div>`
    + `<div class="sd-sys-cal-dow" aria-hidden="true">${DOW.map((d) => `<span>${d}</span>`).join("")}</div><div class="sd-sys-cal-grid" role="grid" aria-label="${esc(monthTitle(ctx.cal.year, ctx.cal.month))}">${days}</div></section>`;
}

/** Moves the visible month by `delta` months (and keeps the grid's focus where it was). */
export function shiftMonth(ctx: ShellCtx, delta: number): void {
  const d = new Date(ctx.cal.year, ctx.cal.month + delta, 1);
  ctx.cal.year = d.getFullYear(); ctx.cal.month = d.getMonth();
}

export function resetCalendar(ctx: ShellCtx): void { const n = ctx.now(); ctx.cal.year = n.getFullYear(); ctx.cal.month = n.getMonth(); ctx.cal.selected = ""; }

export function bindCalendar(panel: HTMLElement, ctx: ShellCtx, redraw: () => void): void {
  panel.addEventListener("click", (e) => {
    const t = (e.target as Element).closest?.("[data-action]") as HTMLElement | null;
    if (!t || !panel.contains(t)) return;
    const a = t.getAttribute("data-action");
    if (a === "cal-prev") { shiftMonth(ctx, -1); redraw(); }
    else if (a === "cal-next") { shiftMonth(ctx, 1); redraw(); }
    else if (a === "day") {
      const iso = t.getAttribute("data-date") ?? ""; ctx.cal.selected = iso;
      if (t.getAttribute("data-in-month") === "false") { const [y, m] = iso.split("-").map(Number); ctx.cal.year = y; ctx.cal.month = m - 1; }
      redraw();
      (panel.querySelector(`[data-date="${iso}"][data-in-month="true"]`) as HTMLElement | null)?.focus();
    }
  });
  panel.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.getAttribute?.("data-part") !== "calendar-day") return;
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    const [y, m, d] = (t.getAttribute("data-date") ?? "").split("-").map(Number);
    const n = new Date(y, m - 1, d + step);
    const iso = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    ctx.cal.selected = iso; ctx.cal.year = n.getFullYear(); ctx.cal.month = n.getMonth();
    redraw();
    (panel.querySelector(`[data-date="${iso}"][data-in-month="true"]`) as HTMLElement | null)?.focus();
  });
}

// ---- notifications ----

export function notifHtml(ctx: ShellCtx, title: string): string {
  const items = ctx.notif.list(), now = ctx.now().getTime();
  const rows = items.map((n) => `<li class="sd-sys-notif" data-part="notification-item" data-notification-id="${esc(n.id)}" data-active="${n.active}">`
    + `<button type="button" class="sd-sys-notif-main" data-part="notification-open" data-action="notif-open" data-id="${esc(n.id)}" aria-label="${esc(n.body ? n.title + ". " + n.body : n.title)}"><span class="sd-sys-notif-title">${esc(n.title)}</span>${n.body ? `<span class="sd-sys-notif-body">${esc(n.body)}</span>` : ""}<span class="sd-sys-notif-time">${esc(ago(n.t, now))}</span></button>`
    + `<button type="button" class="sd-sys-icon-btn sd-sys-notif-x" data-part="notification-dismiss" data-action="notif-dismiss" data-id="${esc(n.id)}" aria-label="Dismiss notification">${svg("close", 14)}</button></li>`).join("");
  return `<section class="sd-sys-notifs" data-part="notification-centre" aria-label="${esc(title)}">`
    + `<header class="sd-sys-notifs-head"><h2 class="sd-sys-h">${esc(title)}</h2><button type="button" class="sd-sys-link" data-part="clear-notifications" data-action="notif-clear"${items.length ? "" : " disabled"}>Clear all</button></header>`
    + (items.length ? `<ul class="sd-sys-notif-list">${rows}</ul>` : `<p class="sd-sys-empty" data-part="notifications-empty">No new notifications</p>`) + `</section>`;
}

export function bindNotif(panel: HTMLElement, ctx: ShellCtx, redraw: () => void): void {
  panel.addEventListener("click", (e) => {
    const t = (e.target as Element).closest?.("[data-action]") as HTMLElement | null;
    if (!t || !panel.contains(t)) return;
    const a = t.getAttribute("data-action"), id = t.getAttribute("data-id") ?? "";
    if (a === "notif-clear") { ctx.notif.clear(); redraw(); }
    else if (a === "notif-dismiss") { ctx.notif.dismiss(id); redraw(); }
    else if (a === "notif-open") { ctx.notif.open(id); redraw(); }
  });
}

// ---- app tiles ----

export function appTileHtml(a: AppEntry, extra = ""): string {
  return `<button type="button" class="sd-sys-app-tile" data-part="app-tile" data-app-id="${esc(a.id)}" data-action="launch" aria-label="${esc(a.name)}"${extra}><span class="sd-sys-app-ico">${appIcon(a)}</span><span class="sd-sys-app-name">${esc(a.name)}</span></button>`;
}

/** Arrow keys move through the focusable app tiles of a container laid out in `cols` columns. */
export function bindGridKeys(container: HTMLElement, cols: () => number, selector: string, onFirstUp?: () => void): void {
  container.addEventListener("keydown", (e) => {
    const key = e.key;
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
    const items = Array.from(container.querySelectorAll(selector)) as HTMLElement[];
    const i = items.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    const c = cols();
    if (key === "ArrowUp" && i - c < 0) { onFirstUp?.(); return; }
    const n = gridMove(i, key, c, items.length);
    items[n]?.focus();
  });
}

export const statusIcons = (ctx: ShellCtx) => {
  const s = ctx.settings, w = wifiState(s);
  return { wifi: w === "on" ? "wifi" : w === "airplane" ? "airplane" : "wifi-off", volume: ({ mute: "volume-mute", low: "volume-low", high: "volume" } as const)[volumeKind(s.get("volume"), s.get("muted"))] };
};
