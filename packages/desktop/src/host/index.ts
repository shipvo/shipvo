// The simulated desktop. One state object, windows and system UI drawn as DOM into the slots the frame provides,
// a log where every entry is marked simulated, and a control surface for tests and agents.
// Nothing here touches the real machine. No Node imports: this runs in the browser.
import { NODE_PLATFORM } from "../types.ts";
import type {
  CloseHandler, CreateDesktopHostOptions, DesktopChrome, DesktopHost, DesktopOS, DesktopPatch, DesktopState, DirEntry, HostEventMap, LogEntry,
  MenuItem, NotificationInfo, SystemWindowOptions, TrayEvent, TrayEventName, TrayInfo, WindowAction, WindowBounds, WindowInfo, WindowOptions,
} from "../types.ts";
import { installSystemLayer } from "../system/index.ts";
import type { SystemHooks } from "../system/index.ts";
import { eventKey, matchesEvent, parseAccelerator, canonicalAccelerator } from "./accel.ts";
import { defaultChrome } from "./default-chrome.ts";

/** Edit roles whose keyboard shortcut is left to the browser, which can reach the real clipboard. */
const NATIVE_EDIT_ROLES = new Set(["copy", "cut", "paste", "pasteandmatchstyle", "selectall", "undo", "redo"]);
import { fileDialog, messageBox } from "./dialogs.ts";
import type { DialogCtx, DialogRecord } from "./dialogs.ts";
import { clear, css, elementFromHtml, h, layoutSize, scaleOf, toLocal } from "./dom.ts";
import { createFs } from "./fs.ts";
import type { StorageLike } from "./fs.ts";
import { createMenuLayer } from "./menus.ts";
import {
  applyCheck, buildAppMenu, defaultMenu, findByAccelerator, findByEvent, findByPath, idOf, isEnabled, isSeparator, isVisible, labelOf, mnemonicOf, submenuOf, summarizeMenu,
} from "./menu-model.ts";
import { siblingsOf } from "./menu-model.ts";
import { createPathApi, createPaths, layoutFor } from "./pathlib.ts";

export { defaultChrome } from "./default-chrome.ts";
export type { DesktopChrome } from "../types.ts";

type Win = {
  id: string; title: string; titleExplicit: boolean; url: string;
  x: number; y: number; width: number; height: number; minWidth: number; minHeight: number;
  resizable: boolean; frameless: boolean; modal: boolean; parent?: string;
  visible: boolean; minimized: boolean; maximized: boolean; fullscreen: boolean;
  restoreBounds: WindowBounds | null; initial: WindowBounds;
  /** undefined: show the application menu. null: no menu. */
  menu: MenuItem[] | null | undefined;
  el: HTMLElement; content: HTMLElement; frame: HTMLIFrameElement;
  mq: { want: string; cbs: Set<(e: unknown) => void>; last: boolean; query: string }[];
  zoom: number; closeHandlers: Set<CloseHandler>;
  /** A system app's window: its content is a DOM element the app draws, not the app's iframe. */
  system?: { appId: string; icon: string; dispose?: () => void };
};

const OSES: DesktopOS[] = ["windows", "mac", "linux"];
const CLIP_KEY = "shipvo.desktop.clipboard";
const part = (name: string) => `[data-part="${name}"]`;

export function createDesktopHost(opts: CreateDesktopHostOptions): DesktopHost {
  const root = opts.root;
  const doc = (root.ownerDocument ?? (globalThis as unknown as { document: Document }).document) as Document;
  const chrome: DesktopChrome = opts.chrome ?? defaultChrome;
  const appUrl = opts.appUrl ?? "/app/";
  const app = opts.app ?? "App";
  const state: DesktopState = { os: OSES.includes(opts.os) ? opts.os : "windows", platform: NODE_PLATFORM[opts.os] ?? "win32", dark: !!opts.dark, online: true, locale: "en-US" };
  const getOs = () => state.os;

  // ---- log and events ----
  const logs: LogEntry[] = [];
  const subs: { [K in keyof HostEventMap]: Set<(p: HostEventMap[K]) => void> } = { change: new Set(), window: new Set(), log: new Set(), activate: new Set(), "window-all-closed": new Set() };
  function emit<K extends keyof HostEventMap>(event: K, payload: HostEventMap[K]) {
    for (const cb of Array.from(subs[event] as Set<(p: HostEventMap[K]) => void>)) { try { cb(payload); } catch { /* a listener's error is not ours */ } }
  }
  function record(kind: string, detail: Record<string, unknown> = {}) {
    const entry: LogEntry = { t: Date.now(), kind, simulated: true, detail };
    logs.push(entry);
    emit("log", entry);
  }

  // ---- storage ----
  let storage: StorageLike | null = null;
  try { storage = ((doc.defaultView as unknown as { sessionStorage?: StorageLike } | null)?.sessionStorage) ?? (globalThis as unknown as { sessionStorage?: StorageLike }).sessionStorage ?? null; } catch { storage = null; }

  // ---- root and slots ----
  if (!root.getAttribute("data-part")) root.setAttribute("data-part", "desktop");
  function syncRootAttrs() {
    root.setAttribute("data-os", state.os);
    root.setAttribute("data-dark", state.dark ? "true" : "false");
  }
  syncRootAttrs();
  function slot(name: string): HTMLElement | null { return root.querySelector(part(name)) as HTMLElement | null; }
  function ensureSlot(name: string, style?: Record<string, string>): HTMLElement {
    let el = slot(name);
    if (!el) { el = h(doc, "div", { "data-part": name }); if (style) css(el, style); root.appendChild(el); }
    return el;
  }
  const windowsLayer = () => ensureSlot("windows", { position: "absolute", left: "0", top: "0", right: "0", bottom: "0" });
  const overlay = () => ensureSlot("overlay", { position: "absolute", left: "0", top: "0", right: "0", bottom: "0", zIndex: "10", pointerEvents: "none" });
  const area = () => layoutSize(windowsLayer(), layoutSize(root, { width: 1280, height: 800 }));
  // A bare root (no frame) gets the slots the frame would have provided.
  const ensureSlots = () => { windowsLayer(); overlay(); ensureSlot("menu-bar"); ensureSlot("tray"); barSlot(); };

  // ---- fs and paths ----
  const fsc = createFs({ getOs, app, storage });
  const paths = createPaths(getOs, app);
  const pathApi = () => createPathApi(state.os);
  const fs = {
    readFile(p: string, enc?: string) { return logged("fs.read", { path: p }, () => fsc.fs.readFile(p, enc)); },
    writeFile(p: string, d: string | Uint8Array) { return logged("fs.write", { path: p, bytes: typeof d === "string" ? d.length : d.length }, () => fsc.fs.writeFile(p, d)); },
    readdir(p: string): DirEntry[] { return logged("fs.readdir", { path: p }, () => fsc.fs.readdir(p)); },
    stat: (p: string) => fsc.fs.stat(p),
    mkdir(p: string, o?: { recursive?: boolean }) { return logged("fs.mkdir", { path: p, recursive: !!o?.recursive }, () => fsc.fs.mkdir(p, o)); },
    rm(p: string, o?: { recursive?: boolean }) { return logged("fs.rm", { path: p, recursive: !!o?.recursive }, () => fsc.fs.rm(p, o)); },
    rename(a: string, b: string) { return logged("fs.rename", { from: a, to: b }, () => fsc.fs.rename(a, b)); },
    exists: (p: string) => fsc.fs.exists(p),
  };
  function logged<T>(kind: string, detail: Record<string, unknown>, fn: () => T): T {
    try { const r = fn(); record(kind, detail); return r; }
    catch (e) { record(kind, { ...detail, error: (e as { code?: string }).code ?? String(e) }); throw e; }
  }

  // ---- windows ----
  const wins = new Map<string, Win>();
  let order: string[] = [];
  let focusedId: string | null = null;
  let counter = 0;
  let appRunning = true;
  const bound = new WeakSet<object>();
  /** Set once the system layer is installed (end of this function). */
  let sysHooks: SystemHooks | null = null;
  const taskEls = new Map<string, HTMLElement>();

  // The application menu. An app that never sets one gets the default menu; setApplicationMenu(null) means no menu.
  let appMenu: MenuItem[] | null = null;
  let appMenuSet = false;
  let defaultCache: { os: DesktopOS; menu: MenuItem[] } | null = null;
  let syntheticApp: MenuItem | null = null;
  const defaultFor = (): MenuItem[] => { if (!defaultCache || defaultCache.os !== state.os) defaultCache = { os: state.os, menu: defaultMenu(state.os) }; return defaultCache.menu; };
  const rawAppMenu = (): MenuItem[] | null => (appMenuSet ? appMenu : defaultFor());
  const isAppRole = (i: MenuItem) => (i.role ?? "").toLowerCase() === "appmenu";
  const expandApp = (i: MenuItem): MenuItem => (isAppRole(i) && !i.submenu ? { ...i, label: i.label ?? app, submenu: buildAppMenu(app) } : i);
  /** mac: the first item is the app menu when it has the appMenu role or the app's name; else a standard one is made. */
  function splitMac(menu: MenuItem[]): { appItem: MenuItem; rest: MenuItem[] } {
    const first = menu[0];
    if (first && (isAppRole(first) || (first.label === app && (first.submenu || first.role)))) return { appItem: expandApp(first), rest: menu.slice(1) };
    return { appItem: (syntheticApp ??= { label: app, submenu: buildAppMenu(app) }), rest: menu };
  }
  /** What a window draws in its own menu bar (never on mac). */
  const effectiveMenu = (w: Win): MenuItem[] | undefined => {
    const m = w.menu === undefined ? rawAppMenu() : w.menu;
    if (!m) return undefined;
    return state.os === "mac" ? splitMac(m).rest : m.filter((i) => !isAppRole(i));
  };
  /** Everything a key press or `menu.click` can reach right now. On mac the app menu comes first. */
  const searchMenu = (): MenuItem[] | null => {
    const fw = focusedId ? wins.get(focusedId) : undefined;
    const m = state.os !== "mac" && fw && fw.menu !== undefined ? fw.menu : rawAppMenu();
    if (state.os === "mac") { const sp = splitMac(m ?? []); return [sp.appItem, ...sp.rest]; }
    return m ? m.filter((i) => !isAppRole(i)) : null;
  };
  const blockerOf = (w: Win): Win | null => { for (const o of wins.values()) if (o.modal && o.parent === w.id) return o; return null; };
  const infoOf = (w: Win): WindowInfo => ({
    id: w.id, title: w.title, x: w.x, y: w.y, width: w.width, height: w.height, focused: focusedId === w.id, minimized: w.minimized,
    maximized: w.maximized, fullscreen: w.fullscreen, visible: w.visible, url: w.url,
    ...(w.system ? { system: true, appId: w.system.appId } : {}),
  });
  const appWindowCount = () => { let n = 0; for (const w of wins.values()) if (!w.system) n++; return n; };
  function emitWin(action: WindowAction, w: Win, extra: Record<string, unknown> = {}) {
    if (action !== "blur") record(`window.${action}`, { id: w.id, ...extra });
    emit("window", { action, id: w.id, info: infoOf(w) });
  }
  const need = (id: string): Win => { const w = wins.get(id); if (!w) throw new Error(`No window with id "${id}"`); return w; };

  function chromeHtml(w: Win): string {
    return chrome.windowHtml({ os: state.os, id: w.id, title: w.title, focused: focusedId === w.id, maximized: w.maximized, frameless: w.frameless, menu: effectiveMenu(w), icon: w.system?.icon });
  }

  function closestPart(node: Node | null, name: string, stop?: Node): HTMLElement | null {
    let n = node as HTMLElement | null;
    while (n && n !== stop) { if (n.getAttribute?.("data-part") === name) return n; n = n.parentNode as HTMLElement | null; }
    return null;
  }

  function applyGeometry(w: Win) {
    const a = area();
    let { x, y, width, height } = w;
    if (w.maximized || w.fullscreen) { x = 0; y = 0; width = a.width; height = a.height; }
    css(w.el, { position: "absolute", left: x + "px", top: y + "px", width: width + "px", height: height + "px" });
  }

  function syncWindow(w: Win) {
    const focused = focusedId === w.id;
    w.el.setAttribute("data-window-id", w.id);
    w.el.setAttribute("data-focused", String(focused));
    w.el.setAttribute("data-maximized", String(w.maximized));
    w.el.setAttribute("data-minimized", String(w.minimized));
    w.el.setAttribute("data-fullscreen", String(w.fullscreen));
    const t = w.el.querySelector(part("window-title"));
    if (t && t.textContent !== w.title) t.textContent = w.title;
    w.frame.setAttribute("title", w.title);
    const hidden = !w.visible || w.minimized;
    css(w.el, { display: hidden ? "none" : "flex", zIndex: String(10 + Math.max(0, order.indexOf(w.id))) });
    const blocked = !!blockerOf(w);
    if (blocked) { w.el.setAttribute("data-blocked", "true"); w.el.setAttribute("inert", ""); } else { w.el.removeAttribute("data-blocked"); w.el.removeAttribute("inert"); }
    const max = w.el.querySelector('[data-action="maximize"]');
    if (max) { if (w.resizable) max.removeAttribute("disabled"); else max.setAttribute("disabled", ""); max.setAttribute("aria-label", w.maximized ? "Restore window" : "Maximize window"); }
    applyGeometry(w);
    renderTaskItem(w);
  }
  const syncAll = () => { for (const w of wins.values()) syncWindow(w); renderAppItem(); };

  // Dragging and resizing: frames would swallow pointer events, so they are switched off while a gesture runs.
  function gesture(move: (dx: number, dy: number, e: PointerLike) => void, startEv: PointerLike) {
    const sc = scaleOf(root);
    for (const o of wins.values()) o.frame.style.pointerEvents = "none";
    const onMove = (e: Event) => { const p = e as unknown as PointerLike; move((p.clientX - startEv.clientX) / sc, (p.clientY - startEv.clientY) / sc, p); };
    const onUp = () => {
      doc.removeEventListener("pointermove", onMove); doc.removeEventListener("pointerup", onUp); doc.removeEventListener("pointercancel", onUp);
      for (const o of wins.values()) o.frame.style.pointerEvents = "";
    };
    doc.addEventListener("pointermove", onMove); doc.addEventListener("pointerup", onUp); doc.addEventListener("pointercancel", onUp);
  }
  type PointerLike = { clientX: number; clientY: number; button?: number; target?: Node; preventDefault?: () => void };

  function applyBounds(w: Win, b: Partial<WindowBounds>, silent = false) {
    const before = { x: w.x, y: w.y, width: w.width, height: w.height };
    if (w.maximized) w.maximized = false;
    if (w.fullscreen) w.fullscreen = false;
    w.x = Math.round(b.x ?? w.x); w.y = Math.round(b.y ?? w.y);
    w.width = Math.max(w.minWidth, Math.round(b.width ?? w.width)); w.height = Math.max(w.minHeight, Math.round(b.height ?? w.height));
    syncWindow(w);
    if (silent) return;
    if (w.x !== before.x || w.y !== before.y) emitWin("move", w, { x: w.x, y: w.y });
    if (w.width !== before.width || w.height !== before.height) emitWin("resize", w, { width: w.width, height: w.height });
  }

  function startDrag(w: Win, e: PointerLike) {
    if (e.button !== undefined && e.button !== 0) return;
    if (closestPart(e.target ?? null, "window-button", w.el)) return;
    focus(w.id);
    if (w.fullscreen) return;
    if (w.maximized) {
      const rb = w.restoreBounds ?? w.initial; const local = toLocal(root, { x: e.clientX, y: e.clientY });
      w.maximized = false;
      applyBounds(w, { x: Math.round(local.x - rb.width / 2), y: 0, width: rb.width, height: rb.height });
    }
    const start = { x: w.x, y: w.y };
    gesture((dx, dy) => {
      const a = area();
      const x = Math.min(a.width - 80, Math.max(-(w.width - 80), start.x + dx));
      const y = Math.min(a.height - 30, Math.max(0, start.y + dy));
      applyBounds(w, { x, y });
    }, e);
  }

  function startResize(w: Win, edge: string, e: PointerLike) {
    if (!w.resizable || w.maximized || w.fullscreen) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault?.();
    focus(w.id);
    const s = { x: w.x, y: w.y, width: w.width, height: w.height };
    gesture((dx, dy) => {
      let { x, y, width, height } = s;
      if (edge.includes("e")) width = Math.max(w.minWidth, s.width + dx);
      if (edge.includes("s")) height = Math.max(w.minHeight, s.height + dy);
      if (edge.includes("w")) { width = Math.max(w.minWidth, s.width - dx); x = s.x + (s.width - width); }
      if (edge.includes("n")) { height = Math.max(w.minHeight, s.height - dy); y = s.y + (s.height - height); }
      applyBounds(w, { x, y, width, height });
    }, e);
  }

  function bindChrome(w: Win) {
    const once = (el: Element, fn: () => void) => { if (bound.has(el)) return; bound.add(el); fn(); };
    const bar = w.el.querySelector(part("window-title-bar"));
    if (bar) once(bar, () => {
      bar.addEventListener("pointerdown", (e: Event) => startDrag(w, e as unknown as PointerLike));
      bar.addEventListener("contextmenu", (e: Event) => {
        if (state.os !== "windows") return;
        e.preventDefault?.();
        const p = e as unknown as PointerLike; const l = toLocal(root, { x: p.clientX ?? 0, y: p.clientY ?? 0 });
        void menu.popup([
          { id: "restore", label: "Restore", enabled: w.maximized || w.minimized, click: () => restore(w.id) },
          { label: "Move", enabled: false }, { label: "Size", enabled: false },
          { label: "Minimize", click: () => minimize(w.id) },
          { label: "Maximize", enabled: w.resizable && !w.maximized, click: () => maximize(w.id) },
          { type: "separator" },
          { label: "Close", accelerator: "Alt+F4", click: () => { void close(w.id); } },
        ], { x: l.x, y: l.y });
      });
      bar.addEventListener("dblclick", (e: Event) => { if (closestPart((e as unknown as { target?: Node }).target ?? null, "window-button", w.el)) return; if (w.resizable) { if (w.maximized) restore(w.id); else maximize(w.id); } });
    });
    for (const b of Array.from(w.el.querySelectorAll(part("window-button")))) once(b, () => b.addEventListener("click", () => {
      const a = b.getAttribute("data-action");
      if (a === "close") close(w.id); else if (a === "minimize") minimize(w.id); else if (a === "maximize") { if (b.hasAttribute("disabled")) return; if (w.maximized) restore(w.id); else maximize(w.id); }
    }));
    for (const edge of Array.from(w.el.querySelectorAll(part("resize-edge")))) once(edge, () => edge.addEventListener("pointerdown", (e: Event) => startResize(w, edge.getAttribute("data-edge") ?? "", e as unknown as PointerLike)));
    const menuBtns = Array.from(w.el.querySelectorAll(part("window-menu-item")));
    const fallback = menuBtns.length ? menuBtns : Array.from(w.el.querySelectorAll(`${part("window-menu")} button`));
    for (const b of fallback) once(b, () => b.addEventListener("click", () => { const m = effectiveMenu(w); if (m) openTopMenu(b as HTMLElement, m); }));
    once(w.el, () => w.el.addEventListener("pointerdown", () => focus(w.id)));
  }

  /** Re-draws the title bar and in-window menu from the chrome (after an OS or menu change) without touching the app's frame. */
  function rebuildChrome(w: Win) {
    const next = elementFromHtml(doc, chromeHtml(w));
    if (!next) return;
    for (const name of ["class", "data-os", "data-frameless", "role", "aria-labelledby", "aria-label"]) {
      const v = next.getAttribute(name);
      if (v === null) w.el.removeAttribute(name); else w.el.setAttribute(name, v);
    }
    for (const name of ["window-title-bar", "window-menu"]) {
      const oldP = w.el.querySelector(part(name)) as HTMLElement | null;
      const newP = next.querySelector(part(name)) as HTMLElement | null;
      if (oldP && newP) (oldP.parentNode as Node).replaceChild(newP, oldP);
      else if (!oldP && newP) w.content.parentNode?.insertBefore(newP, w.content);
      else if (oldP && !newP) oldP.remove();
    }
    syncWindow(w); bindChrome(w);
  }

  function setFocus(w: Win) {
    const prev = focusedId;
    order = order.filter((i) => i !== w.id); order.push(w.id);
    focusedId = w.id;
    syncAll();
    if (prev && prev !== w.id) { const p = wins.get(prev); if (p) emitWin("blur", p); }
    if (prev !== w.id) emitWin("focus", w);
  }
  function focusNext(excluding?: string) {
    for (let i = order.length - 1; i >= 0; i--) {
      const w = wins.get(order[i]);
      if (w && w.id !== excluding && w.visible && !w.minimized) { setFocus(w); return; }
    }
    focusedId = null; syncAll();
  }

  function create(o: WindowOptions = {}, sys?: SystemWindowOptions): WindowInfo {
    let id = o.id;
    if (!id) id = counter === 0 && !wins.has("main") && !sys ? "main" : `window-${counter + 1}`;
    if (wins.has(id)) throw new Error(`A window with id "${id}" already exists`);
    if (!sys) counter++;
    const a = area(); const n = appWindowCount() + (sys ? 1 : 0);
    const width = Math.min(o.width ?? 800, Math.max(200, a.width)); const height = Math.min(o.height ?? 600, Math.max(150, a.height));
    const x = o.x ?? Math.min(40 + 30 * (n % 8), Math.max(0, a.width - width)); const y = o.y ?? Math.min(30 + 30 * (n % 8), Math.max(0, a.height - height));
    const parent = o.modal ? (o.parent ?? focusedId ?? undefined) : o.parent;
    const w: Win = {
      id, title: o.title ?? app, titleExplicit: o.title !== undefined || !!sys, url: sys ? `system:${sys.appId}` : o.url ?? appUrl,
      x, y, width, height, minWidth: o.minWidth ?? 200, minHeight: o.minHeight ?? 120,
      resizable: o.resizable !== false, frameless: !!o.frameless, modal: !!o.modal, parent,
      visible: o.show !== false, minimized: false, maximized: false, fullscreen: false, restoreBounds: null,
      initial: { x, y, width, height }, zoom: 1, closeHandlers: new Set(), menu: sys ? null : undefined, system: sys ? { appId: sys.appId, icon: sys.icon ?? "" } : undefined, el: null as unknown as HTMLElement, content: null as unknown as HTMLElement, frame: null as unknown as HTMLIFrameElement, mq: [],
    };
    const el = elementFromHtml(doc, chromeHtml(w)) ?? h(doc, "div", { "data-part": "window", class: "sd-window" }, [h(doc, "div", { "data-part": "window-content" })]);
    let content = el.querySelector(part("window-content")) as HTMLElement | null;
    if (!content) { content = h(doc, "div", { "data-part": "window-content" }); el.appendChild(content); }
    // A system window's content is a plain element the app draws into. It stands in for the frame so the rest of the host (drag, zoom, focus) needs no special case.
    const frame = (sys
      ? h(doc, "div", { "data-part": "system-content", "data-app-id": sys.appId, class: "sd-sys-app-root" })
      : h(doc, "iframe", { src: w.url, title: w.title, "data-part": "window-frame" })) as HTMLIFrameElement;
    css(frame, { width: "100%", height: "100%", border: "0" });
    if (sys) css(frame, { overflow: "hidden", position: "relative" });
    content.appendChild(frame);
    w.el = el; w.content = content; w.frame = frame;
    wins.set(id, w); order.push(id);
    windowsLayer().appendChild(el);
    bindChrome(w);
    if (!sys) frame.addEventListener("load", () => onFrameLoad(w));
    emitWin("create", w, sys ? { title: w.title, system: sys.appId } : { title: w.title, url: w.url });
    if (w.visible) setFocus(w); else syncAll();
    if (sys && w.system) {
      try { const un = sys.mount(frame as unknown as HTMLElement); if (typeof un === "function") w.system.dispose = un; }
      catch (e) { record("window.error", { id, message: String((e as Error)?.message ?? e) }); }
    }
    return infoOf(w);
  }

  function onFrameLoad(w: Win) {
    let cw: Window | null = null;
    try { cw = w.frame.contentWindow; } catch { cw = null; }
    if (!cw) return;
    try {
      const d = cw.document;
      d.addEventListener("keydown", onKey as EventListener);
      // Keyboard copy, cut and paste are the browser's own (so text from the real computer pastes in).
      // The simulated clipboard follows them, so the app's clipboard.readText() sees the same text.
      const mirror = (e: Event) => {
        const ce = e as ClipboardEvent;
        const t = ce.type === "paste" ? ce.clipboardData?.getData("text/plain") ?? "" : selectionText({ cw, d });
        if (t) { clip = t; keepClip(); record(ce.type === "paste" ? "clipboard.paste" : "clipboard.write", { length: t.length, via: "keyboard" }); }
      };
      d.addEventListener("copy", mirror, true); d.addEventListener("cut", mirror, true); d.addEventListener("paste", mirror, true);
      d.addEventListener("pointerdown", () => focus(w.id));
      d.addEventListener("click", ((e: Event) => onFileInputClick(w, cw as Window, e)) as EventListener, true);
      if (!w.titleExplicit && d.title && d.title !== w.title) setTitle(w.id, d.title, false);
    } catch { /* cross-origin frame: no hooks */ }
    applyEnv(w, cw);
    try { sysHooks?.frameLoaded(w.id, cw); } catch (e) { record("system.error", { where: "frameLoaded", message: String((e as Error)?.message ?? e) }); }
    record("window.load", { id: w.id, url: w.url });
  }

  function applyEnv(w: Win, cw: Window) {
    const c = cw as unknown as Record<string, unknown> & { navigator?: object };
    try {
      const nav = c.navigator;
      if (nav) {
        const def = (k: string, get: () => unknown) => { try { Object.defineProperty(nav, k, { get, configurable: true }); } catch { /* not configurable */ } };
        def("onLine", () => state.online); def("language", () => state.locale); def("languages", () => [state.locale]);
        def("platform", () => (state.os === "mac" ? "MacIntel" : state.os === "windows" ? "Win32" : "Linux x86_64"));
        // User-agent sniffing sees the simulated OS too.
        const holder = c as { __shipvoRealUa?: string };
        holder.__shipvoRealUa ??= String((nav as { userAgent?: string }).userAgent ?? "");
        const realUa = holder.__shipvoRealUa;
        const token = () => (state.os === "mac" ? "Macintosh; Intel Mac OS X 10_15_7" : state.os === "windows" ? "Windows NT 10.0; Win64; x64" : "X11; Linux x86_64");
        const uaPlatform = () => (state.os === "mac" ? "macOS" : state.os === "windows" ? "Windows" : "Linux");
        def("userAgent", () => (/\([^)]*\)/.test(realUa) ? realUa.replace(/\([^)]*\)/, `(${token()})`) : `Mozilla/5.0 (${token()})`));
        const realData = (nav as { userAgentData?: { brands?: unknown[] } }).userAgentData;
        def("userAgentData", () => ({
          brands: realData?.brands ?? [], mobile: false, platform: uaPlatform(),
          getHighEntropyValues: () => Promise.resolve({ platform: uaPlatform(), brands: realData?.brands ?? [] }),
        }));
        // The web clipboard is the simulated one.
        def("clipboard", () => ({
          readText: () => Promise.resolve(clipboard.readText()),
          writeText: (t: unknown) => { clipboard.writeText(String(t)); return Promise.resolve(); },
        }));
      }
    } catch { /* ignore */ }
    try {
      if (typeof c.matchMedia === "function" && !(c as { __shipvoMM?: boolean }).__shipvoMM) {
        const orig = (c.matchMedia as (q: string) => unknown).bind(cw);
        (c as { __shipvoMM?: boolean }).__shipvoMM = true;
        c.matchMedia = (query: string) => {
          const m = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/.exec(query);
          if (!m) return orig(query);
          const entry = { want: m[1], cbs: new Set<(e: unknown) => void>(), last: (state.dark ? "dark" : "light") === m[1], query };
          w.mq.push(entry);
          return {
            get matches() { return (state.dark ? "dark" : "light") === entry.want; }, media: query, onchange: null,
            addEventListener: (t: string, cb: (e: unknown) => void) => { if (t === "change") entry.cbs.add(cb); },
            removeEventListener: (_t: string, cb: (e: unknown) => void) => { entry.cbs.delete(cb); },
            addListener: (cb: (e: unknown) => void) => entry.cbs.add(cb), removeListener: (cb: (e: unknown) => void) => entry.cbs.delete(cb),
            dispatchEvent: () => true,
          };
        };
      }
    } catch { /* ignore */ }
    try { w.frame.style.colorScheme = state.dark ? "dark" : "light"; } catch { /* ignore */ }
    try { patchNative(w, cw); } catch { /* a frame we cannot patch keeps the browser's own */ }
  }

  /** The browser's own Notification, alert, confirm and prompt would reach the real machine; they become simulated ones. */
  function patchNative(w: Win, cw: Window) {
    const g = cw as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (g.__shipvoNative) return;
    g.__shipvoNative = true;
    const log = (api: string, detail: Record<string, unknown> = {}) => record("window.native", { api, window: w.id, ...detail });
    const live = new Map<string, any>(); // eslint-disable-line @typescript-eslint/no-explicit-any
    class SimNotification {
      static permission = "granted";
      static requestPermission(cb?: (p: string) => void) { cb?.("granted"); return Promise.resolve("granted"); }
      title: string; body: string; silent: boolean; id: string;
      onclick: ((e: unknown) => void) | null = null; onclose: ((e: unknown) => void) | null = null; onshow: ((e: unknown) => void) | null = null;
      private handlers = new Map<string, Set<(e: unknown) => void>>();
      constructor(title: string, options: { body?: string; silent?: boolean } = {}) {
        this.title = String(title); this.body = options.body ?? ""; this.silent = !!options.silent;
        this.id = notifications.show({ title: this.title, body: this.body, silent: this.silent });
        live.set(this.id, this);
        log("Notification", { id: this.id, title: this.title });
        queueMicrotask(() => this.fire("show"));
      }
      addEventListener(type: string, cb: (e: unknown) => void) { if (!this.handlers.has(type)) this.handlers.set(type, new Set()); this.handlers.get(type)!.add(cb); }
      removeEventListener(type: string, cb: (e: unknown) => void) { this.handlers.get(type)?.delete(cb); }
      fire(type: string) {
        const ev = { type, target: this };
        const on = (this as unknown as Record<string, ((e: unknown) => void) | null>)["on" + type];
        try { on?.(ev); } catch { /* the page's handler failed */ }
        for (const cb of Array.from(this.handlers.get(type) ?? [])) { try { cb(ev); } catch { /* ignore */ } }
      }
      close() { notifications.close(this.id); }
    }
    g.Notification = SimNotification;
    notifications.on("click", (n) => live.get(n.id)?.fire("click"));
    notifications.on("close", (n) => { const x = live.get(n.id); if (x) { x.fire("close"); live.delete(n.id); } });

    // A page cannot wait for a box that is drawn on the desktop, so these cannot block. A dialog pre-answered with control.answerDialog is used as the answer.
    g.alert = (msg?: unknown) => { const message = String(msg ?? ""); log("alert", { message }); void dialog.message({ message, buttons: ["OK"], title: app, windowId: w.id }); };
    g.confirm = (msg?: unknown): boolean => {
      const message = String(msg ?? ""); const ans = answers.shift();
      if (ans) { const ok = (ans.response ?? 0) === 0; log("confirm", { message, result: ok, how: "control" }); return ok; }
      log("confirm", { message, result: false, blocking: false });
      void dialog.message({ message, buttons: ["OK", "Cancel"], defaultId: 0, cancelId: 1, title: app, windowId: w.id });
      return false;
    };
    g.prompt = (msg?: unknown, def?: unknown): string | null => {
      const message = String(msg ?? ""); const ans = answers.shift();
      if (ans) { const r = ans.response === 1 ? null : ans.paths?.[0] ?? (def === undefined ? "" : String(def)); log("prompt", { message, result: r, how: "control" }); return r; }
      log("prompt", { message, result: null, blocking: false });
      void dialog.message({ message, buttons: ["OK", "Cancel"], defaultId: 0, cancelId: 1, title: app, windowId: w.id });
      return null;
    };
  }

  /** A click on <input type="file"> opens the simulated open dialog instead of the browser's picker. */
  function onFileInputClick(w: Win, cw: Window, e: Event) {
    const t = e.target as (HTMLElement & { files?: unknown }) | null;
    if (!t || String(t.localName ?? t.tagName).toLowerCase() !== "input" || t.getAttribute("type") !== "file") return;
    e.preventDefault?.();
    const accept = String(t.getAttribute("accept") ?? "").split(",").map((x) => x.trim()).filter((x) => x.startsWith(".")).map((x) => x.slice(1));
    const multiple = t.hasAttribute("multiple");
    record("window.native", { api: "input-file", window: w.id, accept, multiple });
    void dialog.open({
      title: "Open", windowId: w.id,
      filters: accept.length ? [{ name: "Accepted files", extensions: accept }] : undefined,
      properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    }).then((picked) => {
      if (!picked || !picked.length) return;
      try {
        const g = cw as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
        const files = picked.map((p) => new g.File([fsc.fs.readFile(p) as Uint8Array], pathApi().basename(p)));
        const dt = new g.DataTransfer();
        for (const file of files) dt.items.add(file);
        t.files = dt.files;
        for (const type of ["input", "change"]) t.dispatchEvent(new g.Event(type, { bubbles: true }));
      } catch (err) { record("window.native.error", { api: "input-file", message: String((err as Error)?.message ?? err) }); }
    });
  }

  function pushEnv(changed: { dark?: boolean; online?: boolean; locale?: boolean }) {
    for (const w of wins.values()) {
      let cw: Window | null = null; try { cw = w.frame.contentWindow; } catch { cw = null; }
      try { w.frame.style.colorScheme = state.dark ? "dark" : "light"; } catch { /* ignore */ }
      if (changed.dark) for (const e of w.mq) {
        const now = (state.dark ? "dark" : "light") === e.want;
        if (now !== e.last) { e.last = now; for (const cb of Array.from(e.cbs)) { try { cb({ matches: now, media: e.query }); } catch { /* ignore */ } } }
      }
      if (cw && changed.online) { try { const E = (cw as unknown as { Event: new (t: string) => Event }).Event; cw.dispatchEvent(new E(state.online ? "online" : "offline")); } catch { /* ignore */ } }
      if (cw && changed.locale) { try { const E = (cw as unknown as { Event: new (t: string) => Event }).Event; cw.dispatchEvent(new E("languagechange")); } catch { /* ignore */ } }
    }
  }

  function focus(id: string) {
    const w = wins.get(id); if (!w) return;
    const blocker = blockerOf(w);
    if (blocker) { if (blocker.id !== id) focus(blocker.id); return; }
    if (!w.visible) return;
    if (w.minimized) { w.minimized = false; setFocus(w); emitWin("restore", w); return; }
    setFocus(w);
  }
  function minimize(id: string) {
    const w = need(id); if (w.minimized) return;
    w.minimized = true;
    if (focusedId === id) focusNext(id); else syncAll();
    syncWindow(w);
    emitWin("minimize", w);
  }
  function maximize(id: string) {
    const w = need(id); if (w.maximized) return;
    if (w.minimized) { w.minimized = false; }
    w.restoreBounds = { x: w.x, y: w.y, width: w.width, height: w.height };
    w.maximized = true; w.fullscreen = false;
    setFocus(w); syncWindow(w);
    emitWin("maximize", w);
  }
  function restore(id: string) {
    const w = need(id);
    if (w.minimized) { w.minimized = false; setFocus(w); emitWin("restore", w); return; }
    if (w.fullscreen) { w.fullscreen = false; syncWindow(w); emitWin("restore", w); return; }
    if (w.maximized) {
      w.maximized = false;
      const rb = w.restoreBounds ?? w.initial;
      w.x = rb.x; w.y = rb.y; w.width = rb.width; w.height = rb.height;
      syncWindow(w); emitWin("restore", w);
    }
  }
  function setFullscreen(id: string, on: boolean) {
    const w = need(id); if (w.fullscreen === on) return;
    if (on && !w.maximized) w.restoreBounds = { x: w.x, y: w.y, width: w.width, height: w.height };
    w.fullscreen = on; syncWindow(w); emitWin("fullscreen", w, { on });
  }
  /** Closes a window with no questions asked (children first). */
  function destroyWin(id: string) {
    const w = wins.get(id); if (!w) return;
    for (const c of Array.from(wins.values())) if (c.parent === id) destroyWin(c.id);
    const last = infoOf(w);
    wins.delete(id); order = order.filter((i) => i !== id);
    try { w.system?.dispose?.(); } catch (e) { record("window.error", { id, message: String((e as Error)?.message ?? e) }); }
    w.el.remove();
    taskEls.get(id)?.remove(); taskEls.delete(id);
    record("window.close", { id });
    const wasFocused = focusedId === id;
    if (wasFocused) { focusedId = null; const p = w.parent ? wins.get(w.parent) : undefined; if (p && p.visible && !p.minimized) setFocus(p); else focusNext(id); } else syncAll();
    emit("window", { action: "close", id, info: { ...last, focused: false } });
    renderAppItem();
    if (!w.system && appWindowCount() === 0) { record("window.all-closed", { willQuit: state.os !== "mac" }); emit("window-all-closed", { willQuit: state.os !== "mac" }); }
  }

  const closing = new Set<string>();
  /** Runs the close-request handlers. Returns a plain boolean when none of them is async, so a plain close stays synchronous. */
  function requestClose(id: string): boolean | Promise<boolean> {
    const w = wins.get(id); if (!w) return false;
    if (closing.has(id)) return false;
    emitWin("close-requested", w);
    closing.add(id);
    const done = (ok: boolean): boolean => { closing.delete(id); if (ok && wins.get(id) === w) destroyWin(id); else if (!ok) record("window.close-vetoed", { id }); return ok; };
    const pending: Promise<boolean | void>[] = [];
    for (const handler of Array.from(w.closeHandlers)) {
      let r: boolean | void | Promise<boolean | void>;
      try { r = handler({ id, info: infoOf(w) }); } catch (e) { record("window.error", { id, message: String((e as Error)?.message ?? e) }); continue; }
      if (r === false) return done(false);
      if (r && typeof (r as Promise<unknown>).then === "function") pending.push(r as Promise<boolean | void>);
    }
    if (!pending.length) return done(true);
    return Promise.all(pending).then((rs) => done(!rs.some((x) => x === false)), () => done(true));
  }
  const close = (id: string): Promise<boolean> => Promise.resolve(requestClose(id));
  function closeAll(): Promise<boolean> {
    const ids = Array.from(wins.values()).filter((x) => !x.system).map((x) => x.id);
    const run = (from: number): boolean | Promise<boolean> => {
      for (let i = from; i < ids.length; i++) {
        if (!wins.has(ids[i])) continue;
        const r = requestClose(ids[i]);
        if (typeof r !== "boolean") return r.then((ok) => (ok ? run(i + 1) : false));
        if (!r) return false;
      }
      return true;
    };
    return Promise.resolve(run(0));
  }
  function onCloseRequested(id: string, handler: CloseHandler): () => void {
    const w = need(id); w.closeHandlers.add(handler);
    return () => { w.closeHandlers.delete(handler); };
  }
  const hasVisible = () => Array.from(wins.values()).some((w) => !w.system && w.visible && !w.minimized);
  function setZoom(id: string, factor: number) {
    const w = need(id); const z = Math.min(5, Math.max(0.25, Number(factor) || 1));
    w.zoom = z; try { w.frame.style.zoom = String(z); } catch { /* ignore */ }
    emitWin("zoom", w, { factor: z });
  }

  // The dock keeps an icon for a running mac app with no windows; clicking it is an "activate".
  let appItemEl: HTMLElement | null = null;
  function renderAppItem() {
    const want = state.os === "mac" && appRunning && appWindowCount() === 0;
    if (!want) { appItemEl?.remove(); appItemEl = null; return; }
    const bar = barSlot();
    if (appItemEl && appItemEl.parentNode === bar) return;
    appItemEl?.remove();
    const el = elementFromHtml(doc, chrome.taskbarItemHtml({ os: state.os, id: "__app__", title: app, focused: false, minimized: false }));
    if (!el) return;
    el.setAttribute("data-app-item", "true");
    el.addEventListener("click", () => { record("window.activate", { hasVisibleWindows: false }); emit("activate", { hasVisibleWindows: false }); });
    addToBar(bar, el); appItemEl = el;
  }
  function setTitle(id: string, title: string, explicit = true) {
    const w = need(id); w.title = String(title); if (explicit) w.titleExplicit = true;
    syncWindow(w); emitWin("title", w, { title: w.title });
  }
  function setMenu(id: string, menu: MenuItem[] | null) {
    const w = need(id); w.menu = menu;
    rebuildChrome(w); emitWin("menu", w, { labels: menu ? menu.map(labelOf) : null });
  }
  function setVisible(id: string, on: boolean) {
    const w = need(id); if (w.visible === on) return;
    w.visible = on;
    if (on) setFocus(w); else if (focusedId === id) focusNext(id); else syncAll();
    syncWindow(w); emitWin(on ? "show" : "hide", w);
  }
  function load(id: string, url: string) {
    const w = need(id); w.url = url; w.frame.setAttribute("src", url);
    emitWin("load", w, { url });
  }

  const windows = {
    create: (o: WindowOptions = {}): WindowInfo => create(o),
    createSystem: (o: SystemWindowOptions): WindowInfo => create(o, o),
    /** The app's own windows. `{ system: true }` adds the system apps' windows (Files, Settings...). */
    list: (o?: { system?: boolean }): WindowInfo[] => Array.from(wins.values()).filter((w) => !w.system || o?.system === true).map(infoOf),
    get: (id: string): WindowInfo | null => { const w = wins.get(id); return w ? infoOf(w) : null; },
    focus, close, destroy: destroyWin, closeAll, onCloseRequested, minimize, maximize, restore,
    workArea: (): WindowBounds => { const a = area(); return { x: 0, y: 0, width: a.width, height: a.height }; },
    setZoom, getZoom: (id: string): number => need(id).zoom,
    setBounds: (id: string, b: Partial<WindowBounds>) => applyBounds(need(id), b),
    setTitle: (id: string, t: string) => setTitle(id, t),
    setMenu, frameOf: (id: string): HTMLIFrameElement | null => { const w = wins.get(id); return w && !w.system ? w.frame : null; },
    show: (id: string) => setVisible(id, true), hide: (id: string) => setVisible(id, false),
    setFullscreen, load,
    getMenu: (id: string): MenuItem[] | null => { const w = need(id); return w.menu === undefined ? rawAppMenu() : w.menu; },
  };

  // ---- taskbar / dock, menu bar, tray: slots the frame owns, items the host owns ----
  /** Adds an item before the system shell's own items (pinned apps, Launchpad, Trash), so the app's items come first in the DOM. The shell orders them on screen with CSS. */
  function addToBar(bar: HTMLElement, el: HTMLElement) {
    let before: Element | null = null;
    for (const c of Array.from(bar.children)) if (c.hasAttribute?.("data-sys-owned") || c.hasAttribute?.("data-sys-placeholder")) { before = c; break; }
    bar.insertBefore(el, before);
  }
  function barSlot(): HTMLElement {
    const want = state.os === "mac" ? "dock" : "taskbar";
    const other = want === "dock" ? "taskbar" : "dock";
    let el = slot(want) ?? slot(other);
    if (!el) { el = h(doc, "div", { "data-part": want, role: "toolbar", "aria-label": "Running apps" }); root.appendChild(el); }
    if (el.getAttribute("data-part") !== want) {
      el.setAttribute("data-part", want);
      const cls = (el.getAttribute("class") ?? "").split(/\s+/).filter((c) => c && c !== "sd-taskbar" && c !== "sd-dock");
      cls.push("sd-" + want); el.setAttribute("class", cls.join(" "));
    }
    return el;
  }
  function renderTaskItem(w: Win) {
    const old = taskEls.get(w.id);
    if (!w.visible) { old?.remove(); taskEls.delete(w.id); return; }
    const el = elementFromHtml(doc, chrome.taskbarItemHtml({ os: state.os, id: w.id, title: w.title, focused: focusedId === w.id, minimized: w.minimized, icon: w.system?.icon, appId: w.system?.appId }));
    if (!el) return;
    if (w.system) { el.setAttribute("data-app-id", w.system.appId); el.setAttribute("data-system", "true"); }
    try { sysHooks?.taskItem(el, { windowId: w.id, appId: w.system?.appId ?? null }); } catch { /* the shell's decoration is optional */ }
    el.addEventListener("click", () => {
      if (state.os === "mac") emit("activate", { hasVisibleWindows: hasVisible() });
      if (w.minimized) { w.minimized = false; setFocus(w); emitWin("restore", w); }
      else if (focusedId === w.id && state.os !== "mac") minimize(w.id);
      else focus(w.id);
    });
    const bar = barSlot();
    if (old && old.parentNode) old.parentNode.replaceChild(el, old); else addToBar(bar, el);
    if (el.parentNode !== bar) addToBar(bar, el);
    taskEls.set(w.id, el);
  }

  const menuBarWrap = h(doc, "div", { "data-owner": "host" }); css(menuBarWrap, { display: "contents" });
  function renderMenuBar() {
    const s = ensureSlot("menu-bar");
    if (menuBarWrap.parentNode !== s) s.appendChild(menuBarWrap);
    clear(menuBarWrap);
    const html = chrome.menuBarHtml(state.os, app, splitMac(rawAppMenu() ?? []).rest);
    if (!html || state.os !== "mac") return;
    menuBarWrap.innerHTML = html;
    const items = Array.from(menuBarWrap.querySelectorAll(part("menu-bar-item")));
    const btns = items.length ? items : Array.from(menuBarWrap.querySelectorAll("button"));
    for (const b of btns) b.addEventListener("click", () => { const m = fullAppMenu(); if (m) openTopMenu(b as HTMLElement, m); });
  }

  /** Finds the top level menu item a bar button stands for: by `data-item-id`, then by the button's text. */
  function topItemFor(btn: HTMLElement, menu: MenuItem[]): MenuItem | null {
    const id = btn.getAttribute("data-item-id");
    const text = (btn.textContent ?? "").trim();
    if (id === "app" && state.os === "mac") return menu[0] ?? null;
    const vis = menu.filter((i) => !isSeparator(i) && isVisible(i));
    return vis.find((i) => id !== null && (i.id === id || i.label === id || idOf(i) === id || labelOf(i) === id || i.role === id))
      ?? vis.find((i) => labelOf(i) === text) ?? null;
  }
  function openTopMenu(btn: HTMLElement, menu: MenuItem[]) {
    const item = topItemFor(btn, menu);
    if (!item || !isEnabled(item)) return;
    const sub = submenuOf(item);
    if (!sub) { activateItem(item, menu, [labelOf(item)]); return; }
    const r = btn.getBoundingClientRect?.() ?? { left: 0, bottom: 0 };
    const at = toLocal(root, { x: r.left, y: r.bottom });
    btn.setAttribute("aria-expanded", "true");
    void menus.show(sub, { x: at.x, y: at.y, label: labelOf(item), path: [labelOf(item)] }).then(() => btn.setAttribute("aria-expanded", "false"));
  }

  type TrayItem = { id: string; tooltip: string; title: string; menu: MenuItem[]; left?: boolean; right?: boolean };
  const trayMap = new Map<string, TrayItem>();
  const trayEls = new Map<string, HTMLElement>();
  const trayCbs = new Map<TrayEventName, Set<(e: TrayEvent) => void>>();
  let trayCounter = 0;
  const trayInfo = (t: TrayItem): TrayInfo => ({ id: t.id, tooltip: t.tooltip, title: t.title, menu: t.menu, menuOnLeftClick: t.left ?? state.os === "mac", menuOnRightClick: t.right ?? true });
  function trayRect(id: string): { x: number; y: number; width: number; height: number } | null {
    const el = trayEls.get(id); const r = el?.getBoundingClientRect?.();
    if (!el || !r) return null;
    const p = toLocal(root, { x: r.left, y: r.top }); const sc = scaleOf(root);
    return { x: p.x, y: p.y, width: r.width / sc, height: r.height / sc };
  }
  /** Which pointer events each OS reports for a tray icon (Linux reports clicks only; middle click is a windows event). */
  function trayReports(type: TrayEventName): boolean {
    if (state.os === "linux") return type === "click" || type === "right-click" || type === "double-click";
    if (state.os === "mac") return type !== "middle-click";
    return true;
  }
  function trayEmit(type: TrayEventName, id: string, button: "left" | "right" | "middle", count: number, openedMenu: boolean) {
    if (!trayReports(type)) return;
    const rect = trayRect(id) ?? { x: 0, y: 0, width: 0, height: 0 };
    const ev: TrayEvent = { type, id, button, count, position: { x: rect.x, y: rect.y }, rect, x: rect.x, y: rect.y, bounds: rect, openedMenu };
    if (type !== "mouse-move") record(`tray.${type}`, { id, openedMenu });
    for (const cb of Array.from(trayCbs.get(type) ?? [])) { try { cb(ev); } catch { /* a listener's error is not ours */ } }
  }
  function openTrayMenu(id: string): Promise<string | null> {
    const t = trayMap.get(id); if (!t || !t.menu.length) return Promise.resolve(null);
    const el = trayEls.get(id);
    const r = el?.getBoundingClientRect?.() ?? { left: lastPointer.x, top: lastPointer.y, bottom: lastPointer.y };
    const at = toLocal(root, { x: r.left, y: state.os === "windows" ? r.top : r.bottom });
    return menus.show(t.menu, { x: at.x, y: at.y, up: state.os === "windows", label: t.tooltip || t.title || "Tray menu" });
  }
  /** What a real pointer does on a tray icon: report the event, and open the menu when this OS does for that button. */
  function trayPointer(id: string, kind: "click" | "right-click" | "double-click" | "middle-click", count = 1): Promise<string | null> {
    const t = trayMap.get(id); if (!t) return Promise.resolve(null);
    const info = trayInfo(t);
    const button = kind === "right-click" ? "right" : kind === "middle-click" ? "middle" : "left";
    const opens = t.menu.length > 0 && ((kind === "click" && info.menuOnLeftClick) || (kind === "right-click" && info.menuOnRightClick));
    trayEmit(kind, id, button, kind === "double-click" ? 2 : count, opens);
    return opens ? openTrayMenu(id) : Promise.resolve(null);
  }
  function renderTray() {
    const s = ensureSlot("tray");
    for (const el of trayEls.values()) el.remove();
    trayEls.clear();
    for (const t of trayMap.values()) {
      // Windows shows no title text next to a tray icon.
      const el = elementFromHtml(doc, chrome.trayItemHtml({ id: t.id, tooltip: t.tooltip, title: state.os === "windows" ? undefined : t.title || undefined }));
      if (!el) continue;
      el.addEventListener("click", (e: Event) => { void trayPointer(t.id, "click", (e as unknown as { detail?: number }).detail || 1); });
      el.addEventListener("dblclick", () => { void trayPointer(t.id, "double-click"); });
      el.addEventListener("contextmenu", (e: Event) => { e.preventDefault?.(); void trayPointer(t.id, "right-click"); });
      el.addEventListener("auxclick", (e: Event) => { if ((e as unknown as { button?: number }).button === 1) void trayPointer(t.id, "middle-click"); });
      el.addEventListener("mouseenter", () => trayEmit("mouse-enter", t.id, "left", 0, false));
      el.addEventListener("mouseleave", () => trayEmit("mouse-leave", t.id, "left", 0, false));
      el.addEventListener("mousemove", () => trayEmit("mouse-move", t.id, "left", 0, false));
      s.appendChild(el); trayEls.set(t.id, el);
    }
  }
  function refresh() { barSlot(); for (const w of wins.values()) renderTaskItem(w); renderAppItem(); renderMenuBar(); renderTray(); }

  // ---- menus ----
  const lastPointer = { x: 20, y: 20 };
  let hiddenByHide: string[] = [];
  type FrameParts = { cw: any; d: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  function frameParts(w?: Win): FrameParts | null {
    try { const cw = (w?.frame.contentWindow as unknown) as FrameParts["cw"]; return cw && cw.document ? { cw, d: cw.document } : null; } catch { return null; }
  }
  const isField = (a: any) => !!a && typeof a.selectionStart === "number" && typeof a.value === "string"; // eslint-disable-line @typescript-eslint/no-explicit-any
  function selectionText(f: FrameParts): string {
    const a = f.d.activeElement;
    if (isField(a) && a.selectionEnd > a.selectionStart) return a.value.slice(a.selectionStart, a.selectionEnd);
    try { return String(f.cw.getSelection?.() ?? ""); } catch { return ""; }
  }
  function replaceSelection(f: FrameParts, text: string) {
    const a = f.d.activeElement;
    if (isField(a) && typeof a.setRangeText === "function") {
      a.setRangeText(text, a.selectionStart, a.selectionEnd, "end");
      try { a.dispatchEvent(new f.cw.Event("input", { bubbles: true })); } catch { /* no Event class */ }
    } else if (a && a.isContentEditable) { try { f.d.execCommand?.(text ? "insertText" : "delete", false, text); } catch { /* not allowed */ } }
  }
  /** Edit roles act on the focused window's document and the simulated clipboard (browsers refuse script paste). */
  function editRole(r: string, fw?: Win) {
    const f = frameParts(fw); if (!f) return;
    switch (r) {
      case "copy": { const t = selectionText(f); if (t) clipboard.writeText(t); break; }
      case "cut": { const t = selectionText(f); if (t) { clipboard.writeText(t); replaceSelection(f, ""); } break; }
      case "paste": case "pasteandmatchstyle": { const t = clipboard.readText(); if (t) replaceSelection(f, t); break; }
      case "delete": replaceSelection(f, ""); break;
      case "selectall": { const a = f.d.activeElement; if (isField(a) && typeof a.select === "function") a.select(); else { try { f.d.execCommand?.("selectAll"); } catch { /* not allowed */ } } break; }
      default: try { f.d.execCommand?.(r); } catch { /* not allowed */ }
    }
  }
  function hideApp() { hiddenByHide = Array.from(wins.values()).filter((w) => !w.system && w.visible && !w.minimized).map((w) => w.id); for (const id of hiddenByHide) minimize(id); }
  function showApp() { for (const id of hiddenByHide) { const w = wins.get(id); if (w?.minimized) { w.minimized = false; syncWindow(w); emitWin("restore", w); } } hiddenByHide = []; if (focusedId == null) focusNext(); }
  function runRole(role: string) {
    const r = role.toLowerCase();
    const fw = focusedId ? wins.get(focusedId) : undefined;
    record("menu.role", { role });
    switch (r) {
      case "quit": void closeAll().then((ok) => { if (ok) record("app.quit", {}); }); break;
      case "close": case "closewindow": if (fw) void close(fw.id); break;
      case "minimize": if (fw) minimize(fw.id); break;
      case "zoom": if (fw) { if (fw.maximized) restore(fw.id); else maximize(fw.id); } break;
      case "togglefullscreen": if (fw) setFullscreen(fw.id, !fw.fullscreen); break;
      case "reload": case "forcereload": if (fw) { try { fw.frame.contentWindow?.location.reload(); } catch { /* frame not reachable */ } } break;
      case "undo": case "redo": case "cut": case "copy": case "paste": case "pasteandmatchstyle": case "selectall": case "delete": editRole(r, fw); break;
      case "about": void dialog.message({ type: "info", title: `About ${app}`, message: app, detail: `Running in the Shipvo desktop simulator on ${state.os === "mac" ? "macOS" : state.os === "windows" ? "Windows" : "Linux"}.`, buttons: ["OK"], windowId: fw?.id }); break;
      case "zoomin": if (fw) setZoom(fw.id, Math.round((fw.zoom + 0.1) * 100) / 100); break;
      case "zoomout": if (fw) setZoom(fw.id, Math.round((fw.zoom - 0.1) * 100) / 100); break;
      case "resetzoom": if (fw) setZoom(fw.id, 1); break;
      case "hide": hideApp(); break;
      case "unhide": showApp(); break;
      case "hideothers": break;
      case "front": showApp(); if (fw) setFocus(fw); break;
      default: break; // toggleDevTools, services, help: logged above, nothing to draw
    }
  }
  function activateItem(item: MenuItem, siblings: MenuItem[], path: string[]): boolean {
    if (!isEnabled(item)) return false;
    applyCheck(item, siblings);
    record("menu.click", { path, id: item.id ?? null, role: item.role ?? null, ...(item.type === "checkbox" || item.type === "radio" ? { checked: !!item.checked } : {}) });
    if (item.click) { try { item.click(); } catch (e) { record("menu.error", { path, message: String((e as Error)?.message ?? e) }); } }
    else if (item.role) runRole(item.role);
    return true;
  }
  const menus = createMenuLayer({ doc, root, overlay, os: getOs, activate: activateItem, log: record });
  function refreshMenus() { for (const w of wins.values()) rebuildChrome(w); renderMenuBar(); }
  const currentMenu = searchMenu;
  /** The application menu as the app set it (or the default), including the app menu on mac. */
  const fullAppMenu = (): MenuItem[] | null => {
    const m = rawAppMenu();
    if (state.os === "mac") { const sp = splitMac(m ?? []); return [sp.appItem, ...sp.rest]; }
    return m ? m.filter((i) => !isAppRole(i)) : null;
  };

  const siblingsFor = (items: MenuItem[], item: MenuItem): MenuItem[] => siblingsOf(items, item, state.os);
  const menu = {
    setApplicationMenu(m: MenuItem[] | null) { appMenu = m; appMenuSet = true; record("menu.set", { labels: m ? m.map(labelOf) : null }); refreshMenus(); },
    getApplicationMenu: (): MenuItem[] | null => rawAppMenu(),
    popup(items: MenuItem[], at?: { x: number; y: number; windowId?: string }): Promise<string | null> {
      const w = at?.windowId ? wins.get(at.windowId) : undefined;
      const x = at ? at.x + (w?.x ?? 0) : lastPointer.x; const y = at ? at.y + (w?.y ?? 0) : lastPointer.y;
      return menus.show(items, { x, y, label: "Context menu" });
    },
    click(p: string[]): boolean {
      const lvl = menus.openLevel();
      const candidates: { items: MenuItem[]; popup: boolean }[] = [];
      if (lvl) { candidates.push({ items: lvl.items, popup: true }, { items: lvl.root, popup: true }); }
      const cm = currentMenu(); if (cm) candidates.push({ items: cm, popup: false });
      const fm = fullAppMenu(); if (fm && fm !== cm) candidates.push({ items: fm, popup: false });
      for (const c of candidates) {
        const found = findByPath(c.items, p, state.os);
        if (!found) continue;
        if (!isEnabled(found)) return false;
        if (submenuOf(found, state.os) && !found.click) return false;
        if (c.popup) menus.closeAll(idOf(found));
        return activateItem(found, siblingsFor(c.items, found), p);
      }
      return false;
    },
    closeAll: () => menus.closeAll(null),
  };

  // ---- shortcuts ----
  const registered: { accel: string; cb: () => void }[] = [];
  const canon = (a: string) => { const p = parseAccelerator(a, state.os); return p ? canonicalAccelerator(p) : null; };
  const shortcuts = {
    register(accelerator: string, cb: () => void): boolean {
      const c = canon(accelerator); if (!c || registered.some((r) => canon(r.accel) === c)) return false;
      registered.push({ accel: accelerator, cb }); record("shortcut.register", { accelerator }); return true;
    },
    unregister(accelerator: string) {
      const c = canon(accelerator); const i = registered.findIndex((r) => canon(r.accel) === c);
      if (c && i >= 0) { registered.splice(i, 1); record("shortcut.unregister", { accelerator }); }
    },
    unregisterAll() { registered.length = 0; record("shortcut.unregisterAll", {}); },
    isRegistered(accelerator: string) { const c = canon(accelerator); return !!c && registered.some((r) => canon(r.accel) === c); },
    press(accelerator: string): boolean {
      const c = canon(accelerator); if (!c || c.startsWith("inert:")) return false;
      const hit = registered.find((r) => canon(r.accel) === c);
      if (hit) { record("shortcut.press", { accelerator, via: "shortcut" }); hit.cb(); return true; }
      for (const m of [currentMenu(), fullAppMenu()]) {
        const r = m ? findByAccelerator(m, c, state.os) : null;
        if (r) { record("shortcut.press", { accelerator, via: "menu", path: r.path }); return activateItem(r.item, r.siblings, r.path); }
      }
      return false;
    },
  };

  const focusedWin = (): Win | undefined => (focusedId ? wins.get(focusedId) : undefined);
  function cycleWindows(back: boolean) {
    const live = order.filter((id) => wins.get(id)?.visible);
    if (live.length < 2) return;
    focus(back ? live[0] : live[live.length - 2]);
  }
  /** Opens the top level menu of a window that matches. Used by F10 and the Alt+letter mnemonics. */
  function openWindowMenu(w: Win, match: (item: MenuItem, index: number) => boolean): boolean {
    const menu = effectiveMenu(w); if (!menu) return false;
    const vis = menu.filter((i) => !isSeparator(i) && isVisible(i));
    const idx = vis.findIndex(match); if (idx < 0) return false;
    const btn = Array.from(w.el.querySelectorAll(part("window-menu-item")))[idx] as HTMLElement | undefined;
    if (btn) { openTopMenu(btn, menu); return true; }
    const sub = submenuOf(vis[idx], state.os); if (!sub) return false;
    void menus.show(sub, { x: w.x, y: w.y + 40, label: labelOf(vis[idx]), path: [labelOf(vis[idx])] });
    return true;
  }
  type Keys = { key?: string; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean; preventDefault?: () => void };
  /** Alt+F4 and Alt+Tab belong to the OS: they come before anything the app registered. */
  function osKey(e: Keys): boolean {
    if (state.os === "mac" || !e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.key === "F4") { e.preventDefault?.(); record("shortcut.system", { keys: "Alt+F4", action: "close" }); const fw = focusedWin(); if (fw) void close(fw.id); else void closeAll(); return true; }
    if (e.key === "Tab") { e.preventDefault?.(); record("shortcut.system", { keys: "Alt+Tab", action: "switch" }); cycleWindows(!!e.shiftKey); return true; }
    return false;
  }
  /** What the OS does with a key the app did not claim (the study's shortcut table). */
  function systemShortcut(e: Keys): boolean {
    const fw = focusedWin(); const k = e.key ?? "";
    const only = (c: boolean, a: boolean, s: boolean, m: boolean) => !!e.ctrlKey === c && !!e.altKey === a && !!e.shiftKey === s && !!e.metaKey === m;
    const done = (keys: string, action: string, fn: () => void) => { e.preventDefault?.(); record("shortcut.system", { keys, action }); fn(); return true; };
    if (state.os === "mac") {
      const lk = k.toLowerCase();
      if (only(false, false, false, true)) {
        if (lk === "q") return done("Cmd+Q", "quit", () => runRole("quit"));
        if (lk === "w" && fw) return done("Cmd+W", "close", () => void close(fw.id));
        if (lk === "m" && fw) return done("Cmd+M", "minimize", () => minimize(fw.id));
        if (lk === "h") return done("Cmd+H", "hide", hideApp);
        if (k === "`") return done("Cmd+`", "next-window", () => cycleWindows(false));
      }
      if (only(false, true, false, true) && lk === "h") return done("Option+Cmd+H", "hide-others", () => runRole("hideOthers"));
      if (only(true, false, false, true) && lk === "f" && fw) return done("Ctrl+Cmd+F", "fullscreen", () => setFullscreen(fw.id, !fw.fullscreen));
      return false;
    }
    if (fw && only(false, false, false, false) && k === "F10") return done("F10", "menu", () => { openWindowMenu(fw, () => true); });
    if (fw && only(false, true, false, false) && k.length === 1) {
      const letter = k.toUpperCase();
      if (effectiveMenu(fw)?.some((i) => mnemonicOf(i) === letter)) return done("Alt+" + letter, "mnemonic", () => { openWindowMenu(fw, (i) => mnemonicOf(i) === letter); });
    }
    return false;
  }
  function onKey(e: KeyboardEvent) {
    if (dialogs.length) { if (e.key === "Escape" || (state.os === "mac" && e.metaKey && e.key === ".")) { e.preventDefault?.(); dialogs[dialogs.length - 1].cancel(); } return; }
    if (menus.isOpen()) { if (menus.handleKey(e)) return; }
    if (osKey(e)) return;
    const ev = e as unknown as Parameters<typeof matchesEvent>[1];
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^F\d+$/.test(eventKey(ev))) return;
    const hit = registered.find((r) => { const p = parseAccelerator(r.accel, state.os); return p ? matchesEvent(p, ev) : false; });
    if (hit) { e.preventDefault?.(); record("shortcut.press", { accelerator: hit.accel, via: "shortcut" }); hit.cb(); return; }
    for (const m of [currentMenu(), fullAppMenu()]) {
      const r = m ? findByEvent(m, ev, state.os) : null;
      // An Edit role with no click of its own (Ctrl+C/X/V/A/Z) is left to the browser: it reaches the real
      // system clipboard, which script cannot read. Only the menu click goes through the simulated one.
      if (r && !r.item.click && NATIVE_EDIT_ROLES.has(String(r.item.role ?? "").toLowerCase())) { record("shortcut.press", { accelerator: r.item.accelerator ?? null, via: "native", path: r.path }); return; }
      if (r) { e.preventDefault?.(); record("shortcut.press", { accelerator: r.item.accelerator ?? null, via: "menu", path: r.path }); activateItem(r.item, r.siblings, r.path); return; }
    }
    if (systemShortcut(e)) return;
  }
  doc.addEventListener("keydown", onKey as EventListener);
  const track = (e: Event) => { const p = e as unknown as { clientX?: number; clientY?: number }; if (typeof p.clientX === "number") { const l = toLocal(root, { x: p.clientX, y: p.clientY ?? 0 }); lastPointer.x = l.x; lastPointer.y = l.y; } };
  doc.addEventListener("pointermove", track); doc.addEventListener("pointerdown", track);

  // ---- dialogs ----
  const dialogs: DialogRecord[] = [];
  let dialogId = 0;
  type Answer = { response?: number; paths?: string[] | null; checked?: boolean };
  const answers: Answer[] = [];
  const dctx: DialogCtx = {
    doc, overlay, os: getOs, fs: fsc.fs, pathApi, resolve: fsc.resolve,
    places: () => { const l = layoutFor(state.os, app); return [{ name: "Home", path: l.home }, { name: "Desktop", path: l.desktop }, { name: "Documents", path: l.documents }, { name: "Downloads", path: l.downloads }]; },
    register: (r) => { dialogs.push(r); }, unregister: (r) => { const i = dialogs.indexOf(r); if (i >= 0) dialogs.splice(i, 1); },
    nextId: () => ++dialogId,
  };
  const dialog = {
    open(o: Parameters<DesktopHost["dialog"]["open"]>[0] = {}): Promise<string[] | null> {
      record("dialog.open", { title: o.title ?? null, defaultPath: o.defaultPath ?? null, properties: o.properties ?? ["openFile"], windowId: o.windowId ?? null });
      const ans = answers.shift();
      if (ans) { const r = ans.paths ?? null; record("dialog.close", { kind: "open", result: r, how: "control" }); return Promise.resolve(r); }
      return new Promise((res) => { fileDialog(dctx, "open", o, (p, how) => { record("dialog.close", { kind: "open", result: p, how }); res(p); }); });
    },
    save(o: Parameters<DesktopHost["dialog"]["save"]>[0] = {}): Promise<string | null> {
      record("dialog.save", { title: o.title ?? null, defaultPath: o.defaultPath ?? null, windowId: o.windowId ?? null });
      const ans = answers.shift();
      if (ans) { const r = ans.paths?.[0] ?? null; record("dialog.close", { kind: "save", result: r, how: "control" }); return Promise.resolve(r); }
      return new Promise((res) => { fileDialog(dctx, "save", o, (p, how) => { const r = p ? p[0] : null; record("dialog.close", { kind: "save", result: r, how }); res(r); }); });
    },
    message(o: Parameters<DesktopHost["dialog"]["message"]>[0]) {
      record("dialog.message", { title: o.title ?? null, message: o.message, type: o.type ?? "none", buttons: o.buttons ?? ["OK"], windowId: o.windowId ?? null });
      const ans = answers.shift();
      if (ans) { const r = { response: ans.response ?? o.defaultId ?? 0, checked: !!ans.checked }; record("dialog.close", { kind: "message", result: r, how: "control" }); return Promise.resolve(r); }
      return new Promise<{ response: number; checked: boolean }>((res) => { messageBox(dctx, o, (r, how) => { record("dialog.close", { kind: "message", result: r, how }); res(r); }); });
    },
  };

  // ---- clipboard ----
  let clip = "";
  try { clip = storage?.getItem(CLIP_KEY) ?? ""; } catch { clip = ""; }
  const keepClip = () => { try { storage?.setItem(CLIP_KEY, clip); } catch { /* kept for this page only */ } };
  const clipboard = {
    readText: () => { record("clipboard.read", { length: clip.length }); return clip; },
    writeText: (t: string) => { clip = String(t); keepClip(); record("clipboard.write", { text: clip }); },
    clear: () => { clip = ""; keepClip(); record("clipboard.clear", {}); },
  };

  // ---- notifications ----
  const notes = new Map<string, { info: NotificationInfo; el: HTMLElement; timer?: ReturnType<typeof setTimeout> }>();
  const noteHistory: NotificationInfo[] = [];
  const noteSubs = { click: new Set<(n: NotificationInfo) => void>(), close: new Set<(n: NotificationInfo) => void>() };
  let noteCounter = 0;
  const fire = (set: Set<(n: NotificationInfo) => void>, n: NotificationInfo) => { for (const cb of Array.from(set)) { try { cb(n); } catch { /* ignore */ } } };
  function closeNote(id: string, reason: "click" | "close" | "timeout" | "replaced"): boolean {
    const n = notes.get(id); if (!n) return false;
    if (n.timer) clearTimeout(n.timer);
    n.el.remove(); notes.delete(id); n.info.closed = reason;
    record("notification.close", { id, reason });
    if (reason !== "replaced") fire(noteSubs.close, n.info);
    return true;
  }
  const notifications = {
    show(o: { title: string; body?: string; silent?: boolean; id?: string; timeoutMs?: number }): string {
      const id = o.id ?? `notification-${++noteCounter}`;
      if (notes.has(id)) closeNote(id, "replaced");
      const info: NotificationInfo = { id, title: String(o.title), body: o.body ?? "", silent: !!o.silent, t: Date.now() };
      const main = h(doc, "button", { type: "button", class: "sd-toast-main", "data-role": "open", "aria-label": info.body ? `${info.title}. ${info.body}` : info.title }, [
        h(doc, "span", { class: "sd-toast-title", text: info.title }),
        info.body ? h(doc, "span", { class: "sd-toast-body", text: info.body }) : null,
      ]);
      const x = h(doc, "button", { type: "button", class: "sd-toast-close", "data-role": "close", "aria-label": "Dismiss notification", text: "\u00D7" });
      const el = h(doc, "div", { "data-part": "toast", class: "sd-toast", role: "status", "data-notification-id": id }, [main, x]);
      main.addEventListener("click", () => notifications.click(id));
      x.addEventListener("click", () => notifications.close(id));
      (slot("toasts") ?? overlay()).appendChild(el);
      const entry: { info: NotificationInfo; el: HTMLElement; timer?: ReturnType<typeof setTimeout> } = { info, el };
      if (o.timeoutMs && o.timeoutMs > 0) { const t = setTimeout(() => closeNote(id, "timeout"), o.timeoutMs); (t as unknown as { unref?: () => void }).unref?.(); entry.timer = t; }
      notes.set(id, entry); noteHistory.push(info);
      record("notification.show", { id, title: info.title, body: info.body, silent: info.silent });
      return id;
    },
    list: (): NotificationInfo[] => Array.from(notes.values()).map((n) => ({ ...n.info })),
    history: (): NotificationInfo[] => noteHistory.map((n) => ({ ...n })),
    click(id: string): boolean {
      const n = notes.get(id); if (!n) return false;
      record("notification.click", { id }); fire(noteSubs.click, n.info);
      return closeNote(id, "click");
    },
    close: (id: string): boolean => closeNote(id, "close"),
    on(event: "click" | "close", cb: (n: NotificationInfo) => void) { noteSubs[event].add(cb); return () => { noteSubs[event].delete(cb); }; },
  };

  // ---- tray ----
  const tray = {
    create(o: { id?: string; tooltip?: string; title?: string; menu?: MenuItem[]; menuOnLeftClick?: boolean; menuOnRightClick?: boolean } = {}): string {
      const id = o.id ?? `tray-${++trayCounter}`;
      trayMap.set(id, { id, tooltip: o.tooltip ?? "", title: o.title ?? "", menu: o.menu ?? [], left: o.menuOnLeftClick, right: o.menuOnRightClick });
      record("tray.create", { id, tooltip: o.tooltip ?? "" }); renderTray(); return id;
    },
    update(id: string, patch: { tooltip?: string; title?: string; menu?: MenuItem[]; menuOnLeftClick?: boolean; menuOnRightClick?: boolean }): boolean {
      const t = trayMap.get(id); if (!t) return false;
      if (patch.tooltip !== undefined) t.tooltip = patch.tooltip;
      if (patch.title !== undefined) t.title = patch.title;
      if (patch.menu !== undefined) t.menu = patch.menu;
      if (patch.menuOnLeftClick !== undefined) t.left = patch.menuOnLeftClick;
      if (patch.menuOnRightClick !== undefined) t.right = patch.menuOnRightClick;
      record("tray.update", { id }); renderTray(); return true;
    },
    remove(id: string): boolean { if (!trayMap.delete(id)) return false; record("tray.remove", { id }); renderTray(); return true; },
    /** Opens the tray item's menu, whatever the platform's click rules are. */
    click(id: string): Promise<string | null> {
      if (!trayMap.has(id)) return Promise.resolve(null);
      record("tray.click", { id });
      return openTrayMenu(id);
    },
    list: (): TrayInfo[] => Array.from(trayMap.values()).map(trayInfo),
    on(event: TrayEventName, cb: (e: TrayEvent) => void) {
      if (!trayCbs.has(event)) trayCbs.set(event, new Set());
      trayCbs.get(event)!.add(cb);
      return () => { trayCbs.get(event)?.delete(cb); };
    },
    simulate: (id: string, kind: "click" | "right-click" | "double-click" | "middle-click") => trayPointer(id, kind),
    rect: (id: string) => trayRect(id),
  };

  // ---- shell and theme ----
  const shell = {
    openExternal(url: string) { record("shell.openExternal", { url }); return Promise.resolve(); },
    showItemInFolder(p: string) { record("shell.showItemInFolder", { path: p }); },
    openPath(p: string) { record("shell.openPath", { path: p }); return Promise.resolve(""); },
    beep() { record("shell.beep", {}); },
  };
  const themeSubs = new Set<(v: "light" | "dark") => void>();
  const theme = {
    get: (): "light" | "dark" => (state.dark ? "dark" : "light"),
    set: (v: "light" | "dark") => set({ dark: v === "dark" }),
    on(_e: "change", cb: (v: "light" | "dark") => void) { themeSubs.add(cb); return () => { themeSubs.delete(cb); }; },
  };

  // ---- set ----
  function set(patch: DesktopPatch) {
    const before = { ...state };
    if (patch.os && OSES.includes(patch.os)) { state.os = patch.os; state.platform = NODE_PLATFORM[patch.os]; }
    if (typeof patch.dark === "boolean") state.dark = patch.dark;
    if (typeof patch.online === "boolean") state.online = patch.online;
    if (typeof patch.locale === "string" && patch.locale) state.locale = patch.locale;
    const osChanged = before.os !== state.os, darkChanged = before.dark !== state.dark;
    const onlineChanged = before.online !== state.online, localeChanged = before.locale !== state.locale;
    if (!osChanged && !darkChanged && !onlineChanged && !localeChanged) return;
    syncRootAttrs();
    if (osChanged) { menus.closeAll(null); for (const w of wins.values()) rebuildChrome(w); refresh(); syncAll(); }
    if (osChanged || darkChanged) record("window.skin", { os: state.os, dark: state.dark });
    if (onlineChanged || localeChanged) record("window.env", { online: state.online, locale: state.locale });
    pushEnv({ dark: darkChanged, online: onlineChanged, locale: localeChanged });
    emit("change", { ...state });
    if (darkChanged) for (const cb of Array.from(themeSubs)) { try { cb(theme.get()); } catch { /* ignore */ } }
    // The frame may swap its bar slots while it handles "change"; draw the items again once it has.
    if (osChanged && typeof queueMicrotask === "function") queueMicrotask(refresh);
  }

  // ---- control ----
  const control = {
    seedFiles(files: Record<string, string>) { fsc.seed(files); record("fs.seed", { paths: Object.keys(files) }); },
    setClipboard(text: string) { clip = String(text); keepClip(); record("clipboard.write", { text: clip, via: "control" }); },
    answerDialog(next: Answer) { answers.push({ ...next }); },
    reset() {
      answers.length = 0;
      for (const d of Array.from(dialogs)) d.cancel();
      menus.closeAll(null);
      for (const n of notes.values()) { if (n.timer) clearTimeout(n.timer); n.el.remove(); } notes.clear(); noteHistory.length = 0;
      trayMap.clear(); renderTray();
      registered.length = 0;
      appMenu = null; appMenuSet = false;
      for (const w of Array.from(wins.values())) { if (w.id !== "main") destroyWin(w.id); }
      const main = wins.get("main");
      if (main) { main.menu = undefined; main.maximized = false; main.minimized = false; main.fullscreen = false; main.visible = true; Object.assign(main, { x: main.initial.x, y: main.initial.y, width: main.initial.width, height: main.initial.height }); rebuildChrome(main); setFocus(main); }
      refresh();
      try { api.system?.reset(); } catch { /* the layer's own reset failing must not stop the rest */ }
      clip = ""; keepClip();
      fsc.reset();
      logs.length = 0;
    },
  };

  // ---- describe ----
  function describe(): string {
    const lines: string[] = [];
    lines.push(`Desktop: ${state.os} (${state.platform}), ${state.dark ? "dark" : "light"} theme, ${state.online ? "online" : "offline"}, locale ${state.locale}.`);
    const list = Array.from(wins.values());
    if (!list.length) lines.push("Windows: none.");
    else {
      lines.push(`Windows (${list.length}):`);
      for (const w of list) {
        const flags = [focusedId === w.id ? "focused" : "", w.minimized ? "minimized" : "", w.maximized ? "maximized" : "", w.fullscreen ? "fullscreen" : "", !w.visible ? "hidden" : "", blockerOf(w) ? "blocked by a modal window" : ""].filter(Boolean).join(", ");
        lines.push(`- ${w.id} "${w.title}"${w.system ? " (system app)" : ""} ${w.width}x${w.height} at ${w.x},${w.y}${flags ? " (" + flags + ")" : ""}`);
      }
    }
    const cm = currentMenu();
    if (cm && cm.length) lines.push(`${state.os === "mac" ? "Menu bar" : "Menu"}: ${summarizeMenu(cm)}.`);
    if (dialogs.length) for (const d of dialogs) lines.push(`Open dialog: ${d.summary()}.`);
    else lines.push("No dialog open.");
    const lvl = menus.openLevel();
    if (lvl) lines.push(`Open menu${lvl.path.length ? " " + lvl.path.join(" > ") : ""}: ${summarizeMenu(lvl.items)}.`);
    if (trayMap.size) lines.push(`Tray: ${Array.from(trayMap.values()).map((t) => t.tooltip || t.title || t.id).join(", ")}.`);
    if (notes.size) lines.push(`Notifications: ${Array.from(notes.values()).map((n) => `"${n.info.title}"${n.info.body ? " (" + n.info.body + ")" : ""}`).join(", ")}.`);
    return lines.join("\n");
  }

  ensureSlots();
  renderMenuBar();

  const api: DesktopHost = {
    get os() { return state.os; }, get platform() { return state.platform; }, get dark() { return state.dark; },
    get online() { return state.online; }, get locale() { return state.locale; }, get app() { return app; },
    set, windows, menu, dialog, fs, paths, clipboard, notifications, tray, shortcuts, shell, theme,
    log: () => logs.slice(), clearLog: () => { logs.length = 0; },
    record,
    on<K extends keyof HostEventMap>(event: K, cb: (p: HostEventMap[K]) => void) {
      (subs[event] as Set<(p: HostEventMap[K]) => void>).add(cb);
      return () => { (subs[event] as Set<(p: HostEventMap[K]) => void>).delete(cb); };
    },
    control, describe, refresh,
    get appRunning() { return appRunning; },
    setAppRunning(on: boolean) { appRunning = !!on; record("window.app-running", { running: appRunning }); renderAppItem(); },
    system: null,
  };

  // The system layer (taskbar and Start menu, tray, quick settings, clock and calendar, desktop icons, system apps).
  // A page whose DOM cannot draw it (the unit tests' small fake DOM has no classList) gets none, as does `system: false`.
  const canDraw = typeof (root as unknown as { classList?: unknown }).classList === "object" && typeof root.querySelector === "function";
  if (opts.system !== false && canDraw) {
    try {
      const layer = installSystemLayer(api, root, { apps: opts.systemApps, setOnline: (online) => set({ online }) });
      sysHooks = layer.hooks;
      (api as { system: DesktopHost["system"] }).system = layer.layer;
    } catch (e) { record("system.error", { where: "install", message: String((e as Error)?.message ?? e) }); }
  }
  return api;
}
