// The GNOME-like shell: top bar with Activities, a centred clock that opens calendar and notifications, a system menu at the right,
// the Activities overview with window thumbnails and the app grid, and a dash at the bottom.
import { batterySvg, svg } from "./icons.ts";
import { bindCalendar, bindGridKeys, bindNotif, bindQuick, appTileHtml, calendarHtml, notifHtml, resetCalendar, sliderHtml, statusIcons, tileHtml, tiles, updateQuick, appIcon } from "./shared.ts";
import { clockParts, matchApps } from "./pure.ts";
import { esc, mk, setAttr, setText } from "./ui.ts";
import type { Panel, ShellCtx } from "./ui.ts";
import type { ShellInstance } from "./instance.ts";

export function buildLinuxShell(ctx: ShellCtx): ShellInstance {
  const { doc, host, slots } = ctx;
  const own: HTMLElement[] = [];
  const keep = <T extends HTMLElement>(e: T): T => { e.setAttribute("data-sys-owned", "true"); own.push(e); return e; };

  // ---- top bar ----
  const act = slots.start;
  act.innerHTML = `<span class="sd-sys-act-label">Activities</span>`;
  setAttr(act, "aria-label", "Activities"); setAttr(act, "aria-haspopup", "dialog"); setAttr(act, "aria-expanded", "false");
  const menuBtn = keep(mk(doc, `<button type="button" class="sd-sys-sysmenu" data-part="system-menu-button" aria-haspopup="dialog" aria-expanded="false" aria-label="System menu"></button>`));
  slots.panel.appendChild(menuBtn);
  slots.clock.setAttribute("aria-haspopup", "dialog"); slots.clock.setAttribute("aria-expanded", "false");

  let lastMenu = "";
  function drawMenuBtn() {
    const s = ctx.settings, ic = statusIcons(ctx), lvl = Math.round(s.get("battery")), ch = s.get("charging");
    const k = [ic.wifi, ic.volume, lvl, ch].join(); if (k === lastMenu) return; lastMenu = k;
    menuBtn.innerHTML = `<span class="sd-sys-st">${svg(ic.wifi, 16)}</span><span class="sd-sys-st">${svg(ic.volume, 16)}</span><span class="sd-sys-st">${batterySvg(lvl, ch, 16)}</span><span class="sd-sys-st">${svg("power", 14)}</span>`;
  }
  let lastClock = "";
  function drawClock(date: Date) {
    const c = clockParts("linux", date);
    const unread = ctx.notif.count();
    const k = c.time + c.date + unread; if (k === lastClock) return; lastClock = k;
    setText(slots.clock.querySelector('[data-part="clock-time"]'), c.time);
    setText(slots.clock.querySelector('[data-part="clock-date"]'), c.date);
    setAttr(slots.clock, "aria-label", `${c.date} ${c.time}${unread ? `, ${unread} notification${unread === 1 ? "" : "s"}` : ""}`);
    setAttr(slots.clock, "data-unread", unread ? "true" : "false");
  }

  // ---- dash: apps plus a button for the app grid at the end ----
  const dash = slots.bar.querySelector("[data-part=taskbar], [data-part=dock]") as HTMLElement;
  const showApps = keep(mk(doc, `<button type="button" class="sd-taskbar-item sd-sys-show-apps" data-part="show-apps" aria-haspopup="dialog" aria-expanded="false" aria-label="Show applications" data-tip="Show applications"><span class="sd-taskbar-icon sd-sys-icon" aria-hidden="true">${svg("grid", 26)}</span></button>`));
  showApps.style.order = "1000";
  const sep = keep(mk(doc, `<div class="sd-sys-dock-sep" role="separator" aria-hidden="true"></div>`)); sep.style.order = "999";
  dash.appendChild(sep); dash.appendChild(showApps);

  // ---- system menu ----
  function systemMenu(): Panel {
    const t = tiles(ctx), by = (id: string) => tileHtml(t.find((x) => x.id === id)!);
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-sysm" data-part="system-menu" role="dialog" aria-label="System menu">`
      + `<div class="sd-sys-sysm-top"><div class="sd-sys-battery" data-part="qs-battery"><span class="sd-sys-battery-ico" data-field="battery-ico"></span><span class="sd-sys-battery-text" data-field="battery-text"></span></div><span class="sd-sys-sysm-gap"></span>`
      + `<button type="button" class="sd-sys-icon-btn" data-part="sysm-screenshot" data-action="shot" aria-label="Screenshot">${svg("screenshot", 18)}</button>`
      + `<button type="button" class="sd-sys-icon-btn" data-part="qs-settings" data-action="open-settings" aria-label="Settings">${svg("sliders", 18)}</button>`
      + `<button type="button" class="sd-sys-icon-btn" data-part="sysm-lock" data-action="lock" aria-label="Lock">${svg("lock", 18)}</button>`
      + `<button type="button" class="sd-sys-icon-btn" data-part="sysm-power" data-action="power-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Power Off / Log Out">${svg("power", 18)}</button></div>`
      + `<div class="sd-sys-sysm-sliders">${sliderHtml("volume", ctx)}${sliderHtml("brightness", ctx)}</div>`
      + `<div class="sd-sys-sysm-tiles">${["wifi", "bluetooth", "night-light", "dark", "airplane", "focus"].map(by).join("")}</div>`
      + `<div class="sd-sys-qs-foot"><button type="button" class="sd-sys-link" data-part="qs-plug" data-action="plug">Plug in (simulated)</button></div></div>`);
    bindQuick(el, ctx, () => { updateQuick(el, ctx); drawMenuBtn(); });
    el.addEventListener("click", (e) => {
      const t2 = (e.target as Element).closest?.("[data-action]") as HTMLElement | null; if (!t2) return;
      const a = t2.getAttribute("data-action");
      if (a === "lock") ctx.power("lock");
      else if (a === "shot") { ctx.record("system.screenshot"); ctx.flyouts.close(); void host.notifications.show({ title: "Screenshot taken", body: "Saved to Pictures (simulated)", timeoutMs: 4000 }); }
      else if (a === "power-menu") {
        const open = t2.getAttribute("aria-expanded") === "true";
        for (const m of Array.from(el.querySelectorAll(".sd-sys-menu"))) m.remove();
        t2.setAttribute("aria-expanded", String(!open));
        if (open) return;
        const m = mk(doc, `<div class="sd-sys-menu" data-part="power-menu" role="menu" aria-label="Power">${[["sleep", "Suspend", "sleep"], ["restart", "Restart…", "restart"], ["shutdown", "Power Off…", "power"], ["lock", "Log Out", "close"]].map(([id, l, i]) => `<button type="button" role="menuitem" class="sd-sys-menu-item" data-part="power-menu-item" data-action="power" data-power="${id}">${svg(i, 16)}<span>${l}</span></button>`).join("")}</div>`);
        el.querySelector(".sd-sys-sysm-top")!.after(m);
        (m.querySelector("button") as HTMLElement).focus();
      } else if (a === "power") ctx.power(t2.getAttribute("data-power") as "lock" | "sleep" | "restart" | "shutdown");
    });
    el.addEventListener("keydown", (e) => {
      const m = el.querySelector(".sd-sys-menu"); if (!m || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
      const items = Array.from(m.querySelectorAll("button")) as HTMLElement[]; const i = items.indexOf(doc.activeElement as HTMLElement);
      e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    });
    return { el, update: () => updateQuick(el, ctx), focus: () => (el.querySelector('[data-slider="volume"]') as HTMLElement | null)?.focus() };
  }

  // ---- calendar and notifications: two columns ----
  function calendar(): Panel {
    resetCalendar(ctx);
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-calfly" data-part="calendar-flyout" role="dialog" aria-label="Calendar and notifications"><div data-slot="notif"></div><div data-slot="cal"></div></div>`);
    const nSlot = el.querySelector("[data-slot=notif]") as HTMLElement, cSlot = el.querySelector("[data-slot=cal]") as HTMLElement;
    let sig = "", day = "";
    const dn = () => { nSlot.innerHTML = notifHtml(ctx, "Notifications") + `<button type="button" class="sd-sys-tile sd-sys-dnd" data-part="qs-tile" data-tile="focus" data-action="tile" role="switch" aria-checked="${ctx.settings.get("focus")}" aria-pressed="${ctx.settings.get("focus")}" aria-label="Do Not Disturb"><span class="sd-sys-tile-ico">${svg("focus", 18)}</span><span class="sd-sys-tile-text"><span class="sd-sys-tile-label">Do Not Disturb</span></span></button>`; };
    const dc = () => { cSlot.innerHTML = calendarHtml(ctx); };
    bindNotif(nSlot, ctx, () => { dn(); lastClock = ""; drawClock(ctx.now()); });
    bindQuick(nSlot, ctx, dn);
    bindCalendar(cSlot, ctx, dc); dn(); dc();
    return {
      el, focus: () => (cSlot.querySelector('[data-part=calendar-day][tabindex="0"]') as HTMLElement | null)?.focus(),
      update() {
        const n = ctx.now(), s = ctx.notif.list().map((x) => x.id + x.active).join() + Math.floor(n.getTime() / 60000) + ctx.settings.get("focus");
        if (s !== sig) { sig = s; dn(); }
        const d = n.toDateString(); if (day && d !== day) { resetCalendar(ctx); dc(); } day = d;
      },
    };
  }

  // ---- Activities overview ----
  function overview(): Panel {
    const el = mk(doc, `<div class="sd-sys-overview" data-part="activities" role="dialog" aria-label="Activities overview">`
      + `<div class="sd-sys-ov-search">${svg("search", 16)}<input type="text" data-part="activities-search" placeholder="Type to search" aria-label="Type to search" autocomplete="off" spellcheck="false"></div>`
      + `<div class="sd-sys-ov-windows" data-part="activities-windows" aria-label="Open windows"></div>`
      + `<div class="sd-sys-ov-grid" data-part="activities-grid" role="list"></div></div>`);
    const input = el.querySelector("input") as HTMLInputElement, wins = el.querySelector(".sd-sys-ov-windows") as HTMLElement, grid = el.querySelector(".sd-sys-ov-grid") as HTMLElement;
    let q = "";
    const drawWins = () => {
      const list = host.windows.list({ system: true }).filter((w) => w.visible);
      wins.hidden = !!q.trim();
      wins.innerHTML = list.length ? list.map((w) => {
        const app = ctx.apps().find((a) => a.id === w.appId);
        return `<button type="button" class="sd-sys-thumb" data-part="window-thumbnail" data-app-id="${esc(w.appId ?? "")}" data-action="focus-window" data-window-id="${esc(w.id)}" aria-label="${esc(w.title)}"><span class="sd-sys-thumb-view" aria-hidden="true">${app ? `<span class="sd-sys-thumb-ico">${appIcon(app)}</span>` : ""}</span><span class="sd-sys-thumb-cap">${esc(w.title)}</span></button>`;
      }).join("") : `<p class="sd-sys-empty">No windows open</p>`;
    };
    const drawGrid = () => {
      const r = matchApps(ctx.apps(), q);
      grid.innerHTML = r.length ? r.map((a, i) => appTileHtml(a, i === 0 && q ? ' data-selected="true"' : "")).join("") : `<p class="sd-sys-empty">No results</p>`;
    };
    el.addEventListener("click", (e) => {
      const t = (e.target as Element).closest?.("[data-action]") as HTMLElement | null;
      if (t?.getAttribute("data-action") === "launch") ctx.launch(t.getAttribute("data-app-id") ?? "");
      else if (t?.getAttribute("data-action") === "focus-window") { const id = t.getAttribute("data-window-id") ?? ""; ctx.flyouts.close(); host.windows.focus(id); }
      else if (!(e.target as Element).closest(".sd-sys-ov-search, .sd-sys-app-tile")) ctx.flyouts.close();
    });
    input.addEventListener("input", () => { q = input.value; drawWins(); drawGrid(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { const f = grid.querySelector("[data-part=app-tile]") as HTMLElement | null; if (f) { e.preventDefault(); ctx.launch(f.getAttribute("data-app-id") ?? ""); } }
      else if (e.key === "ArrowDown") { e.preventDefault(); (grid.querySelector("[data-part=app-tile]") as HTMLElement | null)?.focus(); }
    });
    el.addEventListener("keydown", (e) => { const t = e.target as HTMLElement; if (t !== input && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) input.focus(); }, true);
    bindGridKeys(grid, () => 6, "[data-part=app-tile]", () => input.focus());
    drawWins(); drawGrid();
    return { el, focus: () => input.focus() };
  }

  const toggleOverview = () => ctx.flyouts.toggle("start", overview, { layer: "full", trigger: act });
  act.addEventListener("click", toggleOverview);
  showApps.addEventListener("click", () => ctx.flyouts.toggle("start", overview, { layer: "full", trigger: showApps }));
  menuBtn.addEventListener("click", () => ctx.flyouts.toggle("quick-settings", systemMenu, { trigger: menuBtn }));
  slots.clock.addEventListener("click", () => ctx.flyouts.toggle("calendar", calendar, { trigger: slots.clock }));
  drawMenuBtn(); drawClock(ctx.now());
  return {
    toggle(name) { if (name === "start") toggleOverview(); else if (name === "quick-settings") ctx.flyouts.toggle("quick-settings", systemMenu, { trigger: menuBtn }); else if (name === "calendar") ctx.flyouts.toggle("calendar", calendar, { trigger: slots.clock }); },
    update() { drawMenuBtn(); drawClock(ctx.now()); },
    tick(now) { drawClock(now); ctx.flyouts.update(); },
    dispose() {
      for (const e of own) e.remove();
      act.innerHTML = ""; for (const a of ["aria-haspopup", "aria-expanded", "aria-label"]) act.removeAttribute(a);
      for (const a of ["aria-haspopup", "aria-expanded", "data-unread"]) slots.clock.removeAttribute(a);
    },
  };
}
