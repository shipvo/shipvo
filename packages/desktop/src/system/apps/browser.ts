// Browser: tabs, an address bar that takes a URL or a search, back/forward/reload/home, bookmarks and history.
// Pages load in a sandboxed iframe. A page that refuses to be framed cannot be detected from the DOM; where its headers are readable
// (a CORS-enabled response) the refusal is shown at once, and otherwise "Open in a new tab" is always one click away.
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clear, ensureStyles, h, ico, svg, storageGet, storageSet } from "./kit.ts";

export const START_URL = "about:start";
export const SEARCH_URL = "https://duckduckgo.com/?q=";
export type Resolved = { url: string; kind: "start" | "url" | "search" };

/** Turns what was typed in the address bar into a URL to load, or a search. */
export function resolveInput(raw: string): Resolved {
  const t = raw.trim();
  if (!t || t === START_URL || t === "about:blank") return { url: START_URL, kind: "start" };
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(t);
  if (scheme && !/^[a-z0-9.-]+:\d+(\/|$)/i.test(t)) {
    const s = scheme[1].toLowerCase();
    if (s === "http" || s === "https" || s === "data" || s === "blob") return { url: t, kind: "url" };
    return { url: SEARCH_URL + encodeURIComponent(t), kind: "search" };
  }
  if (/\s/.test(t)) return { url: SEARCH_URL + encodeURIComponent(t), kind: "search" };
  const host = t.split(/[/?#]/)[0];
  if (/^(localhost|(\d{1,3}\.){3}\d{1,3}|\[[0-9a-f:]+\])(:\d+)?$/i.test(host)) return { url: `http://${t}`, kind: "url" };
  if (/^[^\s.]+(\.[^\s.]+)+(:\d+)?$/.test(host)) return { url: `https://${t}`, kind: "url" };
  return { url: SEARCH_URL + encodeURIComponent(t), kind: "search" };
}

/** Whether response headers say the page may not be shown in a frame. Returns the reason or null. */
export function frameRefusal(get: (name: string) => string | null): string | null {
  const xfo = (get("x-frame-options") ?? "").toLowerCase().trim();
  if (xfo.includes("deny")) return "its X-Frame-Options header is DENY";
  if (xfo.includes("sameorigin")) return "its X-Frame-Options header is SAMEORIGIN";
  const csp = get("content-security-policy") ?? "";
  const m = /frame-ancestors\s+([^;]*)/i.exec(csp);
  if (m) { const v = m[1].trim(); if (!v.split(/\s+/).includes("*")) return "its Content-Security-Policy frame-ancestors rule does not allow it"; }
  return null;
}

function titleOfData(url: string): string {
  try {
    const comma = url.indexOf(","); if (comma < 0) return "";
    const meta = url.slice(0, comma); const body = url.slice(comma + 1);
    const text = /;base64/i.test(meta) ? atob(body) : decodeURIComponent(body);
    const m = /<title[^>]*>([^<]*)/i.exec(text); return m ? m[1].trim() : "";
  } catch { return ""; }
}
const hostOf = (url: string) => { try { return new URL(url).host || url; } catch { return url; } };
export function labelOfUrl(url: string): string {
  if (url === START_URL) return "New tab";
  if (url.startsWith("data:")) return titleOfData(url) || "Page";
  if (url.startsWith("blob:")) return "Page";
  return hostOf(url);
}
const shortUrl = (url: string) => (url === START_URL ? "" : url.startsWith("data:") ? `${url.slice(0, 48)}${url.length > 48 ? "..." : ""}` : url);

type Tab = { id: number; stack: string[]; idx: number; title: string; loading: boolean; state: "start" | "page" | "refused" | "offline"; reason: string; frame: HTMLIFrameElement | null; timer?: ReturnType<typeof setTimeout> };
type Mark = { title: string; url: string };
type Visit = { title: string; url: string; t: number };
const KEY_BM = "shipvo.desktop.browser.bookmarks"; const KEY_HIST = "shipvo.desktop.browser.history";
const DEFAULT_BOOKMARKS: Mark[] = [
  { title: "Example", url: "https://example.com/" }, { title: "Wikipedia", url: "https://en.wikipedia.org/" }, { title: "MDN Web Docs", url: "https://developer.mozilla.org/" },
];

function mount(el: HTMLElement, ctx: SystemAppContext, args?: Record<string, unknown>): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "browser");
  const host = ctx.host;
  const win = el.ownerDocument.defaultView as Window & typeof globalThis;
  let marks = storageGet<Mark[]>(KEY_BM, DEFAULT_BOOKMARKS);
  let history = storageGet<Visit[]>(KEY_HIST, []);
  let tabs: Tab[] = []; let active!: Tab; let nextId = 1;
  let histOpen = false;

  const tabStrip = h("div", { class: "sa-br-tabs", "data-part": "tab-strip", role: "tablist", "aria-label": "Tabs" });
  const toolbar = h("div", { class: "sa-bar sa-br-bar", "data-part": "toolbar", role: "toolbar", "aria-label": "Browser toolbar" });
  const marksBar = h("div", { class: "sa-br-marks", "data-part": "bookmarks-bar", role: "toolbar", "aria-label": "Bookmarks" });
  const progress = h("div", { class: "sa-br-progress", "data-part": "loading-indicator", role: "progressbar", "aria-label": "Loading", hidden: true }, h("i"));
  const view = h("div", { class: "sa-br-view", "data-part": "page-area" });
  const statusBar = h("div", { class: "sa-status sa-br-status", "data-part": "status-line", role: "status", "aria-live": "polite" });
  const histPanel = h("div", { class: "sa-br-hist", "data-part": "history-panel", role: "dialog", "aria-label": "History", hidden: true });
  b.root.append(tabStrip, toolbar, progress, marksBar, view, statusBar, histPanel);
  const urlInput = h("input", { class: "sa-input sa-br-url", "data-part": "address-bar", "aria-label": "Address bar, search or enter address", placeholder: "Search or enter address", spellcheck: "false", autocomplete: "off", autocapitalize: "off" }) as HTMLInputElement;

  const cur = (t: Tab = active) => t.stack[t.idx] ?? START_URL;

  // ---- tabs ----
  function newTab(url = START_URL, focus = true): Tab {
    const t: Tab = { id: nextId++, stack: [START_URL], idx: 0, title: "New tab", loading: false, state: "start", reason: "", frame: null };
    tabs.push(t);
    if (focus) activate(t);
    if (url !== START_URL) navigate(t, url, true);
    else paintAll();
    return t;
  }
  function activate(t: Tab) { active = t; histOpen = false; paintAll(); }
  function closeTab(t: Tab) {
    if (tabs.length === 1) { ctx.close(); return; }
    const i = tabs.indexOf(t); tabs.splice(i, 1); clearTimeout(t.timer); t.frame?.remove();
    if (active === t) active = tabs[Math.min(i, tabs.length - 1)];
    paintAll();
  }

  // ---- loading ----
  function addHistory(t: Tab) {
    const url = cur(t); if (url === START_URL) return;
    history.unshift({ title: t.title, url, t: Date.now() }); history = history.slice(0, 200); storageSet(KEY_HIST, history);
  }
  function navigate(t: Tab, raw: string, push = true, resolved?: Resolved) {
    const r = resolved ?? resolveInput(raw);
    if (push) { t.stack = t.stack.slice(0, t.idx + 1); if (t.stack[t.idx] !== r.url) { t.stack.push(r.url); t.idx = t.stack.length - 1; } }
    ctx.record("system.browser.navigate", { url: r.url, kind: r.kind });
    load(t);
  }
  function load(t: Tab) {
    clearTimeout(t.timer);
    const url = cur(t); t.reason = "";
    if (url === START_URL) { t.state = "start"; t.title = "New tab"; t.loading = false; t.frame?.remove(); t.frame = null; paintAll(); return; }
    t.title = labelOfUrl(url);
    const web = /^https?:/i.test(url);
    if (web && !host.online) { t.state = "offline"; t.loading = false; t.frame?.remove(); t.frame = null; paintAll(); return; }
    t.state = "page"; t.loading = true;
    if (!t.frame) {
      t.frame = h("iframe", { class: "sa-br-frame", "data-part": "page", title: "Web page", referrerpolicy: "no-referrer", allow: "" }) as HTMLIFrameElement;
      t.frame.addEventListener("load", () => onLoaded(t));
      view.appendChild(t.frame);
    }
    // Same-origin and opaque documents never get allow-same-origin, so a page cannot reach the simulator through it.
    let sameish = !web;
    try { if (web && new URL(url).origin === win.location.origin) sameish = true; } catch { sameish = true; }
    t.frame.setAttribute("sandbox", `allow-scripts allow-forms allow-popups allow-modals allow-downloads${sameish ? "" : " allow-same-origin"}`);
    t.frame.src = url;
    t.timer = setTimeout(() => { t.loading = false; paintChrome(); }, 12000);
    if (web) void probeHeaders(t, url);
    paintAll();
  }
  async function probeHeaders(t: Tab, url: string) {
    try {
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 6000);
      const res = await win.fetch(url, { mode: "cors", cache: "no-store", credentials: "omit", signal: ac.signal, referrerPolicy: "no-referrer" });
      clearTimeout(to);
      const why = frameRefusal((n) => res.headers.get(n));
      try { res.body?.cancel(); } catch { /* ignore */ }
      if (why && cur(t) === url) { t.state = "refused"; t.reason = why; t.loading = false; t.frame?.remove(); t.frame = null; paintAll(); ctx.record("system.browser.refused", { url, reason: why }); }
    } catch { /* not readable from here: the page may still load, or still refuse */ }
  }
  function onLoaded(t: Tab) {
    clearTimeout(t.timer); t.loading = false;
    const f = t.frame; if (!f) return;
    try { // same-origin documents tell us where they are and what they are called
      const d = f.contentDocument; const href = f.contentWindow?.location.href;
      if (d && href && href !== "about:blank" && href !== cur(t)) { t.stack = t.stack.slice(0, t.idx + 1); t.stack.push(href); t.idx = t.stack.length - 1; }
      if (d?.title) t.title = d.title;
    } catch { if (cur(t).startsWith("data:")) t.title = labelOfUrl(cur(t)); }
    addHistory(t); paintAll();
    ctx.record("system.browser.loaded", { url: cur(t) });
  }

  const back = () => { if (active.idx > 0) { active.idx--; load(active); } };
  const forward = () => { if (active.idx < active.stack.length - 1) { active.idx++; load(active); } };
  const reload = () => { if (active.loading) { active.loading = false; try { active.frame?.contentWindow?.stop(); } catch { /* cross-origin */ } clearTimeout(active.timer); paintAll(); } else load(active); };
  const home = () => navigate(active, START_URL);
  const toNewTab = (url: string) => { try { win.open(url, "_blank", "noopener,noreferrer"); ctx.record("system.browser.open-external", { url }); } catch { /* popup blocked */ } };

  // ---- painting ----
  function paintTabs() {
    clear(tabStrip);
    for (const t of tabs) {
      const sel = t === active;
      tabStrip.appendChild(h("div", { class: "sa-br-tab", role: "presentation", "data-selected": String(sel) },
        h("button", { type: "button", role: "tab", class: "sa-br-tabbtn", "data-part": "tab", "aria-selected": String(sel), "aria-label": t.title, title: t.title, tabindex: sel ? "0" : "-1", onclick: () => activate(t) }, ico(t.state === "start" ? "globe" : "globe", 14), h("span", { class: "sa-br-tabtitle", text: t.title })),
        btn({ icon: "close", label: `Close tab ${t.title}`, part: "close-tab", size: 12, cls: "sa-br-tabclose", onclick: (e) => { e.stopPropagation(); closeTab(t); } })));
    }
    tabStrip.appendChild(btn({ icon: "plus", label: "New tab", part: "new-tab", cls: "sa-br-newtab", onclick: () => newTab() }));
  }
  function paintToolbar() {
    clear(toolbar);
    const url = cur();
    const marked = marks.some((m) => m.url === url);
    const nav = h("div", { class: "sa-group" },
      btn({ icon: "back", label: "Back", part: "back", disabled: active.idx <= 0, onclick: back }),
      btn({ icon: "forward", label: "Forward", part: "forward", disabled: active.idx >= active.stack.length - 1, onclick: forward }),
      btn({ icon: active.loading ? "close" : "refresh", label: active.loading ? "Stop loading" : "Reload", part: "reload", onclick: reload }),
      btn({ icon: "home", label: "Home", part: "home", onclick: home }));
    if (document.activeElement !== urlInput) urlInput.value = shortUrl(url);
    const secure = /^https:/i.test(url);
    const field = h("div", { class: "sa-br-field" }, h("span", { class: "sa-br-lock", html: svg(secure ? "lock" : url === START_URL ? "search" : "globe", 14), title: secure ? "Secure connection" : "" }), urlInput,
      btn({ icon: "star", label: marked ? "Remove bookmark" : "Bookmark this page", part: "bookmark", pressed: marked, disabled: url === START_URL, cls: "sa-br-star", size: 14, onclick: toggleMark }));
    const right = h("div", { class: "sa-group" },
      btn({ icon: "history", label: "History", part: "history", pressed: histOpen, onclick: () => { histOpen = !histOpen; paintHist(); paintToolbar(); } }),
      btn({ icon: "external", label: "Open in a new tab", part: "open-external", disabled: url === START_URL || url.startsWith("blob:"), onclick: () => toNewTab(url) }));
    toolbar.append(nav, field, right);
  }
  function toggleMark() {
    const url = cur(); if (url === START_URL) return;
    const i = marks.findIndex((m) => m.url === url);
    if (i >= 0) marks.splice(i, 1); else marks.push({ title: active.title, url });
    storageSet(KEY_BM, marks); ctx.record("system.browser.bookmark", { url, added: i < 0 }); paintToolbar(); paintMarks();
  }
  function paintMarks() {
    clear(marksBar);
    marksBar.hidden = !marks.length;
    for (const m of marks) marksBar.appendChild(h("button", { type: "button", class: "sa-br-mark", "data-part": "bookmark-item", "aria-label": m.title, title: m.url, onclick: () => navigate(active, m.url), oncontextmenu: (e: Event) => { e.preventDefault(); marks = marks.filter((x) => x !== m); storageSet(KEY_BM, marks); paintMarks(); paintToolbar(); } }, ico("bookmark", 12), h("span", { text: m.title })));
  }
  function paintHist() {
    histPanel.hidden = !histOpen; clear(histPanel);
    if (!histOpen) return;
    histPanel.appendChild(h("div", { class: "sa-br-histhead" }, h("strong", { text: "History" }), btn({ icon: "trash", text: "Clear", label: "Clear history", part: "clear-history", disabled: !history.length, onclick: () => { history = []; storageSet(KEY_HIST, history); paintHist(); } })));
    if (!history.length) histPanel.appendChild(h("div", { class: "sa-empty sa-empty-sm", "data-part": "empty-state" }, h("span", { class: "sa-dim", text: "Pages you visit appear here." })));
    const ul = h("ul", { class: "sa-br-histlist", "data-part": "history-list" });
    for (const v of history.slice(0, 60)) ul.appendChild(h("li", {}, h("button", { type: "button", class: "sa-br-histitem", "data-part": "history-item", "aria-label": `${v.title} ${v.url}`, onclick: () => { histOpen = false; navigate(active, v.url); } }, h("span", { class: "sa-br-histtitle", text: v.title || v.url }), h("span", { class: "sa-dim sa-br-histurl", text: shortUrl(v.url) }))));
    histPanel.appendChild(ul);
  }
  function startPage(): HTMLElement {
    const search = h("input", { class: "sa-input sa-br-search", "data-part": "start-search", "aria-label": "Search or enter address", placeholder: "Search or enter address", spellcheck: "false" }) as HTMLInputElement;
    search.addEventListener("keydown", (e) => { if (e.key === "Enter" && search.value.trim()) navigate(active, search.value); });
    const tiles = h("div", { class: "sa-br-tiles", "data-part": "start-bookmarks" }, ...marks.slice(0, 8).map((m) => h("button", { type: "button", class: "sa-br-tile", "data-part": "start-tile", "aria-label": m.title, onclick: () => navigate(active, m.url) }, h("span", { class: "sa-br-tile-ico", text: (m.title[0] ?? "?").toUpperCase() }), h("span", { text: m.title }))));
    const recent = history.slice(0, 4);
    const page = h("div", { class: "sa-br-start", "data-part": "start-page" },
      h("div", { class: "sa-br-start-in" }, h("h1", { class: "sa-br-start-title", text: "Browser" }), h("div", { class: "sa-br-searchwrap" }, ico("search", 16), search), tiles,
        recent.length ? h("div", { class: "sa-br-recent" }, h("div", { class: "sa-set-h3", text: "Recently visited" }), ...recent.map((v) => h("button", { type: "button", class: "sa-br-recentitem", "data-part": "recent-item", onclick: () => navigate(active, v.url) }, h("span", { text: v.title || v.url }), h("span", { class: "sa-dim", text: shortUrl(v.url) })))) : null,
        h("p", { class: "sa-dim sa-br-sim", text: "A simulated browser. Pages load in a sandboxed frame, and sites that refuse framing can be opened in a new tab." })));
    requestAnimationFrame(() => { if (!active.frame && cur() === START_URL && !urlInput.matches(":focus")) search.focus({ preventScroll: true }); });
    return page;
  }
  function panel(kind: "refused" | "offline"): HTMLElement {
    const url = cur();
    if (kind === "offline") return h("div", { class: "sa-br-panel", "data-part": "offline-panel", role: "alert" }, ico("wifi", 36), h("strong", { text: "You are offline" }), h("span", { class: "sa-dim", text: `${host.os === "mac" ? "Wi-Fi" : "The network"} is off in the simulated system (Wi-Fi off or Airplane mode). Turn it back on in Settings or Quick Settings and try again.` }),
      h("div", { class: "sa-br-panel-actions" }, btn({ text: "Try again", icon: "refresh", label: "Try again", part: "retry", cls: "sa-btn-primary", onclick: () => load(active) }), btn({ text: "Open Settings", icon: "sliders", label: "Open network settings", part: "open-settings", onclick: () => ctx.openApp("settings", { page: "network" }) })));
    return h("div", { class: "sa-br-panel", "data-part": "refused-panel", role: "alert" }, ico("lock", 36), h("strong", { text: `${hostOf(url)} will not show inside a frame` }),
      h("span", { class: "sa-dim", text: `Some sites tell the browser not to display them in a frame, here because ${active.reason}. That is a rule of that site, not a fault in your app.` }),
      h("div", { class: "sa-br-panel-actions" }, btn({ text: "Open in a new tab", icon: "external", label: "Open in a new tab", part: "open-external-panel", cls: "sa-btn-primary", onclick: () => toNewTab(url) }), btn({ text: "Go home", icon: "home", label: "Go home", part: "go-home", onclick: home })));
  }
  function paintView() {
    for (const n of Array.from(view.children)) if (!(n instanceof HTMLIFrameElement)) n.remove();
    for (const t of tabs) if (t.frame) t.frame.hidden = !(t === active && active.state === "page");
    if (active.state === "start") view.appendChild(startPage());
    else if (active.state === "refused" || active.state === "offline") view.appendChild(panel(active.state));
  }
  function paintChrome() {
    progress.hidden = !active.loading;
    statusBar.textContent = ""; const url = cur();
    if (url === START_URL) statusBar.append(h("span", { class: "sa-grow", text: "Simulated browser" }));
    else statusBar.append(h("span", { class: "sa-grow sa-ellipsis", text: active.loading ? `Loading ${shortUrl(url)}` : shortUrl(url) }),
      h("button", { type: "button", class: "sa-link", "data-part": "page-blank", onclick: () => toNewTab(url) }, "Page blank? Open in a new tab"));
    ctx.setTitle(`${active.title} - Browser`);
  }
  function paintAll() { paintTabs(); paintToolbar(); paintMarks(); paintView(); paintChrome(); paintHist(); }

  // ---- input ----
  urlInput.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); navigate(active, urlInput.value); urlInput.blur(); }
    else if (e.key === "Escape") { urlInput.value = shortUrl(cur()); urlInput.blur(); }
  });
  urlInput.addEventListener("focus", () => { urlInput.value = cur() === START_URL ? "" : cur(); urlInput.select(); });
  urlInput.addEventListener("blur", () => { urlInput.value = shortUrl(cur()); });
  b.root.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
    if (mod && k === "l") { e.preventDefault(); urlInput.focus(); }
    else if (mod && k === "t") { e.preventDefault(); newTab(); }
    else if (mod && k === "w") { e.preventDefault(); closeTab(active); }
    else if (mod && k === "r" || e.key === "F5") { e.preventDefault(); load(active); }
    else if (mod && k === "h") { e.preventDefault(); histOpen = !histOpen; paintHist(); paintToolbar(); }
    else if (e.altKey && e.key === "ArrowLeft") { e.preventDefault(); back(); }
    else if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); forward(); }
    else if (e.key === "Escape" && histOpen) { histOpen = false; paintHist(); paintToolbar(); }
  });
  tabStrip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const i = tabs.indexOf(active); const n = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length]; activate(n);
    (tabStrip.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus();
  });
  b.own(host.on("change", (st) => { if (st.online && active.state === "offline") load(active); else if (!st.online && active.state === "page" && /^https?:/i.test(cur())) { load(active); } }));
  b.own(() => { for (const t of tabs) { clearTimeout(t.timer); t.frame?.remove(); } });

  const first = newTab(START_URL, true); void first;
  const want = typeof args?.url === "string" ? args.url : "";
  if (want) navigate(active, want);
  return () => b.dispose();
}

export const browserApp: SystemApp = {
  id: "browser", name: "Browser", icon: appIcon("globe", "#3b82f6"), width: 980, height: 640, minWidth: 480, minHeight: 320, pinned: true, mount,
};
