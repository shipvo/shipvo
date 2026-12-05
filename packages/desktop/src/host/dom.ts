// Small DOM helpers. They only use createElement, setAttribute and appendChild so a tiny fake DOM can run the host in tests.

export type Attrs = Record<string, string | number | boolean | null | undefined>;

export function escapeHtml(s: string): string {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Builds an element. `text` sets its text; `false`, `null` and `undefined` attributes are skipped; `true` becomes "true"... except for boolean attributes. */
export function h(doc: Document, tag: string, attrs: Attrs = {}, children: (HTMLElement | null | undefined | false)[] = []): HTMLElement {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "text") el.textContent = String(v);
    else if (k === "value") (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? (BOOLEAN_ATTRS.has(k) ? "" : "true") : String(v));
  }
  for (const c of children) if (c) el.appendChild(c);
  return el;
}
const BOOLEAN_ATTRS = new Set(["disabled", "inert", "hidden", "readonly", "checked", "selected", "multiple"]);

export function clear(el: Element): void { while (el.firstChild) el.removeChild(el.firstChild); }

/** Sets inline style properties one by one (works with a style object that is a plain bag of properties). */
export function css(el: HTMLElement, props: Record<string, string>): void {
  for (const [k, v] of Object.entries(props)) (el.style as unknown as Record<string, string>)[k] = v;
}

export type Pt = { x: number; y: number };
export type Box = { left: number; top: number; width: number; height: number };

/** The size of an element in unscaled layout pixels (the desktop is scaled to fit the tab, so rects lie). */
export function layoutSize(el: HTMLElement | null | undefined, fallback: { width: number; height: number }): { width: number; height: number } {
  const w = el?.offsetWidth || el?.clientWidth || 0; const hgt = el?.offsetHeight || el?.clientHeight || 0;
  return w > 0 && hgt > 0 ? { width: w, height: hgt } : fallback;
}

/** The scale the desktop is drawn at: on-screen size divided by layout size. 1 when not scaled. */
export function scaleOf(el: HTMLElement): number {
  const r = el.getBoundingClientRect?.();
  const w = el.offsetWidth || el.clientWidth || 0;
  if (!r || !w || !r.width) return 1;
  const s = r.width / w;
  return Number.isFinite(s) && s > 0 ? s : 1;
}

/** Turns a client-space rect or point into desktop-local layout pixels. */
export function toLocal(root: HTMLElement, p: Pt): Pt {
  const r = root.getBoundingClientRect?.() ?? { left: 0, top: 0 };
  const s = scaleOf(root);
  return { x: (p.x - r.left) / s, y: (p.y - r.top) / s };
}

/** Parses an HTML string (from the chrome) and returns the first element in it. */
export function elementFromHtml(doc: Document, html: string): HTMLElement | null {
  if (!html || !html.trim()) return null;
  const box = doc.createElement("div");
  box.innerHTML = html.trim();
  const first = box.firstElementChild as HTMLElement | null;
  if (first) box.removeChild(first);
  return first;
}
