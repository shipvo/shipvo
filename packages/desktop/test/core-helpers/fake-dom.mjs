// A small fake DOM for the desktop host tests: elements, an HTML parser for the chrome's markup, simple selectors,
// bubbling events, and iframes with a fake content window. No browser and no jsdom.
const VOID = new Set(["hr", "input", "img", "br", "meta", "link"]);
const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

class Text {
  constructor(data) { this.nodeType = 3; this.data = data; this.parentNode = null; }
  get textContent() { return this.data; }
  remove() { this.parentNode?.removeChild(this); }
}

class Listeners {
  constructor() { this._l = new Map(); }
  addEventListener(type, fn) { if (!this._l.has(type)) this._l.set(type, new Set()); this._l.get(type).add(fn); }
  removeEventListener(type, fn) { this._l.get(type)?.delete(fn); }
  _fire(ev) { for (const fn of [...(this._l.get(ev.type) ?? [])]) fn.call(this, ev); }
}

export class El extends Listeners {
  constructor(doc, tag) {
    super();
    this.nodeType = 1; this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.localName = tag.toLowerCase();
    this.attrs = new Map(); this.childNodes = []; this.parentNode = null; this.style = {};
    this.value = ""; this.checked = false; this.rect = null;
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get offsetWidth() { return 0; } get offsetHeight() { return 0; } get clientWidth() { return 0; } get clientHeight() { return 0; } get offsetTop() { return 0; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === "value") this.value = String(v); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(n) { return this.insertBefore(n, null); }
  insertBefore(n, ref) {
    n.parentNode?.removeChild(n);
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
    n.parentNode = this; return n;
  }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) { this.childNodes.splice(i, 1); n.parentNode = null; } return n; }
  replaceChild(n, old) { this.insertBefore(n, old); this.removeChild(old); return old; }
  remove() { this.parentNode?.removeChild(this); }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(t) { for (const c of [...this.childNodes]) this.removeChild(c); if (t !== "" && t != null) this.appendChild(new Text(String(t))); }
  set innerHTML(html) { for (const c of [...this.childNodes]) this.removeChild(c); parseInto(this, String(html)); }
  get innerHTML() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.data : c.outerHTML)).join(""); }
  get outerHTML() { return `<${this.localName}>${this.innerHTML}</${this.localName}>`; }
  getBoundingClientRect() { return this.rect ?? { left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 }; }
  focus() { this.ownerDocument.activeElement = this; }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  querySelectorAll(sel) { const out = []; const chain = parseSelector(sel); walk(this, (n) => { if (n !== this && matchChain(n, chain, this)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  closest(sel) { const chain = parseSelector(sel); for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matchChain(n, chain, null)) return n; return null; }
  dispatchEvent(ev) {
    ev.target ??= this; ev.preventDefault ??= () => { ev.defaultPrevented = true; }; ev.stopPropagation ??= () => { ev._stop = true; };
    for (let n = this; n && !ev._stop; n = n.parentNode) { ev.currentTarget = n; n._fire?.(ev); if (ev.bubbles === false) break; }
    return !ev.defaultPrevented;
  }
}

class Iframe extends El {
  get contentWindow() { return (this._cw ??= makeContentWindow(this)); }
  get contentDocument() { return this.contentWindow.document; }
  /** Fires the iframe's load event, as the browser does once the page is ready. */
  load() { this.dispatchEvent({ type: "load", bubbles: false }); }
}

function makeContentWindow(frame) {
  const doc = new Doc(); const cw = new Listeners();
  Object.assign(cw, { document: doc, navigator: {}, Event: class { constructor(type) { this.type = type; } }, location: { reloaded: 0, reload() { this.reloaded++; } }, parent: frame.ownerDocument.defaultView, top: frame.ownerDocument.defaultView, frame });
  cw.dispatchEvent = (ev) => { cw.events = [...(cw.events ?? []), ev.type]; cw._fire(ev); return true; };
  cw.matchMedia = (q) => ({ matches: false, media: q, original: true });
  doc.defaultView = cw;
  return cw;
}

function walk(node, fn) { for (const c of node.childNodes) { if (c.nodeType === 1) { fn(c); walk(c, fn); } } }

// ---- selectors: compound selectors (tag, .class, [attr], [attr="v"]) joined by spaces ----
function parseSelector(sel) {
  return sel.trim().split(/\s+/).map((part) => {
    const c = { tag: null, classes: [], attrs: [] };
    const re = /^([a-zA-Z][\w-]*)|\.([\w-]+)|\[([\w-]+)(?:=(?:"([^"]*)"|([^\]]*)))?\]/g; let m;
    while ((m = re.exec(part))) { if (m[1]) c.tag = m[1].toLowerCase(); else if (m[2]) c.classes.push(m[2]); else c.attrs.push([m[3], m[4] ?? m[5] ?? null]); }
    return c;
  });
}
function matchOne(n, c) {
  if (c.tag && n.localName !== c.tag) return false;
  const cls = (n.getAttribute("class") ?? "").split(/\s+/);
  if (!c.classes.every((k) => cls.includes(k))) return false;
  return c.attrs.every(([k, v]) => (v === null ? n.hasAttribute(k) : n.getAttribute(k) === v));
}
function matchChain(n, chain, scope) {
  if (!matchOne(n, chain[chain.length - 1])) return false;
  let i = chain.length - 2; let a = n.parentNode;
  while (i >= 0 && a && a !== scope?.parentNode && a.nodeType === 1) { if (matchOne(a, chain[i])) i--; a = a.parentNode; }
  return i < 0;
}

// ---- HTML parser (enough for the chrome's markup) ----
function parseInto(parent, html) {
  const doc = parent.ownerDocument; const stack = [parent];
  const re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g; let m;
  while ((m = re.exec(html))) {
    if (m[1]) { const t = m[1].toLowerCase(); for (let i = stack.length - 1; i > 0; i--) if (stack[i].localName === t) { stack.length = i; break; } }
    else if (m[2]) {
      const el = doc.createElement(m[2]);
      const ar = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g; let a;
      while ((a = ar.exec(m[3]))) {
        const raw = a[2] ?? a[3] ?? a[4] ?? ""; const v = unescape(raw);
        if (a[1] === "style") for (const d of raw.split(";")) { const [k, val] = d.split(":"); if (k && val) el.style[k.trim().replace(/-(\w)/g, (_, c) => c.toUpperCase())] = val.trim(); }
        el.setAttribute(a[1], v);
      }
      stack[stack.length - 1].appendChild(el);
      if (!m[4] && !VOID.has(el.localName)) stack.push(el);
    } else if (m[5] !== undefined) stack[stack.length - 1].appendChild(new Text(unescape(m[5])));
  }
}

class Doc extends Listeners {
  constructor() {
    super(); this.nodeType = 9; this.activeElement = null; this.title = ""; this.defaultView = null; this.parentNode = null;
    this.documentElement = new El(this, "html"); this.body = new El(this, "body");
    this.documentElement.appendChild(this.body); this.documentElement.parentNode = this;
  }
  createElement(tag) { return tag.toLowerCase() === "iframe" ? new Iframe(this, tag) : new El(this, tag); }
  createTextNode(t) { return new Text(t); }
  querySelector(sel) { return this.documentElement.querySelector(sel); }
  dispatchEvent(ev) { ev.target ??= this; ev.preventDefault ??= () => { ev.defaultPrevented = true; }; ev.stopPropagation ??= () => { ev._stop = true; }; this._fire(ev); return !ev.defaultPrevented; }
}
export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, _map: m };
}

/** A fake page: a document, its window, and an empty `desktop` root. */
export function makeDom(opts = {}) {
  const doc = new Doc();
  const win = Object.assign(new Listeners(), { document: doc, sessionStorage: opts.storage ?? memoryStorage(), navigator: { platform: opts.platform ?? "Win32" } });
  win.top = win; win.parent = win; doc.defaultView = win;
  const root = doc.createElement("div"); root.setAttribute("data-part", "desktop"); doc.body.appendChild(root);
  const $ = (sel, from = root) => from.querySelector(sel);
  const $$ = (sel, from = root) => from.querySelectorAll(sel);
  const part = (name, from = root) => from.querySelector(`[data-part="${name}"]`);
  const parts = (name, from = root) => from.querySelectorAll(`[data-part="${name}"]`);
  const click = (el) => el.dispatchEvent({ type: "click", bubbles: true });
  const dblclick = (el) => el.dispatchEvent({ type: "dblclick", bubbles: true });
  const pointer = (target, type, x = 0, y = 0, extra = {}) => target.dispatchEvent({ type, clientX: x, clientY: y, button: 0, bubbles: true, ...extra });
  const key = (key, mods = {}, target = doc.body) => { const ev = { type: "keydown", key, bubbles: true, ...mods }; target.dispatchEvent(ev); return ev; };
  const type = (input, text) => { input.value = text; input.dispatchEvent({ type: "input", bubbles: true }); };
  const byLabel = (label, from = root) => $$("button", from).find((b) => b.getAttribute("aria-label") === label || b.textContent === label) ?? null;
  return { doc, win, root, $, $$, part, parts, click, dblclick, pointer, key, type, byLabel, storage: win.sessionStorage };
}
