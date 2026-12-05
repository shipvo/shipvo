// The Windows-like shell: centred taskbar with Start and search, Start menu, tray with quick settings, clock with calendar and notifications.
import { batterySvg, startGlyph, svg } from "./icons.ts";
import { bindCalendar, bindNotif, bindQuick, bindGridKeys, appIcon, appTileHtml, batteryHtml, calendarHtml, notifHtml, resetCalendar, sliderHtml, statusIcons, tileHtml, tiles, updateQuick } from "./shared.ts";
import { clockParts, matchApps } from "./pure.ts";
import { esc, mk, setAttr, setText } from "./ui.ts";
import type { Panel, ShellCtx } from "./ui.ts";
import type { ShellInstance } from "./instance.ts";

export function buildWindowsShell(ctx: ShellCtx): ShellInstance {
  const { doc, host, slots } = ctx;
  const own: HTMLElement[] = [];
  const keep = <T extends HTMLElement>(e: T): T => { e.setAttribute("data-sys-owned", "true"); own.push(e); return e; };

  // ---- the bar: Start, search, then the host's items ----
  const start = slots.start;
  start.innerHTML = `<span class="sd-sys-start-glyph">${startGlyph(22)}</span>`;
  setAttr(start, "aria-haspopup", "dialog"); setAttr(start, "aria-expanded", "false"); setAttr(start, "aria-label", "Start");
  slots.bar.insertBefore(start, slots.bar.firstChild);
  const search = keep(mk(doc, `<button type="button" class="sd-sys-search" data-part="taskbar-search" aria-haspopup="dialog" aria-expanded="false" aria-label="Search">${svg("search", 16)}<span>Search</span></button>`));
  slots.bar.insertBefore(search, slots.bar.querySelector("[data-part=taskbar]"));

  // ---- the panel: overflow, tray (the host's), status cluster, clock, show desktop ----
  const overflow = keep(mk(doc, `<button type="button" class="sd-sys-tray-btn sd-sys-overflow" data-part="tray-overflow" aria-haspopup="dialog" aria-expanded="false" aria-label="Show hidden icons">${svg("chevron-up", 16)}</button>`));
  const cluster = keep(mk(doc, `<button type="button" class="sd-sys-tray-btn sd-sys-cluster" data-part="status-cluster" aria-haspopup="dialog" aria-expanded="false" aria-label="Quick settings: network, volume and battery"></button>`));
  const sliver = keep(mk(doc, `<button type="button" class="sd-sys-sliver" data-part="show-desktop" aria-label="Show desktop" title="Show desktop"></button>`));
  slots.panel.insertBefore(overflow, slots.panel.firstChild);
  slots.panel.insertBefore(cluster, slots.clock);
  slots.panel.appendChild(sliver);

  let lastCluster = "";
  function drawCluster() {
    const s = ctx.settings, ic = statusIcons(ctx), lvl = Math.round(s.get("battery")), ch = s.get("charging");
    const k = [ic.wifi, ic.volume, lvl, ch].join();
    if (k === lastCluster) return;
    lastCluster = k;
    cluster.innerHTML = `<span class="sd-sys-st">${svg(ic.wifi, 16)}</span><span class="sd-sys-st">${svg(ic.volume, 16)}</span><span class="sd-sys-st">${batterySvg(lvl, ch, 16)}</span>`;
  }

  let lastClock = "";
  function drawClock(date: Date) {
    const c = clockParts("windows", date);
    const unread = ctx.notif.count();
    const k = c.time + c.date + unread;
    if (k === lastClock) return;
    lastClock = k;
    setText(slots.clock.querySelector('[data-part="clock-time"]'), c.time);
    setText(slots.clock.querySelector('[data-part="clock-date"]'), c.date);
    setAttr(slots.clock, "aria-label", `${c.time}, ${c.date}${unread ? `, ${unread} notification${unread === 1 ? "" : "s"}` : ""}`);
    setAttr(slots.clock, "data-unread", unread ? "true" : "false");
  }
  slots.clock.setAttribute("aria-haspopup", "dialog"); slots.clock.setAttribute("aria-expanded", "false");

  // ---- Start menu ----
  type StartState = { view: "pinned" | "all"; query: string; power: boolean; user: boolean };
  function startMenu(): Panel {
    const st: StartState = { view: "pinned", query: "", power: false, user: false };
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-start" data-part="start-menu" role="dialog" aria-label="Start">`
      + `<div class="sd-sys-start-search">${svg("search", 16)}<input type="text" data-part="start-search" placeholder="Search for apps" aria-label="Search for apps" autocomplete="off" spellcheck="false"></div>`
      + `<div class="sd-sys-start-body" data-field="body"></div>`
      + `<div class="sd-sys-start-foot"><button type="button" class="sd-sys-user" data-part="start-user" data-action="user-menu" aria-haspopup="menu" aria-expanded="false"><span class="sd-sys-avatar" aria-hidden="true">${esc(String(ctx.settings.get("userName")).slice(0, 1).toUpperCase())}</span><span>${esc(String(ctx.settings.get("userName")))}</span></button>`
      + `<button type="button" class="sd-sys-icon-btn sd-sys-power" data-part="start-power" data-action="power-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Power">${svg("power", 18)}</button></div></div>`);
    const body = el.querySelector("[data-field=body]") as HTMLElement;
    const input = el.querySelector("input") as HTMLInputElement;

    function results() { return matchApps(ctx.apps(), st.query); }
    function draw() {
      const apps = ctx.apps();
      if (st.query.trim()) {
        const r = results();
        body.innerHTML = `<div class="sd-sys-start-head"><h2 class="sd-sys-h">${r.length ? "Best match" : "No apps found"}</h2></div>`
          + `<div class="sd-sys-start-results" data-part="start-results" role="list">${r.map((a, i) => `<button type="button" class="sd-sys-app-row" role="listitem" data-part="app-tile" data-action="launch" data-app-id="${esc(a.id)}" aria-label="${esc(a.name)}"${i === 0 ? ' data-selected="true"' : ""}><span class="sd-sys-app-ico">${appIcon(a)}</span><span class="sd-sys-app-name">${esc(a.name)}</span><span class="sd-sys-app-kind">App</span></button>`).join("")}</div>`;
      } else if (st.view === "all") {
        const sorted = apps.slice().sort((a, b) => a.name.localeCompare(b.name));
        let letter = "";
        const rows = sorted.map((a) => { const l = a.name[0].toUpperCase(); const head = l !== letter ? `<div class="sd-sys-letter" aria-hidden="true">${l}</div>` : ""; letter = l; return `${head}<button type="button" class="sd-sys-app-row" role="listitem" data-part="app-tile" data-action="launch" data-app-id="${esc(a.id)}" aria-label="${esc(a.name)}"><span class="sd-sys-app-ico">${appIcon(a)}</span><span class="sd-sys-app-name">${esc(a.name)}</span></button>`; }).join("");
        body.innerHTML = `<div class="sd-sys-start-head"><h2 class="sd-sys-h">All apps</h2><button type="button" class="sd-sys-btn" data-part="start-back" data-action="back">${svg("chevron-left", 14)}Back</button></div><div class="sd-sys-start-all" data-part="start-all" role="list">${rows}</div>`;
      } else {
        const rec = (ctx.recent().map((id) => apps.find((a) => a.id === id)).filter(Boolean) as typeof apps).concat(apps).filter((a, i, arr) => arr.indexOf(a) === i).slice(0, 4);
        body.innerHTML = `<div class="sd-sys-start-head"><h2 class="sd-sys-h">Pinned</h2><button type="button" class="sd-sys-btn" data-part="start-all-apps" data-action="all">All apps${svg("chevron-right", 14)}</button></div>`
          + `<div class="sd-sys-start-grid" data-part="start-grid" role="list">${apps.map((a) => appTileHtml(a)).join("")}</div>`
          + `<div class="sd-sys-start-head"><h2 class="sd-sys-h">Recommended</h2></div>`
          + `<div class="sd-sys-start-rec" data-part="start-recommended" role="list">${rec.map((a) => `<button type="button" class="sd-sys-app-row" role="listitem" data-part="app-tile" data-action="launch" data-app-id="${esc(a.id)}" aria-label="${esc(a.name)}"><span class="sd-sys-app-ico">${appIcon(a)}</span><span class="sd-sys-rec-text"><span class="sd-sys-app-name">${esc(a.name)}</span><span class="sd-sys-app-kind">${ctx.recent().includes(a.id) ? "Recently opened" : "App"}</span></span></button>`).join("")}</div>`;
      }
    }
    function closeMenus() { for (const m of Array.from(el.querySelectorAll(".sd-sys-menu"))) m.remove(); for (const b of Array.from(el.querySelectorAll("[aria-haspopup=menu]"))) b.setAttribute("aria-expanded", "false"); }
    function menu(kind: "power" | "user", anchor: HTMLElement) {
      const had = anchor.getAttribute("aria-expanded") === "true";
      closeMenus();
      if (had) return;
      anchor.setAttribute("aria-expanded", "true");
      const items = kind === "power"
        ? [["sleep", "Sleep", "sleep"], ["shutdown", "Shut down", "power"], ["restart", "Restart", "restart"]]
        : [["settings", "Account settings", "user"], ["lock", "Lock", "lock"], ["signout", "Sign out", "close"]];
      const m = mk(doc, `<div class="sd-sys-menu" data-part="${kind}-menu" role="menu" aria-label="${kind === "power" ? "Power" : "User"}" data-kind="${kind}">${items.map(([id, label, icon]) => `<button type="button" role="menuitem" class="sd-sys-menu-item" data-part="${kind}-menu-item" data-action="${kind === "power" ? "power" : "user"}" data-power="${id}">${svg(icon, 16)}<span>${label}</span></button>`).join("")}</div>`);
      anchor.parentElement!.appendChild(m);
      (m.querySelector("button") as HTMLElement).focus();
    }
    el.addEventListener("click", (e) => {
      const t = (e.target as Element).closest?.("[data-action]") as HTMLElement | null;
      if (!t || !el.contains(t)) { closeMenus(); return; }
      const a = t.getAttribute("data-action");
      if (a === "launch") ctx.launch(t.getAttribute("data-app-id") ?? "");
      else if (a === "all") { st.view = "all"; draw(); (body.querySelector("[data-part=start-back]") as HTMLElement | null)?.focus(); }
      else if (a === "back") { st.view = "pinned"; draw(); (body.querySelector("[data-part=start-all-apps]") as HTMLElement | null)?.focus(); }
      else if (a === "power-menu") menu("power", t);
      else if (a === "user-menu") menu("user", t);
      else if (a === "power") { const p = t.getAttribute("data-power"); ctx.power(p === "sleep" ? "sleep" : p === "restart" ? "restart" : "shutdown"); }
      else if (a === "user") { const p = t.getAttribute("data-power"); if (p === "settings") ctx.launch("settings", { page: "about" }); else ctx.power("lock"); }
    });
    input.addEventListener("input", () => { st.query = input.value; closeMenus(); draw(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { const first = body.querySelector("[data-selected=true]") as HTMLElement | null; if (first) { e.preventDefault(); ctx.launch(first.getAttribute("data-app-id") ?? ""); } }
      else if (e.key === "ArrowDown") { e.preventDefault(); (body.querySelector("[data-part=app-tile]") as HTMLElement | null)?.focus(); }
    });
    el.addEventListener("keydown", (e) => {
      const m = el.querySelector(".sd-sys-menu");
      if (m && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        const items = Array.from(m.querySelectorAll("button")) as HTMLElement[]; const i = items.indexOf(doc.activeElement as HTMLElement);
        e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus(); return;
      }
      if (e.key === "Escape" && m) { e.stopPropagation(); e.preventDefault(); const a = m.parentElement?.querySelector("[aria-haspopup=menu]") as HTMLElement | null; closeMenus(); a?.focus(); return; }
      const t = e.target as HTMLElement;
      if (t !== input && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !(t.closest?.(".sd-sys-menu"))) input.focus();
    }, true);
    bindGridKeys(body, () => 6, ".sd-sys-start-grid [data-part=app-tile]", () => input.focus());
    bindGridKeys(body, () => 1, ".sd-sys-start-results [data-part=app-tile], .sd-sys-start-all [data-part=app-tile]", () => input.focus());
    draw();
    return { el, focus: () => input.focus(), update() { if (!st.query.trim() && st.view === "pinned") { /* running state is not shown in the menu */ } } };
  }

  // ---- Quick settings ----
  function quickSettings(): Panel {
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-qs" data-part="quick-settings" role="dialog" aria-label="Quick settings">`
      + `<div class="sd-sys-qs-tiles">${tiles(ctx).map((t) => tileHtml(t)).join("")}</div>`
      + `<div class="sd-sys-qs-sliders">${sliderHtml("brightness", ctx)}${sliderHtml("volume", ctx)}</div>`
      + `<div class="sd-sys-qs-foot">${batteryHtml(ctx)}<button type="button" class="sd-sys-icon-btn" data-part="qs-settings" data-action="open-settings" aria-label="All settings">${svg("sliders", 18)}</button></div></div>`);
    bindQuick(el, ctx, () => { updateQuick(el, ctx); drawCluster(); });
    return { el, update: () => updateQuick(el, ctx), focus: () => (el.querySelector("button") as HTMLElement | null)?.focus() };
  }

  // ---- Calendar and notifications ----
  function calendar(): Panel {
    resetCalendar(ctx);
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-calfly" data-part="calendar-flyout" role="dialog" aria-label="Notifications and calendar"><div data-slot="notif"></div><div data-slot="cal"></div></div>`);
    const notifSlot = el.querySelector("[data-slot=notif]") as HTMLElement, calSlot = el.querySelector("[data-slot=cal]") as HTMLElement;
    let sig = "", day = "";
    const drawNotif = () => { notifSlot.innerHTML = notifHtml(ctx, "Notifications"); };
    const drawCal = () => { calSlot.innerHTML = calendarHtml(ctx); };
    bindNotif(notifSlot, ctx, () => { drawNotif(); lastClock = ""; drawClock(ctx.now()); });
    bindCalendar(calSlot, ctx, drawCal);
    drawNotif(); drawCal();
    return {
      el, focus: () => (calSlot.querySelector('[data-part=calendar-day][tabindex="0"]') as HTMLElement | null)?.focus(),
      update() {
        const n = ctx.now(), s = ctx.notif.list().map((x) => x.id + x.active).join() + Math.floor(n.getTime() / 60000);
        if (s !== sig) { sig = s; drawNotif(); }
        const d = n.toDateString(); if (day && d !== day) { resetCalendar(ctx); drawCal(); } day = d;
      },
    };
  }

  function overflowPanel(): Panel {
    const items = host.tray.list();
    const el = mk(doc, `<div class="sd-sys-flyout sd-sys-overflow-pop" data-part="tray-overflow-panel" role="dialog" aria-label="Hidden icons">`
      + (items.length ? items.map((t) => `<button type="button" class="sd-sys-tray-btn" data-part="tray-overflow-item" data-action="tray" data-id="${esc(t.id)}" aria-label="${esc(t.tooltip || t.title || t.id)}" title="${esc(t.tooltip || t.title || t.id)}"><span class="sd-sys-tray-letter" aria-hidden="true">${esc((t.tooltip || t.title || t.id)[0]?.toUpperCase() ?? "?")}</span></button>`).join("") : `<p class="sd-sys-empty">No other icons</p>`) + `</div>`);
    el.addEventListener("click", (e) => { const t = (e.target as Element).closest?.("[data-action=tray]"); if (t) { ctx.flyouts.close(); void host.tray.simulate(t.getAttribute("data-id") ?? "", "click"); } });
    return { el, focus: () => (el.querySelector("button") as HTMLElement | null)?.focus() };
  }

  // ---- show desktop ----
  let hidden: string[] = [];
  sliver.addEventListener("click", () => {
    ctx.flyouts.close();
    const wins = host.windows.list({ system: true });
    const open = wins.filter((w) => w.visible && !w.minimized);
    if (open.length) { hidden = open.map((w) => w.id); for (const w of open) host.windows.minimize(w.id); ctx.record("system.show-desktop", { shown: true }); }
    else { for (const id of hidden) if (host.windows.get(id)) host.windows.restore(id); hidden = []; ctx.record("system.show-desktop", { shown: false }); }
  });

  const toggleStart = (focusSearch = false) => {
    ctx.flyouts.toggle("start", startMenu, { trigger: focusSearch ? search : start });
  };
  start.addEventListener("click", () => toggleStart());
  search.addEventListener("click", () => toggleStart(true));
  overflow.addEventListener("click", () => ctx.flyouts.toggle("overflow", overflowPanel, { trigger: overflow }));
  cluster.addEventListener("click", () => ctx.flyouts.toggle("quick-settings", quickSettings, { trigger: cluster }));
  slots.clock.addEventListener("click", () => ctx.flyouts.toggle("calendar", calendar, { trigger: slots.clock }));

  drawCluster(); drawClock(ctx.now());
  return {
    toggle(name) { if (name === "start") toggleStart(); else if (name === "quick-settings") ctx.flyouts.toggle("quick-settings", quickSettings, { trigger: cluster }); else if (name === "calendar") ctx.flyouts.toggle("calendar", calendar, { trigger: slots.clock }); },
    update() { drawCluster(); drawClock(ctx.now()); },
    tick(now) { drawClock(now); ctx.flyouts.update(); },
    dispose() {
      for (const e of own) e.remove();
      start.innerHTML = ""; for (const a of ["aria-haspopup", "aria-expanded", "aria-label"]) start.removeAttribute(a);
      ctx.root.appendChild(start);
      for (const a of ["aria-haspopup", "aria-expanded", "data-unread"]) slots.clock.removeAttribute(a);
    },
  };
}
