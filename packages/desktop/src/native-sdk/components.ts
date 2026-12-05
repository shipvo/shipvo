// DOM renderers for the built-in Native markup components, and the keyed reconciler that keeps their DOM between renders
// (so carets, focus and scroll offsets survive). Looks come from theme.ts. A tag with no renderer here draws a labelled
// neutral placeholder and is recorded; it never throws. Erasable TypeScript only; written to run on a very small DOM too
// (no classList, dataset, nextSibling or replaceChildren).
import type { DesktopOS } from "../types.ts";
import type { Clock } from "./effects.ts";
import { iconSvg, KNOWN_ICONS } from "./icons.ts";
import { colorVar, radiusVar } from "./theme.ts";
import type { MsgRef, VNode } from "./view.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type El = any;

export type Rt = {
  doc: any;
  /** A layer over the whole app for dialogs, drawers and sheets. */
  layer: El;
  clock: Clock;
  os: DesktopOS;
  /** Sends a Msg for a markup message reference. `extra` is used as the payload when the markup gave none. */
  send(ref: MsgRef | undefined, extra?: unknown): void;
  sendMany(items: { ref: MsgRef | undefined; extra?: unknown }[]): void;
  /** `bytes` when the on-input arm is known to carry the whole text, else `events`. */
  inputMode(arm: string): "events" | "bytes";
  /** Dismissible surfaces drawn in the current render, in tree order (the last is topmost). */
  surfaces: { v: VNode; el: El }[];
  log(kind: string, detail?: Record<string, unknown>): void;
  seen: Set<string>;
};

// ---- small DOM helpers ----

const camel = (s: string) => s.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
export function setStyle(el: El, prop: string, value: string | null): void {
  const st = el.style;
  if (!st) return;
  if (value === null || value === "") {
    if (st.removeProperty) st.removeProperty(prop);
    else delete st[camel(prop)];
  } else if (st.setProperty) st.setProperty(prop, value);
  else st[camel(prop)] = value;
}
function setAttr(el: El, name: string, value: unknown): void {
  if (value === null || value === undefined || value === false) { if (el.hasAttribute(name)) el.removeAttribute(name); return; }
  const s = value === true ? "true" : String(value);
  if (el.getAttribute(name) !== s) el.setAttribute(name, s);
}
const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return null;
};
const bool = (v: unknown): boolean => v === true || v === "true";
const str = (v: unknown): string => (v === undefined || v === null ? "" : typeof v === "string" ? v : v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v));
const px = (v: unknown): string | null => { const n = num(v); return n === null ? null : `${n}px`; };
const mk = (rt: Rt, tag: string, cls?: string): El => { const e = rt.doc.createElement(tag); if (cls) e.setAttribute("class", cls); return e; };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ALIGN: Record<string, string> = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch", space_between: "space-between", "space-between": "space-between", space_around: "space-around" };

// ---- component table ----

type Comp = {
  el?: string;
  /** Where the generic child reconciliation puts children. */
  host?: (el: El) => El;
  /** Draw no generic children (the component draws them itself). */
  own?: boolean;
  /** Part kind for `data-part="native-<part>"`; defaults to the tag when the element handles events. */
  interactive?: boolean;
  role?: string;
  create?: (rt: Rt, v: VNode, el: El) => void;
  update?: (rt: Rt, v: VNode, el: El, old: VNode | null) => void;
  /** Return true when the click was handled (otherwise `on-press` is sent). */
  click?: (rt: Rt, v: VNode, el: El, ev: any) => boolean;
  key?: (rt: Rt, v: VNode, el: El, ev: any) => boolean;
  attached?: (rt: Rt, v: VNode, el: El) => void;
  destroy?: (rt: Rt, v: VNode, el: El) => void;
  /** Text-bearing: the accessible name falls back to the text. */
  named?: boolean;
};

/** What the snapshot calls each tag. */
export const ROLES: Record<string, string> = {
  row: "group", column: "group", stack: "group", panel: "group", card: "group", scroll: "scrollarea", list: "list", "list-item": "listitem", grid: "grid",
  tabs: "tablist", "toggle-group": "group", "button-group": "group", "radio-group": "radiogroup", breadcrumb: "navigation", pagination: "navigation",
  table: "table", "table-row": "row", "table-cell": "cell", "data-grid": "grid", "dropdown-menu": "menu", "menu-item": "menuitem", accordion: "region",
  alert: "alert", bubble: "group", dialog: "dialog", drawer: "dialog", sheet: "dialog", resizable: "group", split: "group", tree: "tree",
  text: "text", badge: "text", tooltip: "tooltip", button: "button", "toggle-button": "button", toggle: "button", switch: "switch", checkbox: "checkbox",
  radio: "radio", slider: "slider", progress: "progressbar", select: "combobox", combobox: "combobox", "segmented-control": "tab", avatar: "img",
  "text-field": "textbox", input: "textbox", "search-field": "searchbox", textarea: "textbox", "input-group": "group", "status-bar": "status",
  separator: "separator", spacer: "none", skeleton: "none", spinner: "progressbar", icon: "img", markdown: "document", code: "code", chart: "chart",
  stepper: "list", timeline: "list", "timeline-item": "listitem", image: "img", video: "video", "media-surface": "img", terminal: "terminal",
};

const ARIA_OK = new Set(["list", "listitem", "table", "row", "cell", "tablist", "tree", "menu", "menuitem", "dialog", "alert", "separator", "status", "progressbar", "switch", "checkbox", "radio", "radiogroup", "slider", "tooltip", "navigation", "img", "textbox", "searchbox", "combobox", "button"]);
const PRESS_TAGS = new Set(["button", "toggle-button", "toggle", "segmented-control", "select"]);

function icon(rt: Rt, name: string): El {
  const { svg, known } = iconSvg(name);
  if (!known && !rt.seen.has(`icon:${name}`)) {
    rt.seen.add(`icon:${name}`);
    rt.log("native-sdk.component.unknown-icon", { name, note: name.startsWith("app:") ? "app-registered icons are native-only; drew the missing-icon fallback" : `not one of the ${KNOWN_ICONS.length} built-in icons; drew the missing-icon fallback` });
  }
  const s = mk(rt, "span", "ns-icon");
  s.innerHTML = svg;
  return s;
}

// A text-bearing control: [icon] label [icon]
function setLabelled(rt: Rt, v: VNode, el: El, label: string): void {
  const name = str(v.attrs.icon);
  const trailing = str(v.attrs["icon-placement"]) === "trailing";
  const key = `${name}|${trailing}|${label}`;
  if (el.__lab === key) return;
  el.__lab = key;
  el.textContent = "";
  const parts: El[] = [];
  if (name) parts.push(icon(rt, name));
  if (label) { const t = mk(rt, "span", "ns-label"); t.textContent = label; parts.push(t); }
  if (trailing) parts.reverse();
  for (const p of parts) el.appendChild(p);
}

const press = (rt: Rt, v: VNode, _el?: El, _ev?: any): boolean => {
  if (v.handlers.press) { rt.send(v.handlers.press); return true; }
  return false;
};
const toggleOrPress = (rt: Rt, v: VNode): boolean => {
  const h = v.handlers.toggle ?? v.handlers.change ?? v.handlers.press;
  if (!h) return false;
  rt.send(h);
  return true;
};

// text entry: the model's text is the source; the DOM keeps what the user typed until the source changes
function entryText(v: VNode): string {
  const t = v.attrs.text ?? v.attrs.value;
  return t === undefined ? "" : str(t);
}
function syncEntry(rt: Rt, v: VNode, el: El): void {
  const src = entryText(v);
  if (el.__src !== src) {
    el.__src = src;
    if (el.value !== src) el.value = src;
  }
  setAttr(el, "placeholder", v.attrs.placeholder === undefined ? null : str(v.attrs.placeholder));
  el.disabled = bool(v.attrs.disabled);
  setAttr(el, "aria-label", str(v.attrs.label) || str(v.attrs.placeholder) || null);
  void rt;
}
function wireEntry(rt: Rt, el: El): void {
  el.addEventListener("input", () => {
    const v: VNode = el.__ns;
    if (!v.handlers.input) return;
    const old: string = el.__src ?? "";
    const next: string = el.value ?? "";
    const arm = v.handlers.input.arm;
    const enc = new TextEncoder();
    if (rt.inputMode(arm) === "bytes") { rt.send(v.handlers.input, enc.encode(next)); el.__src = old; return; }
    const evs: unknown[] = [];
    if (next === old) return;
    if (next.startsWith(old)) evs.push({ kind: "insert_text", text: enc.encode(next.slice(old.length)) });
    else if (next === "") evs.push({ kind: "clear" });
    else if (old.startsWith(next) && [...old].length - [...next].length === 1) evs.push({ kind: "delete_backward" });
    else evs.push({ kind: "clear" }, { kind: "insert_text", text: enc.encode(next) });
    rt.sendMany(evs.map((e) => ({ ref: v.handlers.input, extra: e })));
  });
  el.addEventListener("keydown", (ev: any) => {
    const v: VNode = el.__ns;
    const tag = v.tag;
    if (ev.key === "Enter") {
      const multi = tag === "textarea";
      const modifier = ev.ctrlKey || ev.metaKey;
      if (multi && !(modifier || (bool(v.attrs["submit-on-enter"]) && !ev.shiftKey))) return;
      if (v.handlers.submit) { ev.preventDefault?.(); rt.send(v.handlers.submit); } else if (tag === "combobox" && v.handlers.press) rt.send(v.handlers.press);
    } else if (tag === "combobox" && (ev.key === "ArrowDown" || ev.key === "ArrowUp") && v.handlers.press) { ev.preventDefault?.(); rt.send(v.handlers.press); }
  });
  if (el.__ns?.tag === "combobox") el.addEventListener("click", () => { const v: VNode = el.__ns; if (v.handlers.press) rt.send(v.handlers.press); });
}

// ---- chart, code, markdown: built as markup strings ----

function chartSvg(v: VNode): string {
  const W = 400, H = 160, L = bool(v.attrs["y-labels"]) ? 34 : 6, B = Array.isArray(v.attrs["x-labels"]) ? 18 : 6, T = 6, R = 6;
  const series = v.children.filter((c) => c.tag === "series");
  const data = series.map((s) => ({ kind: str(s.attrs.kind) || "line", color: colorVar(str(s.attrs.color) || "accent") ?? "var(--ns-accent)", label: str(s.attrs.label), vals: (Array.isArray(s.attrs.values) ? (s.attrs.values as unknown[]) : []).map((x) => (typeof x === "number" ? x : NaN)) }));
  const all = data.flatMap((d) => d.vals).filter((x) => Number.isFinite(x));
  let lo = num(v.attrs["y-min"]) ?? (all.length ? Math.min(...all) : 0);
  let hi = num(v.attrs["y-max"]) ?? (all.length ? Math.max(...all) : 1);
  if (data.some((d) => d.kind === "bar")) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi === lo) hi = lo + 1;
  const n = Math.max(1, ...data.map((d) => d.vals.length));
  const X = (i: number, bar = false) => L + (bar ? ((i + 0.5) / n) : n === 1 ? 0.5 : i / (n - 1)) * (W - L - R);
  const Y = (y: number) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
  const grid = Math.max(0, Math.floor(num(v.attrs["grid-lines"]) ?? 0));
  for (let g = 0; g <= grid && grid > 0; g++) { const y = T + (g / grid) * (H - T - B); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--ns-border)" stroke-width="1" vector-effect="non-scaling-stroke"/>`; }
  if (bool(v.attrs.baseline)) s += `<line x1="${L}" x2="${W - R}" y1="${Y(Math.max(lo, Math.min(0, hi)))}" y2="${Y(Math.max(lo, Math.min(0, hi)))}" stroke="var(--ns-text-muted)" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  if (bool(v.attrs["y-labels"])) for (let g = 0; g <= 4; g++) { const val = lo + ((hi - lo) * g) / 4; s += `<text x="${L - 4}" y="${Y(val) + 3}" font-size="9" text-anchor="end" fill="var(--ns-text-muted)">${esc(String(Math.round(val * 100) / 100))}</text>`; }
  const labels = Array.isArray(v.attrs["x-labels"]) ? (v.attrs["x-labels"] as unknown[]).map(str) : [];
  const step = Math.max(1, Math.ceil(labels.length / 8));
  labels.forEach((t, i) => { if (i % step === 0) s += `<text x="${X(i, data.some((d) => d.kind === "bar"))}" y="${H - 4}" font-size="9" text-anchor="middle" fill="var(--ns-text-muted)">${esc(t)}</text>`; });
  const sw = num(v.attrs["stroke-width"]) ?? 1.5;
  for (const d of data) {
    if (d.kind === "bar") {
      const bw = ((W - L - R) / n) * 0.6;
      d.vals.forEach((y, i) => { if (!Number.isFinite(y)) return; const y0 = Y(Math.max(lo, Math.min(0, hi))); const yy = Y(y); s += `<rect x="${X(i, true) - bw / 2}" y="${Math.min(y0, yy)}" width="${bw}" height="${Math.abs(y0 - yy)}" fill="${d.color}"><title>${esc(`${d.label || "value"} ${i}: ${y}`)}</title></rect>`; });
      continue;
    }
    let path = "";
    let pen = false;
    d.vals.forEach((y, i) => { if (!Number.isFinite(y)) { pen = false; return; } path += `${pen ? "L" : "M"}${X(i).toFixed(1)} ${Y(y).toFixed(1)} `; pen = true; });
    if (d.kind === "area" && path) {
      const pts = d.vals.map((y, i) => [i, y] as const).filter(([, y]) => Number.isFinite(y));
      if (pts.length) s += `<path d="${path}L${X(pts[pts.length - 1][0]).toFixed(1)} ${Y(lo)} L${X(pts[0][0]).toFixed(1)} ${Y(lo)} Z" fill="${d.color}" opacity=".18" stroke="none"/>`;
    }
    s += `<path d="${path}" fill="none" stroke="${d.color}" stroke-width="${sw}" vector-effect="non-scaling-stroke"/>`;
  }
  return s + "</svg>";
}

const KEYWORDS = /\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|continue|import|from|export|default|class|extends|new|this|typeof|interface|type|async|await|try|catch|throw|pub|fn|struct|enum|union|use|mod|impl|trait|def|self|in|of|true|false|null|undefined|void)\b/g;
function highlight(src: string): string {
  const re = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d[\d_.]*\b)|([A-Za-z_]\w*)/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    out += esc(src.slice(last, m.index));
    const t = m[0];
    if (m[1]) out += `<span class="tk-c">${esc(t)}</span>`;
    else if (m[2]) out += `<span class="tk-s">${esc(t)}</span>`;
    else if (m[3]) out += `<span class="tk-n">${esc(t)}</span>`;
    else { KEYWORDS.lastIndex = 0; out += KEYWORDS.test(t) && KEYWORDS.lastIndex === t.length ? `<span class="tk-k">${esc(t)}</span>` : esc(t); }
    last = m.index + t.length;
  }
  return out + esc(src.slice(last));
}
function lineSpec(spec: unknown): Set<number> {
  const out = new Set<number>();
  for (const part of str(spec).split(",")) {
    const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    for (let i = Number(m[1]); i <= Number(m[2] ?? m[1]) && i <= 128; i++) out.add(i);
  }
  return out;
}
function codeHtml(v: VNode): string {
  const src = str(v.attrs.source);
  const nums = bool(v.attrs["line-numbers"]);
  const add = lineSpec(v.attrs["added-lines"]);
  const del = lineSpec(v.attrs["removed-lines"]);
  const lines = src.split("\n");
  if (!nums && !add.size && !del.size) return highlight(src);
  return lines.map((l, i) => {
    const cls = add.has(i + 1) ? "add" : del.has(i + 1) ? "del" : "";
    const mark = add.has(i + 1) ? "+ " : del.has(i + 1) ? "- " : "";
    return `<span class="${cls}">${nums ? `<span class="ln">${i + 1}</span>` : ""}${mark}${highlight(l)}</span>`;
  }).join("\n");
}

function inlineMd(s: string): string {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  t = t.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" data-link="$2">$1</a>');
  return t;
}
function markdownHtml(src: string): string {
  const lines = src.split("\n");
  let out = "";
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    let m: RegExpExecArray | null;
    if (/^```/.test(l)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i++;
      out += `<pre class="ns-code">${highlight(body.join("\n"))}</pre>`;
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) { out += `<h${Math.min(3, m[1].length)}>${inlineMd(m[2])}</h${Math.min(3, m[1].length)}>`; i++; }
    else if (/^\s*[-*]\s+/.test(l)) {
      out += "<ul>";
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) out += `<li>${inlineMd(lines[i++].replace(/^\s*[-*]\s+/, ""))}</li>`;
      out += "</ul>";
    } else if (/^\s*\d+\.\s+/.test(l)) {
      out += "<ol>";
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) out += `<li>${inlineMd(lines[i++].replace(/^\s*\d+\.\s+/, ""))}</li>`;
      out += "</ol>";
    } else if (l.trim() === "") i++;
    else {
      const para: string[] = [];
      while (i < lines.length && lines[i].trim() !== "" && !/^(```|#{1,6}\s|\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) para.push(lines[i++]);
      out += `<p>${inlineMd(para.join(" "))}</p>`;
    }
  }
  return out;
}

// ---- portal surfaces (dialog, drawer, sheet) ----

function portalCreate(kind: "dialog" | "drawer" | "sheet") {
  return (rt: Rt, _v: VNode, el: El): void => {
    el.setAttribute("hidden", "");
    el.setAttribute("data-portal", kind);
    const scrim = mk(rt, "div", "ns-scrim");
    scrim.setAttribute("data-kind", kind);
    const surf = mk(rt, "div", `ns-${kind}`);
    surf.setAttribute("data-ns", kind);
    surf.setAttribute("data-part", `native-${kind}`);
    surf.setAttribute("role", "dialog");
    surf.setAttribute("aria-modal", "true");
    const title = mk(rt, "div", "ns-surface-title");
    surf.appendChild(title);
    const body = mk(rt, "div", "ns-surface-body");
    surf.appendChild(body);
    scrim.appendChild(surf);
    rt.layer.appendChild(scrim);
    el.__portal = { scrim, surf, title, body };
  };
}
const portalHost = (el: El): El => el.__portal.body;
function portalUpdate(rt: Rt, v: VNode, el: El): void {
  const p = el.__portal;
  const t = str(v.attrs.text) || v.text;
  if (p.title.textContent !== t) p.title.textContent = t;
  setAttr(p.surf, "aria-label", str(v.attrs.label) || t || null);
  const w = px(v.attrs.width), h = px(v.attrs.height), pad = px(v.attrs.padding);
  setStyle(p.surf, "width", w); setStyle(p.surf, "height", h); setStyle(p.surf, "padding", pad);
  setStyle(p.surf, "min-width", px(v.attrs["min-width"]));
  rt.surfaces.push({ v, el: p.surf });
  p.scrim.__ns = v;
  if (!p.wired) {
    p.wired = true;
    p.scrim.addEventListener("click", (ev: any) => { if (ev.target === p.scrim && el.__ns?.handlers.dismiss) rt.send(el.__ns.handlers.dismiss); });
  }
}
function portalDestroy(_rt: Rt, _v: VNode, el: El): void {
  const p = el.__portal;
  if (p?.scrim.parentNode) p.scrim.parentNode.removeChild(p.scrim);
}

// ---- the table ----

const COMPONENTS: Record<string, Comp> = {
  row: {}, column: {}, stack: {}, panel: { }, card: {}, list: {}, tree: {}, table: {}, "table-row": {}, "data-grid": {}, grid: {}, "menu-surface": {},
  tabs: {}, "toggle-group": {}, "button-group": {}, "radio-group": {}, breadcrumb: {}, pagination: {}, "input-group-actions": {}, resizable: {},
  spacer: {}, separator: { el: "div" },
  scroll: {
    create(rt, _v, el) {
      el.addEventListener("scroll", () => {
        const v: VNode = el.__ns;
        const st = { offsetX: el.scrollLeft ?? 0, offsetY: el.scrollTop ?? 0, velocityX: 0, velocityY: 0, viewportExtentX: el.clientWidth ?? 0, viewportExtentY: el.clientHeight ?? 0, contentExtentX: el.scrollWidth ?? 0, contentExtentY: el.scrollHeight ?? 0 };
        if (v.handlers.scroll) rt.send(v.handlers.scroll, st);
        if (v.handlers.reachEnd && st.contentExtentY - st.offsetY - st.viewportExtentY < st.viewportExtentY && !el.__reached) { el.__reached = true; rt.send(v.handlers.reachEnd); }
        else if (st.contentExtentY - st.offsetY - st.viewportExtentY >= st.viewportExtentY * 1.5) el.__reached = false;
      });
    },
    update(_rt, v, el, old) {
      const axis = str(v.attrs.axis) || "vertical";
      setStyle(el, "overflow-y", axis === "horizontal" ? "hidden" : "auto");
      setStyle(el, "overflow-x", axis === "vertical" ? "hidden" : "auto");
      const y = num(v.attrs.value), x = num(v.attrs["value-x"]);
      if (y !== null && y !== (old ? num(old.attrs.value) : null)) el.scrollTop = y;
      if (x !== null && x !== (old ? num(old.attrs["value-x"]) : null)) el.scrollLeft = x;
    },
  },
  "table-cell": {
    update(_rt, v, el) { setAttr(el, "data-align", v.attrs["text-alignment"] ? str(v.attrs["text-alignment"]) : null); setAttr(el, "data-size", v.attrs.size ? str(v.attrs.size) : null); if (el.textContent !== v.text) { el.textContent = v.text; } },
    own: true,
  },
  text: {
    el: "span", own: true, named: true,
    update(_rt, v, el) {
      setAttr(el, "data-wrap", v.attrs.wrap === undefined ? null : bool(v.attrs.wrap));
      setAttr(el, "data-overflow", v.attrs.overflow ? str(v.attrs.overflow) : null);
      setAttr(el, "data-align", v.attrs["text-alignment"] ? str(v.attrs["text-alignment"]) : null);
      setAttr(el, "data-size", v.attrs.size ? str(v.attrs.size) : null);
      const sig = v.spans ? JSON.stringify(v.spans) : null;
      if (v.spans) {
        if (el.__sig === sig) return;
        el.__sig = sig;
        el.textContent = "";
        setAttr(el, "data-wrap", true);
        for (const s of v.spans) {
          const sp = el.ownerDocument.createElement("span");
          sp.textContent = s.text;
          const a = s.attrs;
          if (bool(a.mono)) sp.setAttribute("class", "ns-span-mono");
          setStyle(sp, "font-weight", a.weight === "bold" ? "700" : a.weight === "medium" ? "600" : null);
          setStyle(sp, "font-style", bool(a.italic) ? "italic" : null);
          setStyle(sp, "text-decoration", bool(a.underline) ? "underline" : null);
          const sc = num(a.scale);
          setStyle(sp, "font-size", sc !== null && sc > 0 ? `${sc}em` : null);
          const fg = a.foreground ? colorVar(str(a.foreground)) : null;
          setStyle(sp, "color", fg);
          el.appendChild(sp);
        }
        return;
      }
      el.__sig = null;
      if (el.__txt !== v.text) { el.__txt = v.text; el.textContent = v.text; }
    },
  },
  span: { el: "span", own: true, update(_rt, v, el) { if (el.textContent !== v.text) el.textContent = v.text; } },
  badge: { el: "span", own: true, named: true, update(rt, v, el) { setAttr(el, "data-variant", v.attrs.variant ? str(v.attrs.variant) : null); setLabelled(rt, v, el, str(v.attrs.text) || v.text); } },
  "status-bar": { own: true, named: true, update(_rt, v, el) { setAttr(el, "data-align", v.attrs["text-alignment"] ? str(v.attrs["text-alignment"]) : null); if (el.textContent !== (str(v.attrs.text) || v.text)) el.textContent = str(v.attrs.text) || v.text; } },
  reactions: { el: "span", own: true, update(_rt, v, el) { if (el.textContent !== v.text) el.textContent = v.text; } },
  tooltip: {
    el: "div", own: true,
    update(_rt, v, el) {
      if (el.textContent !== v.text) el.textContent = v.text;
      const a = str(v.attrs.anchor);
      setAttr(el, "data-anchor", a || null);
      setAttr(el, "data-anchor-align", v.attrs["anchor-alignment"] ? str(v.attrs["anchor-alignment"]) : null);
      el.setAttribute("role", "tooltip");
    },
    attached(rt, _v, el) {
      const parent = el.parentNode;
      if (!parent || el.__wired || !str(el.__ns.attrs.anchor)) return;
      el.__wired = true;
      setStyle(parent, "position", "relative");
      const delay = num(el.__ns.attrs["tooltip-delay"]) ?? 600;
      let timer: unknown = null;
      const show = () => { if (timer !== null) rt.clock.clearTimeout(timer); timer = rt.clock.setTimeout(() => el.setAttribute("data-open", "true"), delay); };
      const hide = () => { if (timer !== null) rt.clock.clearTimeout(timer); timer = null; el.removeAttribute("data-open"); };
      parent.addEventListener("mouseenter", show);
      parent.addEventListener("mouseleave", hide);
      parent.addEventListener("focusin", () => { if (timer !== null) rt.clock.clearTimeout(timer); el.setAttribute("data-open", "true"); });
      parent.addEventListener("focusout", hide);
      parent.addEventListener("keydown", (e: any) => { if (e.key === "Escape") hide(); });
      parent.addEventListener("pointerdown", hide);
    },
  },
  icon: { el: "span", own: true, update(rt, v, el) { const n = str(v.attrs.name); if (el.__n !== n) { el.__n = n; const s = iconSvg(n); el.innerHTML = s.svg; if (!s.known) icon(rt, n); } setAttr(el, "aria-label", str(v.attrs.label) || null); } },
  avatar: {
    el: "span", own: true, interactive: false,
    update(_rt, v, el) { const t = (str(v.attrs.text) || v.text).slice(0, 3); if (el.textContent !== t) el.textContent = t; setAttr(el, "role", "img"); setAttr(el, "aria-label", str(v.attrs.label) || t); },
  },
  progress: {
    own: true,
    create(rt, _v, el) { el.appendChild(mk(rt, "span")); },
    update(_rt, v, el) {
      const f = Math.max(0, Math.min(1, num(v.attrs.value) ?? 0));
      setStyle(el.childNodes[0], "width", `${(f * 100).toFixed(1)}%`);
      el.setAttribute("aria-valuenow", String(f)); el.setAttribute("aria-valuemin", "0"); el.setAttribute("aria-valuemax", "1");
    },
  },
  skeleton: {}, spinner: { update(_rt, _v, el) { el.setAttribute("aria-label", "Loading"); } },
  button: {
    el: "button", own: true, interactive: true, named: true,
    update(rt, v, el) {
      setAttr(el, "data-variant", v.attrs.variant ? str(v.attrs.variant) : null);
      setAttr(el, "data-size", v.attrs.size ? str(v.attrs.size) : null);
      setAttr(el, "aria-pressed", v.attrs.selected === undefined ? null : bool(v.attrs.selected));
      el.disabled = bool(v.attrs.disabled);
      setLabelled(rt, v, el, str(v.attrs.text) || v.text);
    },
  },
  "toggle-button": {
    el: "button", own: true, interactive: true, named: true,
    update(rt, v, el) { setAttr(el, "data-size", v.attrs.size ? str(v.attrs.size) : null); setAttr(el, "aria-pressed", bool(v.attrs.selected)); el.disabled = bool(v.attrs.disabled); setLabelled(rt, v, el, str(v.attrs.text) || v.text); },
    click: (rt, v) => toggleOrPress(rt, v),
  },
  "segmented-control": {
    el: "button", own: true, interactive: true, named: true,
    update(rt, v, el) { setAttr(el, "data-size", v.attrs.size ? str(v.attrs.size) : null); setAttr(el, "aria-selected", bool(v.attrs.selected)); el.disabled = bool(v.attrs.disabled); setLabelled(rt, v, el, str(v.attrs.text) || v.text); },
  },
  toggle: {
    el: "button", own: true, interactive: true, named: true,
    update(rt, v, el) { setAttr(el, "data-checked", bool(v.attrs.checked)); setAttr(el, "aria-pressed", bool(v.attrs.checked)); el.disabled = bool(v.attrs.disabled); setLabelled(rt, v, el, str(v.attrs.text) || v.text); },
    click: (rt, v) => toggleOrPress(rt, v),
  },
  select: {
    el: "button", own: true, interactive: true, named: true,
    update(rt, v, el) {
      const cur = str(v.attrs.text) || v.text;
      el.disabled = bool(v.attrs.disabled);
      const label = cur || str(v.attrs.placeholder);
      const key = `${label}|${cur === ""}`;
      if (el.__sel !== key) {
        el.__sel = key;
        el.textContent = "";
        const t = mk(rt, "span", "ns-label"); t.textContent = label;
        if (!cur) setStyle(t, "color", "var(--ns-text-muted)");
        el.appendChild(t);
        const c = icon(rt, "chevron-down"); el.appendChild(c);
      }
      el.setAttribute("aria-haspopup", "listbox");
    },
  },
  checkbox: {
    interactive: true, own: true, named: true, role: "checkbox",
    create(rt, _v, el) { el.setAttribute("tabindex", "0"); const b = mk(rt, "span", "ns-box"); b.innerHTML = iconSvg("check").svg; el.appendChild(b); el.appendChild(mk(rt, "span", "ns-label")); },
    update(_rt, v, el) { setAttr(el, "data-checked", bool(v.attrs.checked)); el.setAttribute("aria-checked", String(bool(v.attrs.checked))); const t = str(v.attrs.text) || v.text; if (el.childNodes[1].textContent !== t) el.childNodes[1].textContent = t; },
    click: (rt, v) => toggleOrPress(rt, v),
  },
  switch: {
    interactive: true, own: true, named: true, role: "switch",
    create(rt, _v, el) { el.setAttribute("tabindex", "0"); el.appendChild(mk(rt, "span", "ns-track")); el.appendChild(mk(rt, "span", "ns-label")); },
    update(_rt, v, el) { setAttr(el, "data-checked", bool(v.attrs.checked)); el.setAttribute("aria-checked", String(bool(v.attrs.checked))); const t = str(v.attrs.text) || v.text; if (el.childNodes[1].textContent !== t) el.childNodes[1].textContent = t; },
    click: (rt, v) => toggleOrPress(rt, v),
  },
  radio: {
    interactive: true, own: true, named: true, role: "radio",
    create(rt, _v, el) { el.setAttribute("tabindex", "0"); el.appendChild(mk(rt, "span", "ns-dot")); el.appendChild(mk(rt, "span", "ns-label")); },
    update(_rt, v, el) { setAttr(el, "data-checked", bool(v.attrs.checked)); el.setAttribute("aria-checked", String(bool(v.attrs.checked))); const t = str(v.attrs.text) || v.text; if (el.childNodes[1].textContent !== t) el.childNodes[1].textContent = t; },
    click(rt, v) { if (bool(v.attrs.checked)) return true; const h = v.handlers.change ?? v.handlers.toggle ?? v.handlers.press; if (h) rt.send(h); return Boolean(h); },
  },
  slider: {
    el: "input", own: true, interactive: true, named: true,
    create(rt, _v, el) {
      el.setAttribute("type", "range"); el.setAttribute("min", "0"); el.setAttribute("max", "1"); el.setAttribute("step", "any");
      el.addEventListener("input", () => { const v: VNode = el.__ns; if (v.handlers.change) rt.send(v.handlers.change, Number(el.value)); });
    },
    update(_rt, v, el) {
      const src = num(v.attrs.value) ?? 0;
      if (el.__src !== src) { el.__src = src; el.value = String(src); }
      el.disabled = bool(v.attrs.disabled);
      el.setAttribute("aria-label", str(v.attrs.label) || "Slider");
    },
  },
  input: { el: "input", own: true, interactive: true, create(rt, _v, el) { el.setAttribute("type", "text"); wireEntry(rt, el); }, update: (rt, v, el) => syncEntry(rt, v, el) },
  "text-field": { el: "input", own: true, interactive: true, create(rt, _v, el) { el.setAttribute("type", "text"); wireEntry(rt, el); }, update: (rt, v, el) => syncEntry(rt, v, el) },
  "search-field": { el: "input", own: true, interactive: true, create(rt, _v, el) { el.setAttribute("type", "search"); wireEntry(rt, el); }, update: (rt, v, el) => syncEntry(rt, v, el) },
  combobox: { el: "input", own: true, interactive: true, create(rt, _v, el) { el.setAttribute("type", "text"); el.setAttribute("role", "combobox"); wireEntry(rt, el); }, update: (rt, v, el) => syncEntry(rt, v, el) },
  textarea: { el: "textarea", own: true, interactive: true, create(rt, _v, el) { wireEntry(rt, el); }, update: (rt, v, el) => syncEntry(rt, v, el) },
  "input-group": { update(_rt, v, el) { setAttr(el, "aria-label", str(v.attrs.label) || null); } },
  "list-item": {
    interactive: true, own: false, named: true,
    update(rt, v, el, old) {
      // the row is [icon] [text | children]; children are reconciled into the content host
      let content = el.__content;
      if (!content) { content = el.__content = mk(rt, "span", "ns-li-content"); setStyle(content, "display", "flex"); setStyle(content, "align-items", "center"); setStyle(content, "gap", "8px"); setStyle(content, "flex", "1 1 auto"); setStyle(content, "min-width", "0"); el.appendChild(content); }
      const name = str(v.attrs.icon);
      if (el.__ic !== name) { if (el.__icEl) el.removeChild(el.__icEl); el.__ic = name; el.__icEl = null; if (name) { el.__icEl = icon(rt, name); el.insertBefore(el.__icEl, content); } }
      setAttr(el, "role", str(v.attrs.role) || "listitem");
      setAttr(el, "aria-selected", v.attrs.selected === undefined ? null : bool(v.attrs.selected));
      setAttr(el, "aria-expanded", v.attrs.expanded === undefined ? null : bool(v.attrs.expanded));
      const t = str(v.attrs.text) || v.text;
      if (v.children.length === 0) { if (content.__t !== t) { content.__t = t; content.textContent = t; } } else if (content.__t !== undefined) { content.__t = undefined; content.textContent = ""; }
      void old;
    },
    host: (el) => el.__content ?? el,
    click(rt, v) {
      const h = v.handlers.press ?? (v.handlers.toggle ? undefined : v.handlers.change);
      if (h) rt.send(h);
      return Boolean(h);
    },
  },
  "menu-item": {
    interactive: true, own: true, named: true,
    update(rt, v, el) {
      setAttr(el, "role", "menuitem");
      setAttr(el, "aria-checked", v.attrs.selected === undefined ? null : bool(v.attrs.selected));
      const sig = `${str(v.attrs.icon)}|${str(v.attrs.text) || v.text}|${bool(v.attrs.selected)}`;
      if (el.__sig !== sig) {
        el.__sig = sig; el.textContent = "";
        if (str(v.attrs.icon)) el.appendChild(icon(rt, str(v.attrs.icon)));
        const t = mk(rt, "span", "ns-label"); t.textContent = str(v.attrs.text) || v.text; setStyle(t, "flex", "1"); el.appendChild(t);
        if (bool(v.attrs.selected)) el.appendChild(icon(rt, "check"));
      }
      el.disabled = false;
    },
  },
  "dropdown-menu": {
    update(rt, v, el) {
      const a = str(v.attrs.anchor);
      setAttr(el, "data-anchor", a || null);
      setAttr(el, "data-anchor-align", v.attrs["anchor-alignment"] ? str(v.attrs["anchor-alignment"]) : null);
      setStyle(el, "--ns-anchor-offset", num(v.attrs["anchor-offset"]) !== null ? `${num(v.attrs["anchor-offset"])}px` : null);
      setStyle(el, "min-width", px(v.attrs["min-width"]));
      el.setAttribute("role", "menu");
      rt.surfaces.push({ v, el });
    },
    attached(_rt, _v, el) { if (el.parentNode && str(el.__ns.attrs.anchor)) setStyle(el.parentNode, "position", "relative"); },
  },
  popover: {
    update(rt, v, el) { setAttr(el, "data-anchor", str(v.attrs.anchor) || null); setAttr(el, "data-anchor-align", v.attrs["anchor-alignment"] ? str(v.attrs["anchor-alignment"]) : null); rt.surfaces.push({ v, el }); },
    attached(_rt, _v, el) { if (el.parentNode && str(el.__ns.attrs.anchor)) setStyle(el.parentNode, "position", "relative"); },
  },
  alert: {
    create(rt, _v, el) { const head = mk(rt, "div", "ns-alert-title"); const body = mk(rt, "div", "ns-alert-body"); const wrap = mk(rt, "div"); wrap.appendChild(head); wrap.appendChild(body); el.appendChild(wrap); el.__head = head; el.__body = body; },
    update(rt, v, el) {
      setAttr(el, "data-variant", v.attrs.variant ? str(v.attrs.variant) : null);
      const t = str(v.attrs.text);
      const sig = `${v.attrs.variant}|${t}`;
      if (el.__sig !== sig) { el.__sig = sig; el.__head.textContent = ""; el.__head.appendChild(icon(rt, v.attrs.variant === "destructive" ? "alert" : "info")); const s = mk(rt, "span"); s.textContent = t; el.__head.appendChild(s); }
      el.setAttribute("role", "alert");
    },
    host: (el) => el.__body,
  },
  bubble: { update(_rt, v, el) { setAttr(el, "data-variant", v.attrs.variant ? str(v.attrs.variant) : null); } },
  accordion: {
    interactive: true,
    create(rt, _v, el) { const head = mk(rt, "button", "ns-accordion-head"); head.setAttribute("type", "button"); const body = mk(rt, "div", "ns-accordion-body"); el.appendChild(head); el.appendChild(body); el.__head = head; el.__body = body; head.addEventListener("click", () => { const v: VNode = el.__ns; if (!bool(v.attrs.disabled) && v.handlers.toggle) rt.send(v.handlers.toggle); }); },
    update(rt, v, el) {
      const open = bool(v.attrs.selected);
      const t = str(v.attrs.text) || v.text;
      const sig = `${t}|${open}`;
      if (el.__sig !== sig) { el.__sig = sig; el.__head.textContent = ""; const s = mk(rt, "span"); s.textContent = t; el.__head.appendChild(s); el.__head.appendChild(icon(rt, open ? "chevron-up" : "chevron-down")); }
      el.__head.setAttribute("aria-expanded", String(open));
      setAttr(el, "data-selected", open);
      setStyle(el.__body, "display", open ? "block" : "none");
    },
    host: (el) => el.__body,
    click: () => true,
  },
  dialog: { el: "span", create: portalCreate("dialog"), update: portalUpdate, host: portalHost, destroy: portalDestroy },
  drawer: { el: "span", create: portalCreate("drawer"), update: portalUpdate, host: portalHost, destroy: portalDestroy },
  sheet: { el: "span", create: portalCreate("sheet"), update: portalUpdate, host: portalHost, destroy: portalDestroy },
  split: {
    create(rt, _v, el) {
      setStyle(el, "display", "grid");
      const bar = mk(rt, "div", "ns-split-bar");
      bar.setAttribute("role", "separator"); bar.setAttribute("tabindex", "0"); bar.setAttribute("data-part", "native-split-divider");
      el.appendChild(bar); el.__bar = bar;
      const move = (frac: number) => { const v: VNode = el.__ns; el.__frac = Math.max(0.05, Math.min(0.95, frac)); layout(el, v); if (v.handlers.resize) rt.send(v.handlers.resize, el.__frac); };
      bar.addEventListener("pointerdown", (e: any) => {
        const r = el.getBoundingClientRect(); const down = (m: any) => { if (r.width) move((m.clientX - r.left) / r.width); };
        const up = () => { rt.doc.removeEventListener("pointermove", down); rt.doc.removeEventListener("pointerup", up); };
        rt.doc.addEventListener("pointermove", down); rt.doc.addEventListener("pointerup", up); e.preventDefault?.();
      });
      bar.addEventListener("keydown", (e: any) => { if (e.key === "ArrowLeft") move((el.__frac ?? 0.5) - (e.shiftKey ? 0.1 : 0.02)); else if (e.key === "ArrowRight") move((el.__frac ?? 0.5) + (e.shiftKey ? 0.1 : 0.02)); });
    },
    update(_rt, v, el, old) {
      const f = num(v.attrs.value) ?? 0;
      const prevSrc = old ? (num(old.attrs.value) ?? 0) : null;
      if (el.__frac === undefined || f !== prevSrc) el.__frac = f > 0 ? f : 0.5;
      layout(el, v);
    },
  },
  chart: { own: true, update(_rt, v, el) { const sig = JSON.stringify([v.attrs, v.children.map((c) => c.attrs)]); if (el.__sig !== sig) { el.__sig = sig; el.innerHTML = chartSvg(v); } setAttr(el, "role", "img"); } },
  series: { own: true },
  code: {
    el: "pre", own: true,
    update(_rt, v, el) { setAttr(el, "data-wrap", v.attrs.wrap === undefined ? null : bool(v.attrs.wrap)); const sig = JSON.stringify([v.attrs.source, v.attrs["line-numbers"], v.attrs["added-lines"], v.attrs["removed-lines"]]); if (el.__sig !== sig) { el.__sig = sig; el.innerHTML = codeHtml(v); } },
  },
  markdown: {
    own: true,
    create(rt, _v, el) { el.addEventListener("click", (e: any) => { const a = e.target?.closest?.("a"); const url = a?.getAttribute?.("data-link"); const v: VNode = el.__ns; if (url && v.handlers.link) { e.preventDefault?.(); rt.send(v.handlers.link, url); } }); },
    update(_rt, v, el) { const s = str(v.attrs.source); if (el.__sig !== s) { el.__sig = s; el.innerHTML = markdownHtml(s); } },
  },
  stepper: {
    own: true,
    update(rt, v, el) {
      const steps = v.children.filter((c) => c.tag === "step");
      const active = num(v.attrs.active) ?? 0;
      const sig = JSON.stringify([active, steps.map((s) => s.text)]);
      if (el.__sig === sig) return;
      el.__sig = sig; el.textContent = "";
      steps.forEach((s, i) => {
        if (i > 0) el.appendChild(mk(rt, "span", "ns-step-line"));
        const st = mk(rt, "span", "ns-step");
        const state = i < active ? "done" : i === active ? "active" : "pending";
        st.setAttribute("data-state", state);
        const dot = mk(rt, "span", "ns-step-dot");
        if (state === "done") dot.innerHTML = iconSvg("check").svg; else dot.textContent = String(i + 1);
        const lab = mk(rt, "span"); lab.textContent = s.text;
        st.appendChild(dot); st.appendChild(lab); el.appendChild(st);
      });
    },
  },
  step: { own: true },
  timeline: {
    own: true,
    create(rt, _v, el) { el.addEventListener("click", (e: any) => { const it = e.target?.closest?.("[data-i]"); if (!it) return; const v: VNode = el.__ns; const item = v.children.filter((c) => c.tag === "timeline-item")[Number(it.getAttribute("data-i"))]; if (item?.handlers.press) { rt.send(item.handlers.press); e.__nsHandled = true; } }); },
    update(rt, v, el) {
      const items = v.children.filter((c) => c.tag === "timeline-item");
      const sig = JSON.stringify(items.map((i) => [i.attrs, Boolean(i.handlers.press), i.handlers.press?.arm]));
      if (el.__sig === sig) return;
      el.__sig = sig; el.textContent = "";
      items.forEach((it, i) => {
        const a = it.attrs;
        const row = mk(rt, "div", "ns-timeline-item");
        row.setAttribute("data-i", String(i)); row.setAttribute("role", "listitem");
        if (a.variant) row.setAttribute("data-variant", str(a.variant));
        if (a.connector === false || a.connector === "false") row.setAttribute("data-connector", "false");
        if (it.handlers.press) { row.setAttribute("data-pressable", "true"); row.setAttribute("tabindex", "0"); row.setAttribute("data-part", "native-timeline-item"); row.setAttribute("aria-label", str(a.title)); }
        const dot = mk(rt, "span", "ns-tl-dot"); dot.textContent = str(a.indicator);
        const body = mk(rt, "div");
        const t = mk(rt, "div", "ns-tl-title"); t.textContent = str(a.title); body.appendChild(t);
        if (a.description) { const d = mk(rt, "div", "ns-tl-desc"); d.textContent = str(a.description); body.appendChild(d); }
        if (a.meta) { const m = mk(rt, "div", "ns-tl-meta"); m.textContent = str(a.meta); body.appendChild(m); }
        row.appendChild(dot); row.appendChild(body); el.appendChild(row);
      });
    },
  },
  "timeline-item": { own: true },
  video: {
    el: "video", own: true,
    update(_rt, v, el) { const src = str(v.attrs.src); if (el.getAttribute("src") !== src) el.setAttribute("src", src); if (bool(v.attrs.controls)) el.setAttribute("controls", ""); if (v.attrs.autoplay === undefined || bool(v.attrs.autoplay)) el.setAttribute("autoplay", ""); if (bool(v.attrs.loop)) el.setAttribute("loop", ""); if (bool(v.attrs.muted)) { el.setAttribute("muted", ""); el.muted = true; } setAttr(el, "aria-label", str(v.attrs.label) || null); },
  },
};

// image, media-surface, terminal and every unknown tag: a labelled placeholder
const PLACEHOLDER_WHY: Record<string, string> = {
  image: "runtime images (an ImageId registered by the native side) cannot be loaded here",
  "media-surface": "textures produced by native decoders or cameras do not exist here",
  terminal: "the terminal widget needs a native pty",
};

function placeholderFor(rt: Rt, v: VNode, el: El): void {
  const why = PLACEHOLDER_WHY[v.tag] ?? "this component has no simulator renderer";
  el.setAttribute("class", "ns-placeholder");
  el.setAttribute("data-ns", v.tag);
  el.setAttribute("data-placeholder", "true");
  el.setAttribute("role", "img");
  const label = `<${v.tag}> is not simulated`;
  if (el.textContent !== label) el.textContent = label;
  setAttr(el, "aria-label", `${label}: ${why}`);
  setAttr(el, "title", why);
  if (!rt.seen.has(`ph:${v.tag}`)) { rt.seen.add(`ph:${v.tag}`); rt.log("native-sdk.component.placeholder", { tag: v.tag, reason: why, line: v.line }); }
}

function layout(el: El, v: VNode): void {
  const f = el.__frac ?? 0.5;
  const gap = num(v.attrs.gap) ?? 6;
  setStyle(el, "grid-template-columns", `${f}fr ${gap}px ${1 - f}fr`);
  setStyle(el, "--ns-split-gap", `${gap}px`);
  const kids = el.childNodes;
  if (kids[0]) { setStyle(kids[0], "grid-column", "1"); setStyle(kids[0], "min-width", px(v.children[0]?.attrs["min-width"])); }
  if (kids[1]) { setStyle(kids[1], "grid-column", "3"); setStyle(kids[1], "min-width", px(v.children[1]?.attrs["min-width"])); }
  if (el.__bar) setStyle(el.__bar, "grid-column", "2");
}

// ---- generic layer: classes, layout attributes, tokens, handlers ----

const ROW_TAGS = new Set(["row", "tabs", "toggle-group", "radio-group", "breadcrumb", "pagination", "input-group-actions", "table-row"]);

function applyCommon(rt: Rt, v: VNode, el: El, comp: Comp | undefined): void {
  const a = v.attrs;
  setAttr(el, "data-disabled", bool(a.disabled) ? true : null);
  setAttr(el, "data-gap", v.tag === "button-group" ? String(num(a.gap) ?? 0) : null);
  setAttr(el, "data-size", a.size !== undefined && !comp?.update ? str(a.size) : el.getAttribute("data-size"));
  // layout attributes
  setStyle(el, "gap", px(a.gap)); setStyle(el, "padding", px(a.padding));
  const g = num(a.grow);
  setStyle(el, "flex", g !== null && g > 0 ? `${g} 1 0%` : null);
  const w = px(a.width), h = px(a.height);
  setStyle(el, "width", w); setStyle(el, "height", h);
  if (!(v.tag === "dialog" || v.tag === "drawer" || v.tag === "sheet")) { setStyle(el, "min-width", px(a["min-width"])); }
  setStyle(el, "max-width", px(a["max-width"]));
  if (w !== null || h !== null) setStyle(el, "flex-shrink", g === null || g <= 0 ? "0" : null);
  setStyle(el, "justify-content", a.main ? ALIGN[str(a.main)] ?? null : null);
  setStyle(el, "align-items", a.cross ? ALIGN[str(a.cross)] ?? null : null);
  const cols = num(a.columns);
  setStyle(el, "grid-template-columns", v.tag === "grid" && cols ? `repeat(${cols}, minmax(0, 1fr))` : v.tag === "split" ? el.style?.gridTemplateColumns ?? null : null);
  if (v.tag === "split" && el.__frac !== undefined) layout(el, v);
  // color and radius tokens
  setStyle(el, "background", a.background ? colorVar(str(a.background)) : null);
  setStyle(el, "color", a.foreground ? colorVar(str(a.foreground)) : null);
  setStyle(el, "border-color", a["border-color"] ? colorVar(str(a["border-color"])) : null);
  setStyle(el, "border-radius", a.radius ? radiusVar(str(a.radius)) : null);
  setStyle(el, "--ns-accent", a.accent ? colorVar(str(a.accent)) : null);
  setStyle(el, "--ns-accent-text", a["accent-foreground"] ? colorVar(str(a["accent-foreground"])) : null);
  setStyle(el, "--ns-focus-ring", a["focus-ring"] ? colorVar(str(a["focus-ring"])) : null);
  // semantics
  const hasEvents = Object.keys(v.handlers).length > 0;
  const interactive = comp?.interactive || hasEvents;
  const pressable = Boolean(v.handlers.press || v.handlers.doublePress || v.handlers.toggle || v.handlers.hold) && !PRESS_TAGS.has(v.tag) && !comp?.interactive;
  setAttr(el, "data-part", interactive && !el.__portal ? `native-${v.tag}` : null);
  setAttr(el, "data-selected", a.selected === undefined ? null : bool(a.selected) ? true : null);
  if (a.checked !== undefined) setAttr(el, "data-checked", bool(a.checked) ? true : null);
  setAttr(el, "data-pressable", pressable ? true : null);
  if (pressable) {
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
    if (!el.hasAttribute("role") || el.__autoRole) { el.setAttribute("role", "button"); el.__autoRole = true; }
  }
  const named = a.label !== undefined ? str(a.label) : comp?.named ? (str(a.text) || v.text) : "";
  if (interactive || a.label !== undefined) { if (named) setAttr(el, "aria-label", named); }
  if (comp?.role) el.setAttribute("role", comp.role);
  else if (!el.hasAttribute("role") && ROLES[v.tag] && ARIA_OK.has(ROLES[v.tag])) el.setAttribute("role", ROLES[v.tag]);
  void rt;
}

function wireEvents(rt: Rt, el: El): void {
  const guard = (ev: any): VNode | null => {
    if (ev.__nsHandled) return null;
    const v: VNode = el.__ns;
    if (!v || bool(v.attrs.disabled)) return null;
    return v;
  };
  const activate = (ev: any) => {
    const v = guard(ev);
    if (!v) return;
    const comp = COMPONENTS[v.tag];
    const handled = comp?.click ? comp.click(rt, v, el, ev) : press(rt, v, el, ev);
    if (handled) ev.__nsHandled = true;
    else if (comp?.click && v.handlers.press && press(rt, v)) ev.__nsHandled = true;
  };
  el.addEventListener("click", activate);
  el.addEventListener("dblclick", (ev: any) => { const v = guard(ev); if (v?.handlers.doublePress) { rt.send(v.handlers.doublePress); } });
  el.addEventListener("contextmenu", (ev: any) => {
    const v: VNode | null = el.__ns;
    if (!v) return;
    if (v.menu && v.menu.length) { ev.preventDefault?.(); ev.__nsHandled = true; openContextMenu(rt, v, el, ev); } else if (v.handlers.hold) { ev.preventDefault?.(); rt.send(v.handlers.hold); }
  });
  el.addEventListener("keydown", (ev: any) => {
    const v = guard(ev);
    if (!v) return;
    const comp = COMPONENTS[v.tag];
    if (comp?.key?.(rt, v, el, ev)) return;
    const native = el.localName === "button" || el.localName === "input" || el.localName === "textarea" || el.localName === "select";
    if (!native && (ev.key === "Enter" || ev.key === " " || ev.key === "Space") && ev.target === el) { ev.preventDefault?.(); activate({ type: "click", target: el }); }
  });
  el.addEventListener("mouseenter", () => { const v: VNode = el.__ns; if (v?.handlers.hoverEnter) rt.send(v.handlers.hoverEnter); });
  el.addEventListener("mouseleave", () => { const v: VNode = el.__ns; if (v?.handlers.hoverLeave) rt.send(v.handlers.hoverLeave); });
}

function openContextMenu(rt: Rt, v: VNode, el: El, ev: any): void {
  closeContextMenu(rt);
  const menu = mk(rt, "div", "ns-dropdown-menu ns-ctx");
  menu.setAttribute("role", "menu"); menu.setAttribute("data-ns", "context-menu");
  const r = rt.layer.getBoundingClientRect?.() ?? { left: 0, top: 0 };
  setStyle(menu, "left", `${(ev.clientX ?? 0) - r.left}px`); setStyle(menu, "top", `${(ev.clientY ?? 0) - r.top}px`);
  for (const item of v.menu ?? []) {
    if (item.tag === "separator") { menu.appendChild(mk(rt, "div", "ns-separator")); continue; }
    const mi = mk(rt, "div", "ns-menu-item");
    mi.setAttribute("role", "menuitem"); mi.setAttribute("tabindex", "0"); mi.setAttribute("data-part", "native-menu-item");
    mi.setAttribute("aria-label", str(item.attrs.text) || item.text);
    mi.textContent = str(item.attrs.text) || item.text;
    mi.addEventListener("click", () => { closeContextMenu(rt); if (item.handlers.press && !bool(item.attrs.disabled)) rt.send(item.handlers.press); });
    menu.appendChild(mi);
  }
  rt.layer.appendChild(menu);
  rt.layer.__ctx = menu;
  void el;
}
export function closeContextMenu(rt: Rt): void {
  const m = rt.layer.__ctx;
  if (m?.parentNode) m.parentNode.removeChild(m);
  rt.layer.__ctx = null;
}

// ---- create, update, unmount, patch ----

function createNode(rt: Rt, v: VNode): El {
  const comp = COMPONENTS[v.tag];
  const el = mk(rt, comp?.el ?? "div");
  el.__ns = v;
  if (!comp) { placeholderFor(rt, v, el); return el; }
  el.setAttribute("class", `ns-${v.tag}`);
  el.setAttribute("data-ns", v.tag);
  if (comp.el === "button") el.setAttribute("type", "button");
  wireEvents(rt, el);
  comp.create?.(rt, v, el);
  return el;
}

function updateNode(rt: Rt, v: VNode, old: VNode | null): void {
  const el = v.dom as El;
  el.__ns = v;
  const comp = COMPONENTS[v.tag];
  if (!comp) { placeholderFor(rt, v, el); return; }
  applyCommon(rt, v, el, comp);
  comp.update?.(rt, v, el, old);
  if (!comp.own) patch(rt, comp.host ? comp.host(el) : el, old ? old.children : [], v.children);
  else if (v.tag === "timeline" || v.tag === "stepper" || v.tag === "chart") { /* drawn from its children's attributes */ }
}

function unmount(rt: Rt, v: VNode): void {
  const el = v.dom as El | undefined;
  if (!el) return;
  const comp = COMPONENTS[v.tag];
  comp?.destroy?.(rt, v, el);
  for (const c of v.children) unmount(rt, c);
}

const idOf = (v: VNode) => (v.key !== null ? `${v.tag}#${v.key}` : null);

/** Reconciles `news` into `host`, reusing the DOM of matching old nodes (same tag and key, else same tag and position among unkeyed). */
export function patch(rt: Rt, host: El, olds: VNode[], news: VNode[]): void {
  const keyed = new Map<string, VNode>();
  const queues = new Map<string, VNode[]>();
  for (const o of olds) {
    const k = idOf(o);
    if (k !== null) keyed.set(k, o);
    else { let q = queues.get(o.tag); if (!q) queues.set(o.tag, (q = [])); q.push(o); }
  }
  const used = new Set<VNode>();
  const fresh: VNode[] = [];
  for (const n of news) {
    const k = idOf(n);
    const o = k !== null ? keyed.get(k) : queues.get(n.tag)?.shift();
    if (o && !used.has(o) && o.dom) { used.add(o); n.dom = o.dom; updateNode(rt, n, o); } else { n.dom = createNode(rt, n); updateNode(rt, n, null); fresh.push(n); }
  }
  for (const o of olds) if (!used.has(o)) { unmount(rt, o); const d = o.dom as El; if (d?.parentNode === host) host.removeChild(d); }
  news.forEach((n, i) => {
    const d = n.dom as El;
    if (host.childNodes[i] !== d) host.insertBefore(d, host.childNodes[i] ?? null);
  });
  for (const n of fresh) COMPONENTS[n.tag]?.attached?.(rt, n, n.dom as El);
}

/** Draws one root vnode into `host` (first render or update from the previous root). */
export function render(rt: Rt, host: El, old: VNode | null, next: VNode | null): void {
  rt.surfaces.length = 0;
  patch(rt, host, old ? [old] : [], next ? [next] : []);
  if (next?.dom) { const d = next.dom as El; const c = d.getAttribute("class") ?? ""; if (!c.includes("ns-root")) d.setAttribute("class", `${c} ns-root`); }
}

export const SUPPORTED_TAGS: readonly string[] = Object.keys(COMPONENTS);
export function isSupportedTag(tag: string): boolean {
  return tag in COMPONENTS;
}
