// The macOS-like shell: menu bar status items, Control Centre, notification centre with a calendar widget, Dock and Launchpad.
import type { MenuItem } from "../../types.ts";
import { toLocal } from "../../host/dom.ts";
import { batterySvg, svg } from "./icons.ts";
import { bindCalendar, bindGridKeys, bindNotif, bindQuick, appTileHtml, batteryHtml, calendarHtml, notifHtml, resetCalendar, sliderHtml, statusIcons, tileHtml, tiles, updateQuick } from "./shared.ts";
import { clockParts, matchApps } from "./pure.ts";
import { NETWORK_NAME, mk, setAttr, setText } from "./ui.ts";
import type { Panel, ShellCtx } from "./ui.ts";
import type { ShellInstance } from "./instance.ts";

export function buildMacShell(ctx: ShellCtx): ShellInstance {
  const { doc, host, slots } = ctx;
  const own: HTMLElement[] = [];
  const keep = <T extends HTMLElement>(e: T): T => { e.setAttribute("data-sys-owned", "true"); own.push(e); return e; };

  const popupBelow = (btn: HTMLElement, items: MenuItem[]) => {
    const r = btn.getBoundingClientRect();
    const at = toLocal(ctx.root, { x: r.left, y: r.bottom });
    btn.setAttribute("aria-expanded", "true");
    void host.menu.popup(items, { x: at.x, y: at.y }).then(() => btn.setAttribute("aria-expanded", "false"));
  };

  // ---- menu bar: system menu at the left, status items at the right ----
  const sys = keep(mk(doc, `<button type="button" class="sd-sys-mb-btn sd-sys-mb-system" data-part="system-menu-button" aria-haspopup="menu" aria-expanded="false" aria-label="System menu">${svg("grid", 16)}</button>`));
  slots.menuBar.insertBefore(sys, slots.menuBar.firstChild);
  sys.addEventListener("click", () => {
    ctx.flyouts.close();
    popupBelow(sys, [
      { label: "About This Computer", click: () => { void host.dialog.message({ type: "info", title: "About This Computer", message: String(ctx.settings.get("deviceName")), detail: `Simulated macOS desktop by Shipvo. Everything here is drawn in the browser; no real computer is involved.`, buttons: ["OK"] }); } },
      { type: "separator" },
      { label: "System Settings…", click: () => ctx.launch("settings") },
      { type: "separator" },
      { label: "Lock Screen", click: () => ctx.power("lock") },
      { label: "Sleep", click: () => ctx.power("sleep") },
      { label: "Restart…", click: () => ctx.power("restart") },
      { label: "Shut Down…", click: () => ctx.power("shutdown") },
    ]);
  });

  const mkStatus = (item: string, label: string, html: string) => keep(mk(doc, `<button type="button" class="sd-sys-mb-btn" data-part="status-item" data-item="${item}" aria-label="${label}" aria-haspopup="menu" aria-expanded="false">${html}</button>`));
  const spot = mkStatus("search", "Search", svg("search", 16));
  const wifi = mkStatus("wifi", "Wi-Fi", "");
  const bat = mkStatus("battery", "Battery", "");
  const cc = mkStatus("control-centre", "Control Centre", svg("controls", 16));
  cc.setAttribute("aria-haspopup", "dialog");
  for (const b of [spot, wifi, bat, cc]) slots.panel.insertBefore(b, slots.clock);
  slots.clock.setAttribute("aria-haspopup", "dialog"); slots.clock.setAttribute("aria-expanded", "false");

  let lastStatus = "";
  function drawStatus() {
    const s = ctx.settings, ic = statusIcons(ctx), lvl = Math.round(s.get("battery")), ch = s.get("charging");
    const k = [ic.wifi, lvl, ch].join();
    if (k === lastStatus) return; lastStatus = k;
    wifi.innerHTML = svg(ic.wifi, 16);
    bat.innerHTML = `<span class="sd-sys-mb-pct">${lvl}%</span>${batterySvg(lvl, ch, 18)}`;
    setAttr(bat, "aria-label", `Battery ${lvl}%${ch ? ", charging" : ""}`);
  }
  wifi.addEventListener("click", () => {
    ctx.flyouts.close();
    const on = ctx.settings.get("wifi") && !ctx.settings.get("airplane");
    popupBelow(wifi, [
      { label: "Wi-Fi", type: "checkbox", checked: on, click: () => { ctx.settings.set("airplane", false); ctx.settings.set("wifi", !on); ctx.record("system.toggle", { id: "wifi", on: !on }); } },
      { type: "separator" },
      { label: on ? NETWORK_NAME : "No network", type: "checkbox", checked: on, enabled: false },
      { type: "separator" },
      { label: "Wi-Fi Settings…", click: () => ctx.launch("settings", { page: "network" }) },
    ]);
  });
  bat.addEventListener("click", () => {
    ctx.flyouts.close();
    const lvl = Math.round(ctx.settings.get("battery")), ch = ctx.settings.get("charging");
    popupBelow(bat, [
      { label: `Battery: ${lvl}%`, enabled: false },
      { label: ch ? "Power Source: Power Adapter (simulated)" : "Power Source: Battery", enabled: false },
      { type: "separator" },
      { label: ch ? "Unplug (simulated)" : "Plug in (simulated)", click: () => { ctx.settings.set("charging", !ch); ctx.record("system.toggle", { id: "charging", on: !ch }); } },
      { label: "Battery Settings…", click: () => ctx.launch("settings") },
    ]);
  });
  spot.addEventListener("click", () => ctx.flyouts.toggle("start", launchpad, { layer: "full", trigger: spot }));

  let lastClock = "";
  function drawClock(date: Date) {
    const c = clockParts("mac", date);
    const k = c.time + c.date; if (k === lastClock) return; lastClock = k;
    setText(slots.clock.querySelector('[data-part="clock-time"]'), c.time);
    setText(slots.clock.querySelector('[data-part="clock-date"]'), c.date);
    setAttr(slots.clock, "aria-label", `${c.date} ${c.time}`);
  }

  // ---- the Dock: Launchpad first, then pinned and running apps, a divider and the Trash ----
  const dock = slots.bar.querySelector("[data-part=dock], [data-part=taskbar]") as HTMLElement;
  const lpBtn = keep(mk(doc, `<button type="button" class="sd-taskbar-item sd-sys-dock-lp" data-part="launchpad-button" aria-haspopup="dialog" aria-expanded="false" aria-label="Launchpad" data-tip="Launchpad"><span class="sd-taskbar-icon sd-sys-icon" aria-hidden="true">${svg("grid", 28)}</span></button>`));
  lpBtn.style.order = "-1";
  const sep = keep(mk(doc, `<div class="sd-sys-dock-sep" role="separator" aria-hidden="true"></div>`)); sep.style.order = "900";
  const trash = keep(mk(doc, `<button type="button" class="sd-taskbar-item sd-sys-dock-trash" data-part="dock-trash" aria-label="Trash" data-tip="Trash"><span class="sd-taskbar-icon sd-sys-icon" aria-hidden="true">${svg("trash", 28)}</span></button>`)); trash.style.order = "1000";
  dock.appendChild(lpBtn); dock.appendChild(sep); dock.appendChild(trash);
  lpBtn.addEventListener("click", () => ctx.flyouts.toggle("start", launchpad, { layer: "full", trigger: lpBtn }));
  trash.addEventListener("click", () => ctx.launch("files", { place: "trash" }));
  // The user's own app can be hidden behind a pinned system app of the same name; nothing to do here.

  // ---- Launchpad ----
  function launchpad(): Panel {
    const el = mk(doc, `<div class="sd-sys-launchpad" data-part="launchpad" role="dialog" aria-label="Launchpad">`
      + `<div class="sd-sys-lp-search">${svg("search", 14)}<input type="text" data-part="launchpad-search" placeholder="Search" aria-label="Search apps" autocomplete="off" spellcheck="false"></div>`
      + `<div class="sd-sys-lp-grid" data-part="launchpad-grid" role="list"></div><div class="sd-sys-lp-dots" aria-hidden="true"><span></span></div></div>`);
    const grid = el.querySelector(".sd-sys-lp-grid") as HTMLElement, input = el.querySelector("input") as HTMLInputElement;
    let q = "";
    const draw = () => {
      const r = matchApps(ctx.apps(), q);
      grid.innerHTML = r.length ? r.map((a, i) => appTileHtml(a, i === 0 && q ? ' data-selected="true"' : "")).join("") : `<p class="sd-sys-empty">No results</p>`;
    };
    el.addEventListener("click", (e) => {
      const t = (e.target as Element).closest?.("[data-action=launch]");
      if (t) ctx.launch(t.getAttribute("data-app-id") ?? "");
      else if (!(e.target as Element).closest(".sd-sys-lp-search")) ctx.flyouts.close();
    });
    input.addEventListener("input", () => { q = input.value; draw(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { const f = grid.querySelector("[data-part=app-tile]") as HTMLElement | null; if (f) { e.preventDefault(); ctx.launch(f.getAttribute("data-app-id") ?? ""); } }
      else if (e.key === "ArrowDown") { e.preventDefault(); (grid.querySelector("[data-part=app-tile]") as HTMLElement | null)?.focus(); }
    });
    el.addEventListener("keydown", (e) => { const t = e.target as HTMLElement; if (t !== input && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) input.focus(); }, true);
    bindGridKeys(grid, () => 7, "[data-part=app-tile]", () => input.focus());
    draw();
    return { el, focus: () => input.focus() };
  }

  // ---- Control Centre ----
  function controlCentre(): Panel {
    const t = tiles(ctx), by = (id: string) => tileHtml(t.find((x) => x.id === id)!);
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-cc" data-part="control-centre" role="dialog" aria-label="Control Centre">`
      + `<div class="sd-sys-cc-top"><div class="sd-sys-cc-card sd-sys-cc-net">${by("wifi")}${by("bluetooth")}${by("airplane")}</div><div class="sd-sys-cc-side">${by("focus")}${by("dark")}</div></div>`
      + `<div class="sd-sys-cc-card sd-sys-cc-one">${by("night-light")}</div>`
      + `<div class="sd-sys-cc-card"><div class="sd-sys-cc-cap">Display</div>${sliderHtml("brightness", ctx)}</div>`
      + `<div class="sd-sys-cc-card"><div class="sd-sys-cc-cap">Sound</div>${sliderHtml("volume", ctx)}</div>`
      + `<div class="sd-sys-qs-foot">${batteryHtml(ctx)}<button type="button" class="sd-sys-link" data-part="qs-settings" data-action="open-settings">System Settings…</button></div></div>`);
    bindQuick(el, ctx, () => { updateQuick(el, ctx); drawStatus(); });
    return { el, update: () => updateQuick(el, ctx), focus: () => (el.querySelector("button") as HTMLElement | null)?.focus() };
  }

  // ---- notification centre ----
  function notificationCentre(): Panel {
    resetCalendar(ctx);
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-calfly" data-part="notification-flyout" role="dialog" aria-label="Notification Centre"><div data-slot="notif"></div><div data-slot="cal" class="sd-sys-widget"></div></div>`);
    const nSlot = el.querySelector("[data-slot=notif]") as HTMLElement, cSlot = el.querySelector("[data-slot=cal]") as HTMLElement;
    let sig = "", day = "";
    const dn = () => { nSlot.innerHTML = notifHtml(ctx, "Notification Centre"); }, dc = () => { cSlot.innerHTML = calendarHtml(ctx, false); };
    bindNotif(nSlot, ctx, dn); bindCalendar(cSlot, ctx, dc); dn(); dc();
    return {
      el, focus: () => (cSlot.querySelector('[data-part=calendar-day][tabindex="0"]') as HTMLElement | null)?.focus(),
      update() {
        const n = ctx.now(), s = ctx.notif.list().map((x) => x.id + x.active).join() + Math.floor(n.getTime() / 60000);
        if (s !== sig) { sig = s; dn(); }
        const d = n.toDateString(); if (day && d !== day) { resetCalendar(ctx); dc(); } day = d;
      },
    };
  }

  cc.addEventListener("click", () => ctx.flyouts.toggle("quick-settings", controlCentre, { trigger: cc }));
  slots.clock.addEventListener("click", () => ctx.flyouts.toggle("calendar", notificationCentre, { trigger: slots.clock }));
  drawStatus(); drawClock(ctx.now());
  return {
    toggle(name) { if (name === "start") ctx.flyouts.toggle("start", launchpad, { layer: "full", trigger: lpBtn }); else if (name === "quick-settings") ctx.flyouts.toggle("quick-settings", controlCentre, { trigger: cc }); else if (name === "calendar") ctx.flyouts.toggle("calendar", notificationCentre, { trigger: slots.clock }); },
    update() { drawStatus(); drawClock(ctx.now()); },
    tick(now) { drawClock(now); ctx.flyouts.update(); },
    dispose() { for (const e of own) e.remove(); for (const a of ["aria-haspopup", "aria-expanded"]) slots.clock.removeAttribute(a); },
  };
}
