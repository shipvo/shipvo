// Small shared helpers for the system apps: a tiny DOM builder, the glyph set, the per-instance boot, and formatting.
// Erasable TypeScript only (served to the browser with types stripped).
import type { DesktopOS } from "../../types.ts";
import type { SystemAppContext } from "../types.ts";
import { SYSTEM_APPS_CSS } from "./styles.ts";

export type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown> | null | undefined;

/** Builds an element. `class`, `text`, `html`, `style` (string) and `on<event>` handlers are understood; everything else is an attribute. */
export function h(tag: string, attrs?: Attrs, ...kids: (Child | Child[])[]): HTMLElement {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k === "text") el.textContent = String(v);
      else if (k === "html") el.innerHTML = String(v);
      else if (k === "style") el.setAttribute("style", String(v));
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, String(v));
    }
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.appendChild(typeof kid === "object" ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function clear(el: Element) { while (el.firstChild) el.removeChild(el.firstChild); }

// ---- glyphs: 24x24, 1.5px strokes, drawn here ----
const G: Record<string, string> = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15.5h6"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 3-3 4 4"/><circle cx="9" cy="9.5" r="1.4"/>',
  home: '<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6"/>',
  desktop: '<rect x="3" y="5" width="18" height="11" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  download: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19h14"/>',
  trash: '<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  forward: '<path d="M9 5l7 7-7 7"/>',
  up: '<path d="M5 15l7-7 7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
  star: '<path d="M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17"/>',
  lock: '<rect x="6" y="11" width="12" height="9" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  video: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3"/>',
  wifi: '<path d="M3 9a13 13 0 0 1 18 0M6 12.5a8.5 8.5 0 0 1 12 0M9 16a4 4 0 0 1 6 0M12 19.5h.01"/>',
  airplane: '<path d="M21 15l-8-4V5a1.5 1.5 0 0 0-3 0v6l-8 4v2l8-2v4l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-4l8 2z"/>',
  bluetooth: '<path d="M7 7l10 10-5 4V3l5 4L7 17"/>',
  volume: '<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M17 9.5l4 5M21 9.5l-4 5"/>',
  sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  battery: '<rect x="3" y="8" width="16" height="8" rx="2"/><path d="M21 11v2"/>',
  bolt: '<path d="M13 3L6 13h5l-1 8 7-10h-5z"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01M16 18h.01"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  terminal: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>',
  notes: '<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/>',
  edit: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  zoomin: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8.5v5M8.5 11h5"/>',
  zoomout: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8.5 11h5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
  display: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 10v4l2.5 1.5M9.5 3h5"/>',
  alarm: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 1.5M4 6l3-2.5M20 6l-3-2.5"/>',
  stopwatch: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5L15 10M9.5 3h5M12 3v3.5"/>',
  bookmark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 5v4h4M12 8v4l3 2"/>',
  rotate: '<path d="M4 12a8 8 0 0 1 14-5.3M20 4v5h-5M20 12a8 8 0 0 1-14 5.3M4 20v-5h5"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5"/>',
  palette: '<path d="M12 4a8 8 0 1 0 0 16c1.5 0 2-1 1.4-2-.7-1.2 0-2.5 1.4-2.5H17a3.5 3.5 0 0 0 3.5-3.5C20.5 7 16.7 4 12 4z"/><path d="M8 11h.01M11 8h.01M15 8.5h.01"/>',
  keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  open: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H8l-3 8"/><path d="M3 18l3-8h16l-3 8z"/>',
  newdoc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 11v6M9 14h6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  sort: '<path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>',
  layers: '<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"/>',
  sliderv: '<path d="M6 4v16M12 4v16M18 4v16"/><circle cx="6" cy="14" r="2"/><circle cx="12" cy="8" r="2"/><circle cx="18" cy="15" r="2"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5"/>',
  record: '<circle cx="12" cy="12" r="6"/>',
  swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
};

/** One glyph as an inline SVG string. */
export function svg(name: string, size = 16): string {
  return `<svg class="sa-glyph" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${G[name] ?? G.file}</svg>`;
}
export const ico = (name: string, size = 16): HTMLElement => h("span", { class: "sa-ico", html: svg(name, size), "aria-hidden": "true" });

/** The 24x24 app icon: a rounded tile in its own colour with a white glyph. */
export function appIcon(glyph: string, color: string): string {
  return `<svg viewBox="0 0 24 24" width="24" height="24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="24" height="24" rx="6" fill="${color}"/><g transform="translate(4 4) scale(0.667)" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${G[glyph] ?? G.file}</g></svg>`;
}

type BtnOpts = { icon?: string; text?: string; label: string; part: string; onclick?: (e: MouseEvent) => void; cls?: string; disabled?: boolean; pressed?: boolean | null; size?: number; attrs?: Record<string, unknown> };
/** A button with an accessible name and a data-part. Icon-only unless `text` is given. */
export function btn(o: BtnOpts): HTMLButtonElement {
  const el = h("button", {
    type: "button", class: `sa-btn${o.text ? " sa-btn-text" : ""}${o.cls ? " " + o.cls : ""}`, "data-part": o.part, "aria-label": o.label, title: o.label,
    disabled: o.disabled, "aria-pressed": o.pressed === null || o.pressed === undefined ? null : String(o.pressed), onclick: o.onclick, ...(o.attrs ?? {}),
  }, o.icon ? ico(o.icon, o.size ?? 16) : null, o.text ? h("span", { class: "sa-btn-label", text: o.text }) : null) as HTMLButtonElement;
  return el;
}

/** An on/off switch. */
export function toggle(o: { label: string; part: string; value: boolean; onchange: (v: boolean) => void }): HTMLButtonElement {
  const el = h("button", { type: "button", role: "switch", class: "sa-switch", "data-part": o.part, "aria-label": o.label, title: o.label, "aria-checked": String(o.value) }, h("span", { class: "sa-switch-knob" })) as HTMLButtonElement;
  el.addEventListener("click", () => { const v = el.getAttribute("aria-checked") !== "true"; el.setAttribute("aria-checked", String(v)); o.onchange(v); });
  return el;
}

/** A segmented choice. */
export function segmented<T extends string>(o: { label: string; part: string; value: T; options: { value: T; label: string; icon?: string }[]; onchange: (v: T) => void }): HTMLElement {
  const wrap = h("div", { class: "sa-seg", role: "radiogroup", "aria-label": o.label, "data-part": o.part });
  const items = o.options.map((opt) => {
    const b = h("button", { type: "button", role: "radio", class: "sa-seg-item", "data-part": `${o.part}-${opt.value}`, "data-value": opt.value, "aria-checked": String(opt.value === o.value), "aria-label": opt.label, title: opt.label },
      opt.icon ? ico(opt.icon, 14) : null, h("span", { text: opt.label }));
    b.addEventListener("click", () => { for (const x of items) x.setAttribute("aria-checked", String(x === b)); o.onchange(opt.value); });
    return b;
  });
  for (const b of items) wrap.appendChild(b);
  return wrap;
}

// ---- formatting ----
export const pad2 = (n: number) => String(n).padStart(2, "0");
export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB"]; let v = n / 1024; let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${u[i]}`;
}
export function fmtDate(ms: number): string {
  try { return new Date(ms).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); } catch { return new Date(ms).toISOString(); }
}
export const stamp = (d = new Date()) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function lum(color: string): number {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return 0;
  let x = m[1]; if (x.length === 3) x = x.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function storageGet<T>(key: string, fallback: T): T {
  try { const raw = globalThis.sessionStorage?.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
export function storageSet(key: string, value: unknown) { try { globalThis.sessionStorage?.setItem(key, JSON.stringify(value)); } catch { /* kept in memory only */ } }

// ---- boot ----
export function ensureStyles(doc: Document = document) {
  if (doc.querySelector("style[data-sd-sys-apps]")) return;
  const s = doc.createElement("style");
  s.setAttribute("data-sd-sys-apps", "");
  s.textContent = SYSTEM_APPS_CSS;
  (doc.head ?? doc.documentElement).appendChild(s);
}

export type Boot = {
  root: HTMLElement;
  /** Registers something to undo on unmount. */
  own(fn: (() => void) | undefined | null): void;
  /** Timers that stop on unmount. */
  every(fn: () => void, ms: number): void;
  dispose(): void;
};

/** Makes the app root inside `el`: the OS and theme attributes, the accent, and the cleanup list. */
export function boot(el: HTMLElement, ctx: SystemAppContext, id: string): Boot {
  ensureStyles(el.ownerDocument);
  const root = h("div", { class: `sa sa-${id}`, "data-part": "system-app", "data-app": id, "data-os": ctx.os(), "data-dark": String(ctx.dark()) });
  try { if (el.ownerDocument.defaultView?.getComputedStyle(el).position === "static") el.style.position = "relative"; } catch { /* no layout */ }
  el.appendChild(root);
  const undo: (() => void)[] = [];
  const sync = () => {
    root.setAttribute("data-os", ctx.os()); root.setAttribute("data-dark", String(ctx.dark()));
    let accent = ""; try { accent = ctx.settings.get("accent"); } catch { accent = ""; }
    if (accent) { root.style.setProperty("--a-acc", accent); root.style.setProperty("--a-accfg", lum(accent) > 0.62 ? "#111" : "#fff"); }
    else { root.style.removeProperty("--a-acc"); root.style.removeProperty("--a-accfg"); }
  };
  sync();
  try { undo.push(ctx.host.on("change", sync)); } catch { /* host without events */ }
  try { undo.push(ctx.settings.on((k) => { if (k === "accent") sync(); })); } catch { /* ignore */ }
  const timers: ReturnType<typeof setInterval>[] = [];
  return {
    root,
    own(fn) { if (fn) undo.push(fn); },
    every(fn, ms) { timers.push(setInterval(fn, ms)); },
    dispose() {
      for (const t of timers) clearInterval(t);
      for (const u of undo.splice(0).reverse()) { try { u(); } catch { /* ignore */ } }
      root.remove();
    },
  };
}

export const OS_LABEL: Record<DesktopOS, string> = { windows: "Windows", mac: "macOS", linux: "Linux" };

/** Calls `fn` at most once per `ms`, after the last call. */
export function debounce(fn: () => void, ms: number): () => void {
  let t: ReturnType<typeof setTimeout> | undefined;
  return () => { if (t) clearTimeout(t); t = setTimeout(fn, ms); };
}

/** Calls `cb` (debounced) when any simulated file system operation was logged. */
export function onFsChange(ctx: SystemAppContext, cb: () => void): () => void {
  const run = debounce(cb, 60);
  try { return ctx.host.on("log", (e) => { if (e.kind === "fs.write" || e.kind === "fs.rm" || e.kind === "fs.rename" || e.kind === "fs.mkdir" || e.kind === "fs.seed") run(); }); } catch { return () => {}; }
}
