// The simulated desktop. One state object, windows and system UI drawn as DOM into the slots the frame provides,
// a log where every entry is marked simulated, and a control surface for tests and agents.
// Nothing here touches the real machine. No Node imports: this runs in the browser.
import { NODE_PLATFORM } from "../types.ts";
import type {
  CreateDesktopHostOptions, DesktopChrome, DesktopHost, DesktopOS, DesktopPatch, DesktopState, DirEntry, HostEventMap, LogEntry,
  MenuItem, NotificationInfo, TrayInfo, WindowAction, WindowBounds, WindowInfo, WindowOptions,
} from "../types.ts";
import { eventKey, matchesEvent, parseAccelerator, canonicalAccelerator } from "./accel.ts";
import { defaultChrome } from "./default-chrome.ts";
import { fileDialog, messageBox } from "./dialogs.ts";
import type { DialogCtx, DialogRecord } from "./dialogs.ts";
import { clear, css, elementFromHtml, h, layoutSize, scaleOf, toLocal } from "./dom.ts";
import { createFs } from "./fs.ts";
import type { StorageLike } from "./fs.ts";
import { createMenuLayer } from "./menus.ts";
import {
  applyCheck, findByAccelerator, findByEvent, findByPath, idOf, isEnabled, isSeparator, isVisible, labelOf, siblingsOf, submenuOf, summarizeMenu,
} from "./menu-model.ts";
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
  const subs: { [K in keyof HostEventMap]: Set<(p: HostEventMap[K]) => void> } = { change: new Set(), window: new Set(), log: new Set() };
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
  const bound = new WeakSet<object>();
  const taskEls = new Map<string, HTMLElement>();

  const effectiveMenu = (w: Win): MenuItem[] | undefined => {
    const m = w.menu === undefined ? appMenu : w.menu;
    return m ?? undefined;
  };
  const blockerOf = (w: Win): Win | null => { for (const o of wins.values()) if (o.modal && o.parent === w.id) return o; return null; };
  const infoOf = (w: Win): WindowInfo => ({
    id: w.id, title: w.title, x: w.x, y: w.y, width: w.width, height: w.height, focused: focusedId === w.id, minimized: w.minimized,
    maximized: w.maximized, fullscreen: w.fullscreen, visible: w.visible, url: w.url,
  });
  function emitWin(action: WindowAction, w: Win, extra: Record<string, unknown> = {}) {
    if (action !== "blur") record(`window.${action}`, { id: w.id, ...extra });
    emit("window", { action, id: w.id, info: infoOf(w) });
  }
  const need = (id: string): Win => { const w = wins.get(id); if (!w) throw new Error(`No window with id "${id}"`); return w; };

  function chromeHtml(w: Win): string {
    return chrome.windowHtml({ os: state.os, id: w.id, title: w.title, focused: focusedId === w.id, maximized: w.maximized, frameless: w.frameless, menu: effectiveMenu(w) });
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
  const syncAll = () => { for (const w of wins.values()) syncWindow(w); };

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

  function create(o: WindowOptions = {}): WindowInfo {
    let id = o.id;
    if (!id) id = counter === 0 && !wins.has("main") ? "main" : `window-${counter + 1}`;
    if (wins.has(id)) throw new Error(`A window with id "${id}" already exists`);
    counter++;
    const a = area(); const n = wins.size;
    const width = Math.min(o.width ?? 800, Math.max(200, a.width)); const height = Math.min(o.height ?? 600, Math.max(150, a.height));
    const x = o.x ?? Math.min(40 + 30 * (n % 8), Math.max(0, a.width - width)); const y = o.y ?? Math.min(30 + 30 * (n % 8), Math.max(0, a.height - height));
    const parent = o.modal ? (o.parent ?? focusedId ?? undefined) : o.parent;
    const w: Win = {
      id, title: o.title ?? app, titleExplicit: o.title !== undefined, url: o.url ?? appUrl,
      x, y, width, height, minWidth: o.minWidth ?? 200, minHeight: o.minHeight ?? 120,
      resizable: o.resizable !== false, frameless: !!o.frameless, modal: !!o.modal, parent,
      visible: o.show !== false, minimized: false, maximized: false, fullscreen: false, restoreBounds: null,
      initial: { x, y, width, height }, menu: undefined, el: null as unknown as HTMLElement, content: null as unknown as HTMLElement, frame: null as unknown as HTMLIFrameElement, mq: [],
    };
    const el = elementFromHtml(doc, chromeHtml(w)) ?? h(doc, "div", { "data-part": "window", class: "sd-window" }, [h(doc, "div", { "data-part": "window-content" })]);
    let content = el.querySelector(part("window-content")) as HTMLElement | null;
    if (!content) { content = h(doc, "div", { "data-part": "window-content" }); el.appendChild(content); }
    const frame = h(doc, "iframe", { src: w.url, title: w.title, "data-part": "window-frame" }) as HTMLIFrameElement;
    css(frame, { width: "100%", height: "100%", border: "0" });
    content.appendChild(frame);
    w.el = el; w.content = content; w.frame = frame;
    wins.set(id, w); order.push(id);
    windowsLayer().appendChild(el);
    bindChrome(w);
    frame.addEventListener("load", () => onFrameLoad(w));
    emitWin("create", w, { title: w.title, url: w.url });
    if (w.visible) setFocus(w); else syncAll();
    return infoOf(w);
  }

  function onFrameLoad(w: Win) {
    let cw: Window | null = null;
    try { cw = w.frame.contentWindow; } catch { cw = null; }
    if (!cw) return;
    try {
      const d = cw.document;
      d.addEventListener("keydown", onKey as EventListener);
      d.addEventListener("pointerdown", () => focus(w.id));
      if (!w.titleExplicit && d.title && d.title !== w.title) setTitle(w.id, d.title, false);
    } catch { /* cross-origin frame: no hooks */ }
    applyEnv(w, cw);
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
  function close(id: string) {
    const w = wins.get(id); if (!w) return;
    for (const c of Array.from(wins.values())) if (c.parent === id) close(c.id);
    const last = infoOf(w);
    wins.delete(id); order = order.filter((i) => i !== id);
    w.el.remove();
    taskEls.get(id)?.remove(); taskEls.delete(id);
    record("window.close", { id });
    const wasFocused = focusedId === id;
    if (wasFocused) { focusedId = null; const p = w.parent ? wins.get(w.parent) : undefined; if (p && p.visible && !p.minimized) setFocus(p); else focusNext(id); } else syncAll();
    emit("window", { action: "close", id, info: { ...last, focused: false } });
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
    create,
    list: (): WindowInfo[] => Array.from(wins.values()).map(infoOf),
    get: (id: string): WindowInfo | null => { const w = wins.get(id); return w ? infoOf(w) : null; },
    focus, close, minimize, maximize, restore,
    setBounds: (id: string, b: Partial<WindowBounds>) => applyBounds(need(id), b),
    setTitle: (id: string, t: string) => setTitle(id, t),
    setMenu, frameOf: (id: string): HTMLIFrameElement | null => wins.get(id)?.frame ?? null,
    show: (id: string) => setVisible(id, true), hide: (id: string) => setVisible(id, false),
    setFullscreen, load,
    getMenu: (id: string): MenuItem[] | null => { const w = need(id); return w.menu === undefined ? appMenu : w.menu; },
  };

  // ---- taskbar / dock, menu bar, tray: slots the frame owns, items the host owns ----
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
    const el = elementFromHtml(doc, chrome.taskbarItemHtml({ os: state.os, id: w.id, title: w.title, focused: focusedId === w.id, minimized: w.minimized }));
    if (!el) return;
    el.addEventListener("click", () => {
      if (w.minimized) { w.minimized = false; setFocus(w); emitWin("restore", w); }
      else if (focusedId === w.id && state.os !== "mac") minimize(w.id);
      else focus(w.id);
    });
    const bar = barSlot();
    if (old && old.parentNode) old.parentNode.replaceChild(el, old); else bar.appendChild(el);
    if (el.parentNode !== bar) bar.appendChild(el);
    taskEls.set(w.id, el);
  }

  const menuBarWrap = h(doc, "div", { "data-owner": "host" }); css(menuBarWrap, { display: "contents" });
  function renderMenuBar() {
    const s = ensureSlot("menu-bar");
    if (menuBarWrap.parentNode !== s) s.appendChild(menuBarWrap);
    clear(menuBarWrap);
    const html = chrome.menuBarHtml(state.os, app, appMenu ?? []);
    if (!html || state.os !== "mac") return;
    menuBarWrap.innerHTML = html;
    const items = Array.from(menuBarWrap.querySelectorAll(part("menu-bar-item")));
    const btns = items.length ? items : Array.from(menuBarWrap.querySelectorAll("button"));
    for (const b of btns) b.addEventListener("click", () => { if (appMenu) openTopMenu(b as HTMLElement, appMenu); });
  }

  /** Finds the top level menu item a bar button stands for: by `data-item-id`, then by the button's text. */
  function topItemFor(btn: HTMLElement, menu: MenuItem[]): MenuItem | null {
    const id = btn.getAttribute("data-item-id");
    const text = (btn.textContent ?? "").trim();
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

  const trayMap = new Map<string, TrayInfo>();
  const trayEls = new Map<string, HTMLElement>();
  let trayCounter = 0;
  function renderTray() {
    const s = ensureSlot("tray");
    for (const el of trayEls.values()) el.remove();
    trayEls.clear();
    for (const t of trayMap.values()) {
      const el = elementFromHtml(doc, chrome.trayItemHtml({ id: t.id, tooltip: t.tooltip, title: t.title || undefined }));
      if (!el) continue;
      el.addEventListener("click", () => { void tray.click(t.id); });
      s.appendChild(el); trayEls.set(t.id, el);
    }
  }
  function refresh() { barSlot(); for (const w of wins.values()) renderTaskItem(w); renderMenuBar(); renderTray(); }

  // ---- menus ----
  let appMenu: MenuItem[] | null = null;
  const lastPointer = { x: 20, y: 20 };
  function runRole(role: string) {
    const r = role.toLowerCase();
    const fw = focusedId ? wins.get(focusedId) : undefined;
    record("menu.role", { role });
    switch (r) {
      case "quit": for (const w of Array.from(wins.values())) close(w.id); break;
      case "close": case "closewindow": if (fw) close(fw.id); break;
      case "minimize": if (fw) minimize(fw.id); break;
      case "zoom": if (fw) { if (fw.maximized) restore(fw.id); else maximize(fw.id); } break;
      case "togglefullscreen": if (fw) setFullscreen(fw.id, !fw.fullscreen); break;
      case "reload": case "forcereload": if (fw) { try { fw.frame.contentWindow?.location.reload(); } catch { /* frame not reachable */ } } break;
      case "undo": case "redo": case "cut": case "copy": case "paste": case "selectall": case "delete": {
        try { fw?.frame.contentDocument?.execCommand?.(r === "selectall" ? "selectAll" : r); } catch { /* not allowed */ }
        break;
      }
      default: break;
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
  const currentMenu = (): MenuItem[] | null => {
    const fw = focusedId ? wins.get(focusedId) : undefined;
    if (state.os === "mac" || !fw) return appMenu;
    return fw.menu === undefined ? appMenu : fw.menu;
  };

  const menu = {
    setApplicationMenu(m: MenuItem[] | null) { appMenu = m; record("menu.set", { labels: m ? m.map(labelOf) : null }); refreshMenus(); },
    getApplicationMenu: () => appMenu,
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
      if (appMenu && appMenu !== cm) candidates.push({ items: appMenu, popup: false });
      for (const c of candidates) {
        const found = findByPath(c.items, p);
        if (!found) continue;
        if (!isEnabled(found)) return false;
        if (submenuOf(found) && !found.click) return false;
        if (c.popup) menus.closeAll(idOf(found));
        return activateItem(found, siblingsOf(c.items, found), p);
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
      const c = canon(accelerator); if (!c) return false;
      const hit = registered.find((r) => canon(r.accel) === c);
      if (hit) { record("shortcut.press", { accelerator, via: "shortcut" }); hit.cb(); return true; }
      for (const m of [currentMenu(), appMenu]) {
        const r = m ? findByAccelerator(m, c, state.os) : null;
        if (r) { record("shortcut.press", { accelerator, via: "menu", path: r.path }); return activateItem(r.item, siblingsOf(m as MenuItem[], r.item), r.path); }
      }
      return false;
    },
  };

  function onKey(e: KeyboardEvent) {
    if (dialogs.length) { if (e.key === "Escape") { e.preventDefault?.(); dialogs[dialogs.length - 1].cancel(); } return; }
    if (menus.isOpen()) { if (menus.handleKey(e)) return; }
    const ev = e as unknown as Parameters<typeof matchesEvent>[1];
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && !/^F\d+$/.test(eventKey(ev))) return;
    const hit = registered.find((r) => { const p = parseAccelerator(r.accel, state.os); return p ? matchesEvent(p, ev) : false; });
    if (hit) { e.preventDefault?.(); record("shortcut.press", { accelerator: hit.accel, via: "shortcut" }); hit.cb(); return; }
    for (const m of [currentMenu(), appMenu]) {
      const r = m ? findByEvent(m, ev, state.os) : null;
      if (r) { e.preventDefault?.(); record("shortcut.press", { accelerator: r.item.accelerator ?? null, via: "menu", path: r.path }); activateItem(r.item, siblingsOf(m as MenuItem[], r.item), r.path); return; }
    }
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
  const notes = new Map<string, { info: NotificationInfo; el: HTMLElement }>();
  const noteSubs = { click: new Set<(n: NotificationInfo) => void>(), close: new Set<(n: NotificationInfo) => void>() };
  let noteCounter = 0;
  const fire = (set: Set<(n: NotificationInfo) => void>, n: NotificationInfo) => { for (const cb of Array.from(set)) { try { cb(n); } catch { /* ignore */ } } };
  const notifications = {
    show(o: { title: string; body?: string; silent?: boolean; id?: string }): string {
      const id = o.id ?? `notification-${++noteCounter}`;
      const old = notes.get(id); if (old) { old.el.remove(); notes.delete(id); }
      const info: NotificationInfo = { id, title: String(o.title), body: o.body ?? "", silent: !!o.silent, t: Date.now() };
      const main = h(doc, "button", { type: "button", class: "sd-toast-main", "data-role": "open", "aria-label": info.body ? `${info.title}. ${info.body}` : info.title }, [
        h(doc, "span", { class: "sd-toast-title", text: info.title }),
        info.body ? h(doc, "span", { class: "sd-toast-body", text: info.body }) : null,
      ]);
      const x = h(doc, "button", { type: "button", class: "sd-toast-close", "data-role": "close", "aria-label": "Dismiss notification", text: "×" });
      const el = h(doc, "div", { "data-part": "toast", class: "sd-toast", role: "status", "data-notification-id": id }, [main, x]);
      main.addEventListener("click", () => notifications.click(id));
      x.addEventListener("click", () => notifications.close(id));
      (slot("toasts") ?? overlay()).appendChild(el);
      notes.set(id, { info, el });
      record("notification.show", { id, title: info.title, body: info.body, silent: info.silent });
      return id;
    },
    list: (): NotificationInfo[] => Array.from(notes.values()).map((n) => ({ ...n.info })),
    click(id: string): boolean {
      const n = notes.get(id); if (!n) return false;
      record("notification.click", { id }); fire(noteSubs.click, n.info);
      return notifications.close(id);
    },
    close(id: string): boolean {
      const n = notes.get(id); if (!n) return false;
      n.el.remove(); notes.delete(id); record("notification.close", { id }); fire(noteSubs.close, n.info); return true;
    },
    on(event: "click" | "close", cb: (n: NotificationInfo) => void) { noteSubs[event].add(cb); return () => { noteSubs[event].delete(cb); }; },
  };

  // ---- tray ----
  const tray = {
    create(o: { id?: string; tooltip?: string; title?: string; menu?: MenuItem[] } = {}): string {
      const id = o.id ?? `tray-${++trayCounter}`;
      trayMap.set(id, { id, tooltip: o.tooltip ?? "", title: o.title ?? "", menu: o.menu ?? [] });
      record("tray.create", { id, tooltip: o.tooltip ?? "" }); renderTray(); return id;
    },
    update(id: string, patch: { tooltip?: string; title?: string; menu?: MenuItem[] }): boolean {
      const t = trayMap.get(id); if (!t) return false;
      if (patch.tooltip !== undefined) t.tooltip = patch.tooltip;
      if (patch.title !== undefined) t.title = patch.title;
      if (patch.menu !== undefined) t.menu = patch.menu;
      record("tray.update", { id }); renderTray(); return true;
    },
    remove(id: string): boolean { if (!trayMap.delete(id)) return false; record("tray.remove", { id }); renderTray(); return true; },
    click(id: string): Promise<string | null> {
      const t = trayMap.get(id); if (!t) return Promise.resolve(null);
      record("tray.click", { id });
      if (!t.menu.length) return Promise.resolve(null);
      const el = trayEls.get(id);
      const r = el?.getBoundingClientRect?.() ?? { left: lastPointer.x, top: lastPointer.y, bottom: lastPointer.y };
      const at = toLocal(root, { x: r.left, y: state.os === "windows" ? r.top : r.bottom });
      return menus.show(t.menu, { x: at.x, y: at.y, up: state.os === "windows", label: t.tooltip || t.title || "Tray menu" });
    },
    list: (): TrayInfo[] => Array.from(trayMap.values()).map((t) => ({ ...t })),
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
      for (const n of notes.values()) n.el.remove(); notes.clear();
      trayMap.clear(); renderTray();
      registered.length = 0;
      appMenu = null;
      for (const w of Array.from(wins.values())) { if (w.id !== "main") close(w.id); }
      const main = wins.get("main");
      if (main) { main.menu = undefined; main.maximized = false; main.minimized = false; main.fullscreen = false; main.visible = true; Object.assign(main, { x: main.initial.x, y: main.initial.y, width: main.initial.width, height: main.initial.height }); rebuildChrome(main); setFocus(main); }
      refresh();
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
        lines.push(`- ${w.id} "${w.title}" ${w.width}x${w.height} at ${w.x},${w.y}${flags ? " (" + flags + ")" : ""}`);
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

  return {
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
  };
}
