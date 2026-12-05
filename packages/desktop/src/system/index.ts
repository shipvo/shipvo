// The system layer: the registry of system apps, the shell of the simulated Windows, macOS and Linux desktops, and the glue between
// them and the host. `createDesktopHost` installs it unless it is made with `system: false`.
import type { DesktopHost, DesktopOS } from "../types.ts";
import { SYSTEM_APPS } from "./apps/index.ts";
import { installDeviceStandIns } from "./device/index.ts";
import { batteryStep, createSettingsStore } from "./settings-store.ts";
import type { SystemApp, SystemAppContext, SystemLayer, SystemState } from "./types.ts";
import { bindWallpaperMenu, createFlyouts, createNotif, decorateItem, renderDesktopIcons, renderPinned, showPower } from "./shell/core.ts";
import type { ShellInstance } from "./shell/instance.ts";
import { buildLinuxShell } from "./shell/linux.ts";
import { buildMacShell } from "./shell/mac.ts";
import { buildWindowsShell } from "./shell/windows.ts";
import type { AppEntry, ShellCtx } from "./shell/ui.ts";

export type { SystemApp, SystemAppContext, SystemLayer, SystemSettings, SystemState } from "./types.ts";
export { WALLPAPERS, ACCENTS } from "./wallpapers.ts";
export { createSettingsStore, defaultState, batteryStep } from "./settings-store.ts";

/** What the host calls into. */
export type SystemHooks = {
  /** A window's app frame finished loading: the device stand-ins go in. */
  frameLoaded(windowId: string, cw: Window): void;
  /** The host drew a taskbar item: pinned apps keep their place. */
  taskItem(el: HTMLElement, info: { windowId: string; appId: string | null }): void;
};

export type InstallOptions = {
  apps?: SystemApp[];
  /** Called when wifi or airplane mode changes what `navigator.onLine` should say. */
  setOnline?: (online: boolean) => void;
  /** How often the simulated battery moves. Default one minute. */
  batteryTickMs?: number;
};

const ORDER_SLOTS = ["sys-icons", "sys-full", "sys-flyouts", "sys-lock", "sys-screen"] as const;

const hexLuma = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return 0;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

export function installSystemLayer(host: DesktopHost, root: HTMLElement, opts: InstallOptions = {}): { layer: SystemLayer; hooks: SystemHooks } {
  const doc = (root.ownerDocument ?? (globalThis as unknown as { document: Document }).document) as Document;
  let storage: { getItem(k: string): string | null; setItem(k: string, v: string): void } | null = null;
  try { storage = ((doc.defaultView as unknown as { sessionStorage?: typeof storage } | null)?.sessionStorage) ?? null; } catch { storage = null; }
  const settings = createSettingsStore({ storage });
  const record = (kind: string, detail: Record<string, unknown> = {}) => host.record(kind, detail);

  // ---- registry ----
  const registry = new Map<string, SystemApp>();
  for (const a of opts.apps ?? SYSTEM_APPS) registry.set(a.id, a);
  const winId = (id: string) => `sys-${id}`;
  const apps = (): AppEntry[] => Array.from(registry.values()).map((a) => {
    const info = host.windows.get(winId(a.id));
    return { id: a.id, name: a.name, icon: a.icon, pinned: !!a.pinned, running: !!info, windowId: info ? info.id : null };
  });

  function open(id: string, args?: Record<string, unknown>): string | null {
    const app = registry.get(id);
    if (!app) { record("system.open", { id, error: "unknown app" }); return null; }
    const wid = winId(id);
    const existing = host.windows.get(wid);
    let bounds: { x: number; y: number; width: number; height: number } | undefined;
    if (existing) {
      if (!args || !Object.keys(args).length) { host.windows.focus(wid); record("system.open", { id, windowId: wid, reused: true }); return wid; }
      bounds = { x: existing.x, y: existing.y, width: existing.width, height: existing.height };
      host.windows.destroy(wid);
    }
    const ctx: SystemAppContext = {
      host, os: () => host.os, dark: () => host.dark, windowId: wid,
      setTitle: (t) => { if (host.windows.get(wid)) host.windows.setTitle(wid, t); },
      close: () => { void host.windows.close(wid); },
      openApp: (other, a) => open(other, a),
      settings, record: (kind, detail) => record(`system.app.${id}.${kind}`, detail ?? {}),
    };
    host.windows.createSystem({
      id: wid, title: app.name, appId: app.id, icon: app.icon,
      width: bounds?.width ?? app.width ?? 780, height: bounds?.height ?? app.height ?? 520,
      minWidth: app.minWidth ?? 360, minHeight: app.minHeight ?? 260,
      ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
      mount: (el) => {
        const un = app.mount(el, ctx, args);
        return () => { try { un?.(); } catch (e) { record("system.error", { where: `unmount ${id}`, message: String((e as Error)?.message ?? e) }); } };
      },
    });
    record("system.open", { id, windowId: wid, args: args ?? null });
    return wid;
  }

  // ---- slots ----
  const slotEl = (name: string, tag = "div"): HTMLElement => {
    let e = root.querySelector(`[data-part="${name}"]`) as HTMLElement | null;
    if (!e) { e = doc.createElement(tag); e.setAttribute("data-part", name); root.appendChild(e); }
    return e;
  };
  const layers: Record<string, HTMLElement> = {};
  const framed = !!root.querySelector('[data-part="sys-flyouts"]');
  for (const n of ORDER_SLOTS) {
    layers[n] = slotEl(n);
    if (!framed) { layers[n].style.position ||= "absolute"; layers[n].style.pointerEvents ||= "none"; if (n !== "sys-icons") { layers[n].style.left ||= "0"; layers[n].style.top ||= "0"; layers[n].style.right ||= "0"; layers[n].style.bottom ||= "0"; } }
  }
  const slotNow = () => {
    const bar = slotEl("bar");
    const panel = slotEl("panel");
    const tray = slotEl("tray"); if (tray.parentNode !== panel) panel.appendChild(tray);
    let clock = root.querySelector('[data-part="clock"]') as HTMLElement | null;
    if (!clock) { clock = doc.createElement("button"); clock.setAttribute("data-part", "clock"); clock.className = "sd-clock"; clock.innerHTML = '<span class="sd-clock-time" data-part="clock-time"></span><span class="sd-clock-date" data-part="clock-date"></span>'; panel.appendChild(clock); }
    const start = (root.querySelector('[data-part="start"]') as HTMLElement | null) ?? (() => { const b = doc.createElement("button"); b.setAttribute("data-part", "start"); b.className = "sd-start"; root.appendChild(b); return b; })();
    return { bar, panel, tray, clock, start, menuBar: slotEl("menu-bar"), pop: layers["sys-flyouts"], full: layers["sys-full"], icons: layers["sys-icons"], lock: layers["sys-lock"] };
  };
  const taskbar = () => (root.querySelector('[data-part="taskbar"], [data-part="dock"]') as HTMLElement | null) ?? slotEl("taskbar");

  // ---- shell lifecycle ----
  let shell: ShellInstance | null = null;
  let unbindMenu: (() => void) | null = null;
  let flyouts: ReturnType<typeof createFlyouts> | null = null;
  let disposers: (() => void)[] = [];
  let current: "start" | "quick-settings" | "calendar" | null = null;
  const recent: string[] = [];
  let ctxNow: ShellCtx | null = null;
  const notif = createNotif(host, record, () => { shell?.update(); flyouts?.update(); });

  function rebuild() {
    shell?.dispose(); shell = null;
    unbindMenu?.(); unbindMenu = null;
    flyouts?.dispose();
    for (const d of disposers) { try { d(); } catch { /* ignore */ } } disposers = [];
    for (const e of Array.from(root.querySelectorAll("[data-sys-owned], [data-sys-placeholder]"))) e.remove();
    taskbar().removeAttribute("data-pin-sig");
    for (const n of ORDER_SLOTS) if (n !== "sys-screen") layers[n].textContent = "";
    const os = host.os as DesktopOS;
    const s = slotNow();
    flyouts = createFlyouts({ doc, root, pop: s.pop, full: s.full, onChange: (n) => { current = n === null ? null : n === "start" ? "start" : n === "quick-settings" ? "quick-settings" : n === "calendar" ? "calendar" : null; } });
    const today = new Date();
    const ctx: ShellCtx = {
      host, doc, root, os, settings, apps, open, now: () => new Date(), record, flyouts, notif, slots: s,
      launch(id, args) { flyouts?.close(); const w = open(id, args); if (w) { const i = recent.indexOf(id); if (i >= 0) recent.splice(i, 1); recent.unshift(id); } },
      recent: () => recent.slice(), power: (a) => showPower(ctx, a), onDispose: (fn) => { disposers.push(fn); },
      dark: () => host.dark, cal: { year: today.getFullYear(), month: today.getMonth(), selected: "" }, taskbar,
    };
    ctxNow = ctx;
    renderDesktopIcons(ctx);
    unbindMenu = bindWallpaperMenu(ctx);
    shell = os === "mac" ? buildMacShell(ctx) : os === "linux" ? buildLinuxShell(ctx) : buildWindowsShell(ctx);
    renderPinned(ctx);
    applySettings();
  }

  // ---- settings, theme, online state ----
  function applySettings() {
    const st = settings.snapshot();
    root.setAttribute("data-wallpaper", st.wallpaper || "default");
    root.setAttribute("data-focus", String(st.focus));
    root.setAttribute("data-night-light", String(st.nightLight));
    root.style.setProperty("--sd-screen-dim", String(Math.max(0, (100 - st.brightness) / 100 * 0.6).toFixed(3)));
    if (st.accent && /^#?[0-9a-f]{6}$/i.test(st.accent.trim())) {
      const c = st.accent.trim().startsWith("#") ? st.accent.trim() : "#" + st.accent.trim();
      root.style.setProperty("--sd-accent", c); root.style.setProperty("--sd-accent-fg", hexLuma(c) > 0.6 ? "#000000" : "#ffffff");
    } else if (st.accent) { root.style.setProperty("--sd-accent", st.accent); root.style.removeProperty("--sd-accent-fg"); }
    else { root.style.removeProperty("--sd-accent"); root.style.removeProperty("--sd-accent-fg"); }
  }
  function syncOnline() {
    const on = settings.online();
    if (host.online !== on) { opts.setOnline?.(on); record("system.online", { online: on, wifi: settings.get("wifi"), airplane: settings.get("airplane") }); }
  }
  const offSettings = settings.on((key: keyof SystemState) => {
    record("system.setting", { key, value: settings.get(key) });
    applySettings();
    if (key === "wifi" || key === "airplane") syncOnline();
    shell?.update(); flyouts?.update();
  });
  syncOnline();

  // ---- events from the host ----
  let lastOs = host.os;
  const offChange = host.on("change", (st) => {
    if (st.os !== lastOs) { lastOs = st.os; rebuild(); }
    shell?.update(); flyouts?.update();
    if (ctxNow) renderPinned(ctxNow);
  });
  const offWindow = host.on("window", () => { if (ctxNow) renderPinned(ctxNow); flyouts?.update(); });

  // ---- clock and battery ----
  const win = (doc.defaultView ?? globalThis) as unknown as { setInterval: typeof setInterval; clearInterval: typeof clearInterval; addEventListener?: Window["addEventListener"] };
  const clockTimer = win.setInterval(() => { shell?.tick(new Date()); }, 1000);
  const batTimer = win.setInterval(() => {
    const lvl = batteryStep(settings.get("battery"), settings.get("charging"));
    if (lvl !== settings.get("battery")) settings.set("battery", lvl);
  }, opts.batteryTickMs ?? 60000);

  // The Windows and Super keys open Start / Activities (a lone press, like the real ones).
  let metaAlone = false;
  const onKeyDown = (e: KeyboardEvent) => { metaAlone = e.key === "Meta" && !e.repeat ? true : e.key === "Meta" ? metaAlone : false; };
  const onKeyUp = (e: KeyboardEvent) => { if (e.key === "Meta" && metaAlone && host.os !== "mac") { metaAlone = false; shell?.toggle("start"); } };
  doc.addEventListener("keydown", onKeyDown as EventListener, true); doc.addEventListener("keyup", onKeyUp as EventListener, true);

  rebuild();
  record("system.install", { os: host.os, apps: Array.from(registry.keys()) });

  const layer: SystemLayer = {
    settings,
    apps: () => apps().map((a) => ({ ...a })),
    open,
    register(app) { registry.set(app.id, app); if (ctxNow) renderPinned(ctxNow); shell?.update(); },
    surface(name) {
      if (name === "none") { flyouts?.close(); return; }
      const want = name === "start" ? "start" : name;
      if (current === want) return;
      shell?.toggle(name);
    },
    openSurface: () => current,
    reset() { flyouts?.close(); layers["sys-lock"].textContent = ""; settings.reset(); applySettings(); shell?.update(); if (ctxNow) { renderDesktopIcons(ctxNow); renderPinned(ctxNow); } },
    dispose() {
      win.clearInterval(clockTimer); win.clearInterval(batTimer);
      offSettings(); offChange(); offWindow(); notif.dispose();
      doc.removeEventListener("keydown", onKeyDown as EventListener, true); doc.removeEventListener("keyup", onKeyUp as EventListener, true);
      shell?.dispose(); unbindMenu?.(); flyouts?.dispose();
      for (const e of Array.from(root.querySelectorAll("[data-sys-owned]"))) e.remove();
    },
  };

  const hooks: SystemHooks = {
    frameLoaded(_id, cw) {
      try { installDeviceStandIns(cw, { host, settings }); } catch (e) { record("system.error", { where: "device stand-ins", message: String((e as Error)?.message ?? e) }); }
      try { cw.document.addEventListener("pointerdown", () => flyouts?.close(), true); } catch { /* a cross-origin frame cannot be hooked */ }
    },
    taskItem(el, info) { if (ctxNow) decorateItem(ctxNow, el, info); },
  };
  return { layer, hooks };
}
