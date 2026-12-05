// The parts of the shell every OS uses: one-at-a-time flyouts, the notification centre's data, pinned items in the bar,
// desktop icons, the wallpaper context menu and the lock / power screens.
import type { DesktopHost, DesktopOS, MenuItem } from "../../types.ts";
import { toLocal } from "../../host/dom.ts";
import { svg } from "./icons.ts";
import { clockParts, longDate } from "./pure.ts";
import { appIcon } from "./shared.ts";
import { esc, mk } from "./ui.ts";
import type { Flyouts, Notif, Panel, ShellCtx } from "./ui.ts";

// ---- flyouts ----

export function createFlyouts(a: { doc: Document; root: HTMLElement; pop: HTMLElement; full: HTMLElement; onChange: (name: string | null) => void }): Flyouts & { dispose(): void } {
  type Cur = { name: string; panel: Panel; trigger: HTMLElement | null; layer: "pop" | "full" };
  let cur: Cur | null = null;
  const { doc } = a;

  function close() {
    if (!cur) return;
    const c = cur; cur = null;
    const hadFocus = !!doc.activeElement && c.panel.el.contains(doc.activeElement);
    try { c.panel.destroy?.(); } catch { /* ignore */ }
    c.panel.el.remove();
    c.trigger?.setAttribute("aria-expanded", "false");
    if (c.layer === "full") a.root.removeAttribute("data-overview");
    a.root.removeAttribute("data-flyout");
    if (hadFocus || doc.activeElement === doc.body) { try { c.trigger?.focus(); } catch { /* ignore */ } }
    a.onChange(null);
  }
  function open(name: string, build: () => Panel, o: { trigger?: HTMLElement | null; layer?: "pop" | "full" } = {}) {
    if (cur) close();
    const layer = o.layer ?? "pop";
    const panel = build();
    panel.el.setAttribute("data-flyout", name);
    (layer === "full" ? a.full : a.pop).appendChild(panel.el);
    cur = { name, panel, trigger: o.trigger ?? null, layer };
    o.trigger?.setAttribute("aria-expanded", "true");
    a.root.setAttribute("data-flyout", name);
    if (layer === "full") a.root.setAttribute("data-overview", name);
    try { panel.update?.(); panel.focus?.(); } catch { /* a panel's own error is not ours */ }
    a.onChange(name);
  }
  function toggle(name: string, build: () => Panel, o: { trigger?: HTMLElement | null; layer?: "pop" | "full" } = {}) {
    if (cur && cur.name === name) close(); else open(name, build, o);
  }
  const onKey = (e: KeyboardEvent) => {
    if (!cur || e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault(); e.stopPropagation();
    close();
  };
  const onDown = (e: Event) => {
    if (!cur || cur.layer !== "pop") return;
    const t = e.target as Node | null;
    if (t && (cur.panel.el.contains(t) || (cur.trigger && cur.trigger.contains(t)))) return;
    close();
  };
  doc.addEventListener("keydown", onKey as EventListener, true);
  doc.addEventListener("pointerdown", onDown, true);
  return {
    open, toggle, close, current: () => (cur ? cur.name : null), update: () => { try { cur?.panel.update?.(); } catch { /* ignore */ } }, panel: () => cur?.panel ?? null,
    dispose() { close(); doc.removeEventListener("keydown", onKey as EventListener, true); doc.removeEventListener("pointerdown", onDown, true); },
  };
}

// ---- notifications ----

export function createNotif(host: DesktopHost, record: (k: string, d?: Record<string, unknown>) => void, onChange: () => void): Notif & { dispose(): void } {
  const gone = new Set<string>();
  const key = (n: { id: string; t: number }) => `${n.id}@${n.t}`;
  const off = host.on("log", (e) => { if (e.kind.startsWith("notification.")) onChange(); });
  const list = () => {
    const active = new Set(host.notifications.list().map((n) => n.id));
    return host.notifications.history().filter((n) => !gone.has(key(n))).reverse()
      .map((n) => ({ id: n.id, title: n.title, body: n.body, t: n.t, active: active.has(n.id) && !n.closed }));
  };
  return {
    list, count: () => list().length,
    clear() {
      const items = host.notifications.history();
      for (const n of items) gone.add(key(n));
      for (const n of host.notifications.list()) host.notifications.close(n.id);
      record("system.notifications.clear", { count: items.length }); onChange();
    },
    dismiss(id) {
      for (const n of host.notifications.history()) if (n.id === id) gone.add(key(n));
      host.notifications.close(id);
      record("system.notifications.dismiss", { id }); onChange();
    },
    open(id) {
      const live = host.notifications.list().some((n) => n.id === id);
      if (live) host.notifications.click(id);
      for (const n of host.notifications.history()) if (n.id === id) gone.add(key(n));
      record("system.notifications.open", { id, live }); onChange();
    },
    dispose: off,
  };
}

// ---- pinned items in the taskbar, dock or dash ----

const PLACEHOLDER = "data-sys-placeholder";

/** Draws a button for each pinned app that has no window yet, in the bar's own style. Running pinned apps use the host's own item. */
export function renderPinned(ctx: ShellCtx): void {
  const bar = ctx.taskbar();
  const apps = ctx.apps();
  const pinned = apps.filter((x) => x.pinned);
  const sig = pinned.map((a) => a.id + (a.running ? "1" : "0")).join();
  if (bar.getAttribute("data-pin-sig") === sig && bar.querySelector(`[${PLACEHOLDER}]`) !== null === pinned.some((a) => !a.running)) return;
  bar.setAttribute("data-pin-sig", sig);
  for (const e of Array.from(bar.querySelectorAll(`[${PLACEHOLDER}]`))) e.remove();
  pinned.forEach((app, i) => {
    if (app.running) return;
    const b = mk(ctx.doc, `<button type="button" class="sd-taskbar-item sd-sys-pinned" data-part="taskbar-item" ${PLACEHOLDER}="true" data-app-id="${esc(app.id)}" data-pinned="true" data-running="false" data-focused="false" data-minimized="false" aria-label="${esc(app.name)}" title="${esc(app.name)}" data-tip="${esc(app.name)}"><span class="sd-taskbar-icon sd-sys-icon" aria-hidden="true">${appIcon(app)}</span></button>`);
    b.style.order = String(i);
    b.addEventListener("click", () => ctx.launch(app.id));
    bar.appendChild(b);
  });
}

/** Called by the host for each taskbar item it draws: pinned apps keep their slot, running apps get a tip. */
export function decorateItem(ctx: ShellCtx, el: HTMLElement, info: { windowId: string; appId: string | null }): void {
  const pinned = ctx.apps().filter((x) => x.pinned);
  const idx = info.appId ? pinned.findIndex((p) => p.id === info.appId) : -1;
  el.style.order = String(idx >= 0 ? idx : 100);
  el.setAttribute("data-running", "true");
  const label = el.getAttribute("aria-label") ?? "";
  if (label && !el.getAttribute("data-tip")) el.setAttribute("data-tip", label);
}

// ---- desktop icons and the wallpaper menu ----

type DIcon = { id: string; label: string; icon: string; open: () => void };

export function desktopIcons(ctx: ShellCtx): DIcon[] {
  const files = (place: "home" | "trash") => () => ctx.launch("files", place === "trash" ? { place } : { place, path: ctx.host.paths.get("home") });
  if (ctx.os === "windows") return [{ id: "pc", label: "This PC", icon: "computer", open: files("home") }, { id: "trash", label: "Recycle Bin", icon: "trash", open: files("trash") }];
  if (ctx.os === "mac") return [{ id: "files", label: "Files", icon: "folder", open: files("home") }];
  return [{ id: "home", label: "Home", icon: "home", open: files("home") }, { id: "trash", label: "Trash", icon: "trash", open: files("trash") }];
}

export function renderDesktopIcons(ctx: ShellCtx, sort: "name" | "type" = "name"): void {
  const layer = ctx.slots.icons;
  layer.textContent = "";
  const items = desktopIcons(ctx).slice();
  if (sort === "name") items.sort((a, b) => a.label.localeCompare(b.label));
  for (const it of items) {
    const b = mk(ctx.doc, `<button type="button" class="sd-sys-dicon" data-part="desktop-icon" data-icon-id="${it.id}" aria-label="${esc(it.label)}"><span class="sd-sys-dicon-ico">${svg(it.icon, 36)}</span><span class="sd-sys-dicon-label">${esc(it.label)}</span></button>`);
    b.addEventListener("pointerdown", () => selectIcon(ctx, b));
    b.addEventListener("dblclick", () => { ctx.record("system.desktop-icon", { id: it.id }); it.open(); });
    b.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ctx.record("system.desktop-icon", { id: it.id }); it.open(); } });
    layer.appendChild(b);
  }
}
function selectIcon(ctx: ShellCtx, b: HTMLElement | null) {
  for (const e of Array.from(ctx.slots.icons.querySelectorAll("[data-part=desktop-icon]"))) e.setAttribute("aria-selected", String(e === b));
}

/** Right click on the bare desktop. The popup is the host's own menu, so keyboard and submenus already work. */
export function bindWallpaperMenu(ctx: ShellCtx): () => void {
  const { root } = ctx;
  const bare = (t: Element | null) => !!t && !t.closest('[data-part="window"],[data-part="bar"],[data-part="panel"],[data-part="menu-bar"],.sd-sys-flyout,[data-part="overlay"],[data-part="lock-screen"]');
  const onMenu = (e: Event) => {
    const ev = e as MouseEvent;
    if (!bare(ev.target as Element)) return;
    e.preventDefault();
    ctx.flyouts.close();
    const at = toLocal(root, { x: ev.clientX, y: ev.clientY });
    const os = ctx.os;
    const sortMenu: MenuItem = { label: os === "mac" ? "Sort By" : "Sort by", submenu: [
      { label: "Name", type: "radio", checked: true, click: () => { renderDesktopIcons(ctx, "name"); ctx.record("system.desktop-sort", { by: "name" }); } },
      { label: os === "mac" ? "Kind" : "Item type", type: "radio", click: () => { renderDesktopIcons(ctx, "type"); ctx.record("system.desktop-sort", { by: "type" }); } },
    ] };
    const refresh: MenuItem = { label: "Refresh", accelerator: os === "windows" ? "F5" : undefined, click: () => { renderDesktopIcons(ctx); ctx.record("system.desktop-refresh"); } };
    const wall: MenuItem = { label: os === "mac" ? "Change Wallpaper…" : os === "linux" ? "Change Background…" : "Personalize", click: () => ctx.launch("settings", { page: "personalization" }) };
    const disp: MenuItem = { label: os === "mac" ? "Display Settings…" : "Display settings", click: () => ctx.launch("settings", { page: "display" }) };
    const items: MenuItem[] = os === "windows"
      ? [sortMenu, refresh, { type: "separator" }, disp, wall]
      : os === "mac"
        ? [sortMenu, { label: "Clean Up", click: () => renderDesktopIcons(ctx) }, { type: "separator" }, wall, disp]
        : [{ label: "Refresh", click: () => renderDesktopIcons(ctx) }, { type: "separator" }, wall, disp, { label: "Settings", click: () => ctx.launch("settings") }];
    ctx.record("system.context-menu", { os });
    void ctx.host.menu.popup(items, { x: at.x, y: at.y });
  };
  const onDown = (e: Event) => { if (!(e.target as Element).closest?.("[data-part=desktop-icon]")) selectIcon(ctx, null); };
  root.addEventListener("contextmenu", onMenu);
  root.addEventListener("pointerdown", onDown);
  return () => { root.removeEventListener("contextmenu", onMenu); root.removeEventListener("pointerdown", onDown); };
}

// ---- lock and power ----

export function showPower(ctx: ShellCtx, action: "lock" | "sleep" | "restart" | "shutdown"): void {
  const slot = ctx.slots.lock;
  slot.textContent = "";
  ctx.flyouts.close();
  ctx.record("system.power", { action });
  const name = String(ctx.settings.get("userName"));
  const labels = { lock: "Lock screen", sleep: "Screen off", restart: "Restarting", shutdown: "Screen off" } as const;
  let body: string;
  if (action === "lock") {
    const n = ctx.now(), c = clockParts(ctx.os as DesktopOS, n);
    body = `<div class="sd-sys-lock-clock" data-part="lock-clock">${esc(c.time.replace(/ (AM|PM)$/, ""))}</div><div class="sd-sys-lock-date">${esc(longDate(n))}</div>`
      + `<div class="sd-sys-lock-user"><span class="sd-sys-avatar" aria-hidden="true">${esc(name.slice(0, 1).toUpperCase())}</span><span>${esc(name)}</span></div>`
      + `<button type="button" class="sd-sys-btn sd-sys-btn-primary" data-part="lock-unlock" data-action="wake">Unlock</button>`;
  } else if (action === "restart") {
    body = `<div class="sd-sys-spinner" aria-hidden="true"></div><div class="sd-sys-lock-note">Restarting (simulated)</div>`;
  } else {
    body = `<div class="sd-sys-lock-note">Screen off (simulated). Click or press a key to wake.</div><button type="button" class="sd-sys-btn" data-part="lock-wake" data-action="wake">Wake</button>`;
  }
  const el = mk(ctx.doc, `<div class="sd-sys-lock" data-part="lock-screen" data-mode="${action}" role="dialog" aria-modal="true" aria-label="${labels[action]}">${body}</div>`);
  const wake = () => { el.remove(); ctx.record("system.wake", { from: action }); };
  el.addEventListener("click", (e) => { if (action !== "lock" || (e.target as Element).closest("[data-action=wake]")) wake(); });
  el.addEventListener("keydown", (e) => { if (action !== "lock" || e.key === "Enter") wake(); });
  slot.appendChild(el);
  if (action === "restart") setTimeout(wake, 1400);
  else (el.querySelector("button") as HTMLElement | null)?.focus();
}
