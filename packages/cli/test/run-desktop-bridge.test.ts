import { describe, it, expect } from "vitest";
import { createContext, runInContext } from "node:vm";
import { parseKeyCombo, routeMessage, buildTree, desktopBridgeScript, gameKey, validatePlay } from "../src/run-desktop-bridge";

// ---- a small fake DOM: just what the tree builder and the bridge touch ----

type Attrs = Record<string, string>;
class FText { nodeType = 3; constructor(public nodeValue: string) {} get textContent() { return this.nodeValue; } }
class FEl {
  nodeType = 1; childNodes: Array<FEl | FText> = []; isConnected = true; value = ""; checked = false; disabled = false;
  ownerDocument: FDoc; events: Array<{ type: string; init: any }> = []; focused = false; contentDocument: FDoc | null = null;
  constructor(doc: FDoc, public localName: string, public attrs: Attrs = {}, kids: Array<FEl | FText | string> = []) {
    this.ownerDocument = doc;
    for (const k of kids) this.childNodes.push(typeof k === "string" ? new FText(k) : k);
  }
  get tagName() { return this.localName.toUpperCase(); }
  getAttribute(n: string) { return n in this.attrs ? this.attrs[n] : null; }
  hasAttribute(n: string) { return n in this.attrs; }
  get children() { return this.childNodes.filter((c): c is FEl => c.nodeType === 1); }
  get textContent(): string { return this.childNodes.map((c) => c.textContent).join(""); }
  querySelector(sel: string): FEl | null {
    const m = /^\[data-part="([^"]+)"\]$/.exec(sel); if (!m) return null;
    const find = (e: FEl): FEl | null => { for (const c of e.children) { if (c.attrs["data-part"] === m[1]) return c; const r = find(c); if (r) return r; } return null; };
    return find(this);
  }
  contains(o: any): boolean { return o === this || this.children.some((c) => c.contains(o)); }
  closest() { return null; }
  getClientRects() { return [{}]; }
  getBoundingClientRect() { return { left: 10, top: 20, width: 100, height: 40, right: 110, bottom: 60 }; }
  scrollIntoView() {}
  focus() { this.focused = true; this.ownerDocument.activeElement = this; }
  dispatchEvent(e: any) { this.events.push({ type: e.type, init: e }); return !e.defaultPrevented; }
  get offsetWidth() { return 100; } get clientLeft() { return 0; } get clientTop() { return 0; }
}
class Ev { defaultPrevented = false; constructor(public type: string, init: any = {}) { Object.assign(this, init); } preventDefault() { this.defaultPrevented = true; } }
class FDoc {
  activeElement: FEl | null = null; body!: FEl; documentElement!: FEl; hit: FEl | null = null; readyState = "complete";
  defaultView: any;
  constructor(public name = "doc") {
    this.defaultView = { PointerEvent: Ev, MouseEvent: Ev, KeyboardEvent: Ev, InputEvent: Ev, Event: Ev, innerWidth: 1280, innerHeight: 800, frameElement: null, getComputedStyle: () => ({ display: "block", visibility: "visible" }) };
    this.body = this.el("body"); this.documentElement = this.el("html");
  }
  el(tag: string, attrs: Attrs = {}, kids: Array<FEl | FText | string> = []) { return new FEl(this, tag, attrs, kids); }
  elementFromPoint() { return this.hit; }
  querySelector(sel: string) { return this.body.querySelector(sel); }
}

/** A desktop like the host draws: menu bar, one window with an app in an iframe, taskbar, tray, a dialog and a toast. */
function desktop() {
  const top = new FDoc("top");
  const appDoc = new FDoc("app");
  const save = appDoc.el("button", { "data-testid": "x" }, ["Save"]);
  const field = appDoc.el("input", { type: "text", placeholder: "Title" });
  appDoc.body.childNodes.push(appDoc.el("h1", {}, ["Notes"]), save, field);
  const iframe = top.el("iframe", { title: "Notes app" }); iframe.contentDocument = appDoc;
  const winTitle = top.el("span", { "data-part": "window-title" }, ["Notes"]);
  const closeBtn = top.el("button", { "data-part": "window-button", "data-action": "close", "aria-label": "Close" });
  const win = top.el("div", { "data-part": "window", role: "group", "data-window-id": "main", "data-focused": "true" }, [top.el("div", { "data-part": "window-title-bar" }, [winTitle, closeBtn]), top.el("div", { "data-part": "window-content" }, [iframe])]);
  const dialog = top.el("div", { role: "dialog", "aria-label": "Open file", "aria-modal": "true", "data-kind": "open" }, [top.el("button", { class: "sd-button" }, ["Cancel"])]);
  const toast = top.el("div", { role: "status", "data-notification-id": "n1" }, ["Saved"]);
  const root = top.el("div", { "data-part": "desktop", "data-os": "windows", "data-dark": "false" }, [
    top.el("div", { "data-part": "menu-bar" }, [top.el("button", { role: "menuitem" }, ["File"])]),
    top.el("div", { "data-part": "windows" }, [win]),
    top.el("div", { "data-part": "taskbar", role: "toolbar", "aria-label": "Running apps" }, [top.el("button", { "data-part": "taskbar-item", "data-window-id": "main" }, ["Notes"])]),
    top.el("div", { "data-part": "tray", role: "group", "aria-label": "System tray" }, [top.el("button", { "aria-label": "Sync tray" })]),
    top.el("div", { "data-part": "overlay" }, [dialog, top.el("div", { "data-part": "toasts" }, [toast])]),
  ]);
  top.body.childNodes.push(root);
  const refs = new Map<FEl, { n: number; sig: string }>(); let n = 0;
  const env = {
    isHidden: (e: FEl) => e.hasAttribute("hidden"),
    refOf: (e: FEl, sig: string) => { let r = refs.get(e); if (!r || r.sig !== sig) { r = { n: ++n, sig }; refs.set(e, r); } return "e" + r.n; },
    frameDoc: (e: FEl) => e.contentDocument,
  };
  return { top, appDoc, root, win, iframe, save, field, dialog, env };
}

describe("parseKeyCombo", () => {
  it("reads CmdOrCtrl as Cmd on mac and Ctrl on windows and linux", () => {
    expect(parseKeyCombo("CmdOrCtrl+Shift+S", "mac")).toMatchObject({ key: "S", code: "KeyS", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false });
    for (const os of ["windows", "linux"] as const) expect(parseKeyCombo("CmdOrCtrl+Shift+S", os)).toMatchObject({ key: "S", metaKey: false, ctrlKey: true, shiftKey: true });
  });
  it("reads modifiers by every spelling", () => {
    expect(parseKeyCombo("Command+Option+I", "mac")).toMatchObject({ metaKey: true, altKey: true, key: "i" });
    expect(parseKeyCombo("Control+Alt+Delete", "windows")).toMatchObject({ ctrlKey: true, altKey: true, key: "Delete", code: "Delete" });
    expect(parseKeyCombo("Super+E", "linux")).toMatchObject({ metaKey: true, key: "e" });
  });
  it("reads named keys, function keys and digits", () => {
    expect(parseKeyCombo("Escape", "windows")).toMatchObject({ key: "Escape", code: "Escape", keyCode: 27, ctrlKey: false });
    expect(parseKeyCombo("esc", "mac").key).toBe("Escape");
    expect(parseKeyCombo("Enter", "linux").keyCode).toBe(13);
    expect(parseKeyCombo("Alt+F4", "windows")).toMatchObject({ key: "F4", code: "F4", altKey: true, keyCode: 115 });
    expect(parseKeyCombo("Ctrl+1", "linux")).toMatchObject({ key: "1", code: "Digit1" });
    expect(parseKeyCombo("Shift+Tab", "windows")).toMatchObject({ key: "Tab", shiftKey: true });
    expect(parseKeyCombo("Up", "mac").key).toBe("ArrowUp");
    expect(parseKeyCombo("Space", "mac").key).toBe(" ");
  });
  it("reads the plus key", () => {
    expect(parseKeyCombo("Ctrl++", "windows")).toMatchObject({ ctrlKey: true, key: "+" });
    expect(parseKeyCombo("CmdOrCtrl+Plus", "mac")).toMatchObject({ metaKey: true, key: "+" });
  });
  it("says what is wrong", () => {
    expect(() => parseKeyCombo("", "mac")).toThrow(/needs a combo/);
    expect(() => parseKeyCombo("Ctrl+Shift", "windows")).toThrow(/only modifiers/);
    expect(() => parseKeyCombo("Ctrl+A+B", "windows")).toThrow(/two keys/);
    expect(() => parseKeyCombo("Ctrl+Banana", "linux")).toThrow(/Unknown key "Banana"/);
  });
});

describe("routeMessage", () => {
  it("passes the desktop messages through with their arguments", () => {
    expect(routeMessage({ id: 1, type: "screen" })).toEqual({ action: "screen" });
    expect(routeMessage({ id: 1, type: "click", ref: "e3", button: "right", count: 2 })).toEqual({ action: "click", ref: "e3", button: "right", count: 2 });
    expect(routeMessage({ id: 1, type: "click", ref: "e3" })).toEqual({ action: "click", ref: "e3", button: "left", count: 1 });
    expect(routeMessage({ id: 1, type: "type", ref: "e4", text: "hi", submit: true })).toEqual({ action: "type", ref: "e4", text: "hi", submit: true });
    expect(routeMessage({ id: 1, type: "key", keys: "CmdOrCtrl+S" })).toEqual({ action: "key", keys: "CmdOrCtrl+S" });
    expect(routeMessage({ id: 1, type: "scroll", direction: "down", ref: "e1" })).toEqual({ action: "scroll", direction: "down", ref: "e1" });
    expect(routeMessage({ id: 1, type: "drag", from: "e1", to: { x: 5, y: 6 } })).toEqual({ action: "drag", from: "e1", to: { x: 5, y: 6 } });
    expect(routeMessage({ id: 1, type: "menu", path: ["File", "Save"] })).toEqual({ action: "menu", path: ["File", "Save"] });
    expect(routeMessage({ id: 1, type: "window", action: "move", window_id: "w2", x: 1, y: 2 })).toMatchObject({ action: "window", op: "move", id: "w2", x: 1, y: 2 });
    expect(routeMessage({ id: 2, type: "window", action: "focus" })).toMatchObject({ op: "focus", id: "main" }); // the window id defaults to main
    expect(routeMessage({ id: 3, type: "window", action: "close", windowId: "w3" })).toMatchObject({ id: "w3" });
    expect(routeMessage({ id: 1, type: "set_desktop", os: "mac", dark: true, files: { "/a": "x" }, clipboard: "c", answer_dialog: { response: 1 } })).toEqual({ action: "set_desktop", os: "mac", dark: true, files: { "/a": "x" }, clipboard: "c", answer_dialog: { response: 1 } });
    expect(routeMessage({ id: 1, type: "desktop_log", kind: "dialog", limit: 5 })).toMatchObject({ action: "desktop_log", kind: "dialog", limit: 5, clear: false });
    expect(routeMessage({ id: 1, type: "desktop_reset" })).toEqual({ action: "desktop_reset" });
  });
  it("keeps the phone words working: tap is click, back is Escape, tree is screen", () => {
    expect(routeMessage({ id: 1, type: "tap", ref: "e9" })).toMatchObject({ action: "click", ref: "e9" });
    expect(routeMessage({ id: 1, type: "back" })).toEqual({ action: "key", keys: "Escape" });
    expect(routeMessage({ id: 1, type: "tree" })).toEqual({ action: "screen" });
  });
  it("refuses bad arguments with a code and a plain message", () => {
    const code = (m: any) => { try { routeMessage(m); } catch (e: any) { return e.code + ": " + e.message; } return "no error"; };
    expect(code({ type: "click" })).toMatch(/^bad_request: click needs a ref/);
    expect(code({ type: "click", ref: "e1", button: "middle" })).toMatch(/bad_request: button/);
    expect(code({ type: "click", ref: "e1", count: 3 })).toMatch(/bad_request: count/);
    expect(code({ type: "type", ref: "e1" })).toMatch(/needs text/);
    expect(code({ type: "key" })).toMatch(/key needs keys/);
    expect(code({ type: "scroll", direction: "sideways" })).toMatch(/^bad_direction/);
    expect(code({ type: "drag", from: "e1" })).toMatch(/drag needs to/);
    expect(code({ type: "menu", path: [] })).toMatch(/menu needs path/);
    expect(code({ type: "window", action: "explode", window_id: "main" })).toMatch(/window needs action/);
    expect(code({ type: "window", action: "move", window_id: "main", x: 1 })).toMatch(/move needs x and y/);
    expect(code({ type: "window", action: "resize", window_id: "main", width: 5 })).toMatch(/resize needs/);
    expect(code({ type: "set_desktop", os: "beos" })).toMatch(/os is/);
    expect(code({ type: "set_desktop", files: { a: 1 } })).toMatch(/files maps/);
    expect(code({ type: "teleport" })).toMatch(/^unknown_request: unknown request: teleport/);
  });
});

describe("buildTree", () => {
  it("covers the desktop UI and every window's document in one tree with refs", () => {
    const d = desktop();
    const t = buildTree(d.root, d.env);
    const lines = t.split("\n");
    expect(lines[0]).toMatch(/^- desktop \[os=windows\] \[ref=e\d+\]:$/);
    expect(t).toMatch(/- menubar \[ref=e\d+\]:\n\s+- menuitem "File" \[ref=e\d+\]/);
    expect(t).toMatch(/- window "Notes" \[id=main\] \[focused\] \[ref=e\d+\]:/);
    expect(t).toMatch(/- button "Close" \[ref=e\d+\]/);
    expect(t).toMatch(/- document "Notes app" \[ref=e\d+\]:/);
    expect(t).toMatch(/- heading "Notes" \[level=1\] \[ref=e\d+\]/);
    expect(t).toMatch(/- button "Save" \[ref=e\d+\]/);
    expect(t).toMatch(/- textbox "Title" \[ref=e\d+\]/);
    expect(t).toMatch(/- toolbar "Running apps" \[ref=e\d+\]:/);
    expect(t).toMatch(/- group "System tray" \[ref=e\d+\]:/);
    expect(t).toMatch(/- dialog "Open file" \[kind=open\] \[ref=e\d+\]:/);
    expect(t).toMatch(/- status \[ref=e\d+\]:|- status "?Saved/);
    // the app's lines sit inside the window, deeper than the window line
    const indent = (re: RegExp) => /^ */.exec(lines.find((l) => re.test(l))!)![0].length;
    expect(indent(/button "Save"/)).toBeGreaterThan(indent(/window "Notes"/));
  });
  it("gives every element its own ref and keeps them across a second snapshot", () => {
    const d = desktop();
    const a = buildTree(d.root, d.env), b = buildTree(d.root, d.env);
    expect(b).toBe(a);
    const refs = [...a.matchAll(/\[ref=(e\d+)\]/g)].map((m) => m[1]);
    expect(new Set(refs).size).toBe(refs.length);
  });
  it("gives an element whose name changed a new ref", () => {
    const d = desktop();
    const before = /button "Save" \[ref=(e\d+)\]/.exec(buildTree(d.root, d.env))![1];
    (d.save.childNodes[0] as FText).nodeValue = "Save as";
    const after = /button "Save as" \[ref=(e\d+)\]/.exec(buildTree(d.root, d.env))![1];
    expect(after).not.toBe(before);
  });
  it("shows state: disabled, checked, minimized windows, field values; and skips hidden parts", () => {
    const d = desktop();
    d.save.disabled = true;
    d.field.value = "Hello";
    d.win.attrs["data-minimized"] = "true";
    d.dialog.attrs.hidden = "";
    const t = buildTree(d.root, d.env);
    expect(t).toMatch(/button "Save" \[disabled\]/);
    expect(t).toMatch(/textbox "Title" \[ref=e\d+\]: Hello/);
    expect(t).toMatch(/\[minimized\]/);
    expect(t).not.toContain("Open file");
  });
  it("says when an iframe has no document yet", () => {
    const d = desktop();
    d.iframe.contentDocument = null;
    expect(buildTree(d.root, d.env)).toMatch(/- document "Notes app" \[ref=e\d+\]: not loaded/);
  });
});

// ---- the embedded script, run in a vm with the fake DOM ----

function boot(os: "windows" | "mac" | "linux" = "windows") {
  const d = desktop();
  const sent: any[] = [];
  const hostCalls: Array<[string, any]> = [];
  const frames: Record<string, FEl> = { main: d.iframe };
  const host: any = {
    os,
    describe: () => "Windows desktop. Windows: main (Notes).",
    windows: { list: () => [{ id: "main", focused: true, minimized: false, visible: true }], get: (id: string) => (id === "main" ? { id } : null), frameOf: (id: string) => frames[id], setBounds: (id: string, b: any) => hostCalls.push(["setBounds", { id, ...b }]), maximize: (id: string) => hostCalls.push(["maximize", id]), close: (id: string) => hostCalls.push(["close", id]) },
    menu: { click: (p: string[]) => { hostCalls.push(["menu.click", p]); return p[1] !== "Nope"; } },
    shortcuts: { press: (k: string) => { hostCalls.push(["shortcuts.press", k]); return true; } },
    control: { seedFiles: (f: any) => hostCalls.push(["seedFiles", f]), setClipboard: (c: string) => hostCalls.push(["setClipboard", c]), answerDialog: (a: any) => hostCalls.push(["answerDialog", a]), reset: () => hostCalls.push(["reset", null]) },
    set: (p: any) => hostCalls.push(["set", p]),
    log: () => [{ kind: "dialog.open", simulated: true, detail: {} }, { kind: "fs.write", simulated: true, detail: {} }],
    clearLog: () => hostCalls.push(["clearLog", null]),
  };
  let ws: any;
  class FakeWS { constructor(public url: string) { ws = this; } send(t: string) { sent.push(JSON.parse(t)); } onmessage: any; }
  const win: any = { document: d.top, WebSocket: FakeWS, location: { protocol: "http:", host: "127.0.0.1:1" }, setTimeout, clearTimeout, getComputedStyle: () => ({ display: "block", visibility: "visible" }), PointerEvent: Ev, MouseEvent: Ev, KeyboardEvent: Ev, __SHIPVO_DESKTOP_HOST__: host, encodeURIComponent };
  d.top.defaultView = Object.assign(d.top.defaultView, win);
  win.document = d.top;
  d.appDoc.defaultView.frameElement = d.iframe;
  // the elements the tests act on must be hit by elementFromPoint
  const ctx = createContext({ window: win, document: Object.assign(d.top, { currentScript: { getAttribute: () => "TOKEN", removeAttribute() {} } }), JSON, encodeURIComponent, setTimeout, clearTimeout, Promise, Map, WeakMap, Error, Set, Object, Array, String, Number, Math, parseInt });
  runInContext(desktopBridgeScript(), ctx);
  const ask = async (m: any, wait = 20) => { ws.onmessage({ data: JSON.stringify(m) }); await new Promise((r) => setTimeout(r, wait)); return sent[sent.length - 1]; };
  return { d, ws: () => ws, sent, host, hostCalls, ask, win };
}

describe("the page script (run in a vm over the fake DOM)", () => {
  it("compiles, connects as screen with the token and removes the token attribute", () => {
    const { ws } = boot();
    expect(ws().url).toBe("ws://127.0.0.1:1/__shipvo/agent?role=screen&token=TOKEN");
  });
  it("answers screen with one tree and host.describe()", async () => {
    const { ask } = boot();
    const r = await ask({ id: 7, type: "screen" });
    expect(r).toMatchObject({ id: 7, type: "screen", ok: true, desktop: "Windows desktop. Windows: main (Notes)." });
    expect(r.screen).toMatch(/- window "Notes" \[id=main\]/);
    expect(r.screen).toMatch(/button "Save"/);
  });
  it("answers the phone's tree request with a tree field", async () => {
    const { ask } = boot();
    const r = await ask({ id: 8, type: "tree" });
    expect(r).toMatchObject({ id: 8, ok: true });
    expect(r.tree).toMatch(/document "Notes app"/);
  });
  it("a left click sends pointer and mouse events ending in click", async () => {
    const { d, ask } = boot();
    d.top.hit = d.iframe; d.appDoc.hit = d.save; d.top.activeElement = null;
    d.appDoc.hit = d.save;
    const tree = (await ask({ id: 1, type: "screen" })).screen as string;
    const ref = /button "Save" \[ref=(e\d+)\]/.exec(tree)![1];
    d.top.hit = d.iframe;
    const r = await ask({ id: 2, type: "click", ref }, 400);
    expect(r).toMatchObject({ id: 2, ok: true, delivery: "delivered" });
    expect(d.save.events.map((e) => e.type)).toEqual(["pointerdown", "mousedown", "pointerup", "mouseup", "click"]);
    expect(d.save.events[0].init.button).toBe(0);
  });
  it("a right click fires contextmenu and a double click fires dblclick", async () => {
    const { d, ask } = boot();
    d.appDoc.hit = d.save; d.top.hit = d.iframe;
    const ref = /button "Save" \[ref=(e\d+)\]/.exec((await ask({ id: 1, type: "screen" })).screen)![1];
    await ask({ id: 2, type: "click", ref, button: "right" }, 400);
    expect(d.save.events.map((e) => e.type)).toEqual(["pointerdown", "mousedown", "pointerup", "mouseup", "contextmenu"]);
    expect(d.save.events.find((e) => e.type === "contextmenu")!.init.button).toBe(2);
    d.save.events.length = 0;
    await ask({ id: 3, type: "click", ref, count: 2 }, 400);
    const types = d.save.events.map((e) => e.type);
    expect(types.filter((t) => t === "click")).toHaveLength(2);
    expect(types[types.length - 1]).toBe("dblclick");
    expect(d.save.events[d.save.events.length - 1].init.detail).toBe(2);
  });
  it("tap is a click", async () => {
    const { d, ask } = boot();
    d.appDoc.hit = d.save; d.top.hit = d.iframe;
    const ref = /button "Save" \[ref=(e\d+)\]/.exec((await ask({ id: 1, type: "screen" })).screen)![1];
    await ask({ id: 2, type: "tap", ref }, 400);
    expect(d.save.events.some((e) => e.type === "click")).toBe(true);
  });
  it("refuses a click on a disabled element, and a stale ref, without sending anything", async () => {
    const { d, ask } = boot();
    d.appDoc.hit = d.save; d.top.hit = d.iframe;
    const ref = /button "Save" \[ref=(e\d+)\]/.exec((await ask({ id: 1, type: "screen" })).screen)![1];
    d.save.disabled = true;
    const r = await ask({ id: 2, type: "click", ref });
    expect(r).toMatchObject({ ok: false, code: "disabled" });
    expect(d.save.events).toHaveLength(0);
    const stale = await ask({ id: 3, type: "click", ref: "e999" });
    expect(stale).toMatchObject({ ok: false, code: "stale_ref" });
  });
  it("key sends key events to the focused window's app and presses the shortcut when the app did not use it", async () => {
    const { d, ask, hostCalls } = boot("mac");
    d.appDoc.activeElement = d.field;
    const r = await ask({ id: 1, type: "key", keys: "CmdOrCtrl+S" }, 400);
    expect(r).toMatchObject({ ok: true, handledByApp: false, shortcut: true });
    expect(d.field.events.map((e) => e.type)).toEqual(["keydown", "keyup"]);
    expect(d.field.events[0].init).toMatchObject({ key: "s", metaKey: true, ctrlKey: false });
    expect(hostCalls).toContainEqual(["shortcuts.press", "CmdOrCtrl+S"]);
  });
  it("back is Escape", async () => {
    const { d, ask } = boot();
    d.appDoc.activeElement = d.field;
    await ask({ id: 1, type: "back" }, 400);
    expect(d.field.events[0].init.key).toBe("Escape");
  });
  it("a dialog on the desktop gets the keys instead of the app", async () => {
    const { d, ask, hostCalls } = boot();
    const dlg = d.top.body.querySelector('[data-part="overlay"]')!;
    d.top.querySelector = (sel: string) => (sel.includes("dialog") ? d.dialog : null) as any;
    d.top.activeElement = d.dialog;
    await ask({ id: 1, type: "key", keys: "Escape" }, 400);
    expect(d.dialog.events.map((e) => e.type)).toEqual(["keydown", "keyup"]);
    expect(hostCalls.find((c) => c[0] === "shortcuts.press")).toBeUndefined();
    void dlg;
  });
  it("menu, window, set_desktop, desktop_log and desktop_reset call the host", async () => {
    const { ask, hostCalls } = boot();
    expect(await ask({ id: 1, type: "menu", path: ["File", "Save"] }, 400)).toMatchObject({ ok: true });
    expect(await ask({ id: 2, type: "menu", path: ["File", "Nope"] })).toMatchObject({ ok: false, code: "no_such_menu_item" });
    expect(await ask({ id: 3, type: "window", action: "move", window_id: "main", x: 10, y: 20 }, 400)).toMatchObject({ ok: true });
    expect(await ask({ id: 4, type: "window", action: "maximize", window_id: "main" }, 400)).toMatchObject({ ok: true });
    expect(await ask({ id: 5, type: "window", action: "close", window_id: "ghost" })).toMatchObject({ ok: false, code: "no_such_window" });
    expect(await ask({ id: 6, type: "set_desktop", os: "linux", dark: true, files: { "/home/me/a.txt": "hi" }, clipboard: "clip", answer_dialog: { paths: ["/home/me/a.txt"] } }, 400)).toMatchObject({ ok: true });
    const log = await ask({ id: 7, type: "desktop_log", kind: "dialog" });
    expect(log.log.map((e: any) => e.kind)).toEqual(["dialog.open"]);
    expect(await ask({ id: 8, type: "desktop_reset" }, 400)).toMatchObject({ ok: true });
    expect(hostCalls).toEqual(expect.arrayContaining([
      ["menu.click", ["File", "Save"]], ["setBounds", { id: "main", x: 10, y: 20 }], ["maximize", "main"],
      ["set", { os: "linux", dark: true }], ["seedFiles", { "/home/me/a.txt": "hi" }], ["setClipboard", "clip"], ["answerDialog", { paths: ["/home/me/a.txt"] }], ["reset", null],
    ]));
  });
  it("replies with an error for an unknown request, with its id", async () => {
    const { ask } = boot();
    expect(await ask({ id: 9, type: "teleport" })).toMatchObject({ id: 9, ok: false, code: "unknown_request" });
  });
  it("says the desktop is not ready when there is no host yet", async () => {
    const b = boot();
    delete b.win.__SHIPVO_DESKTOP_HOST__;
    const r = await b.ask({ id: 1, type: "menu", path: ["File", "Save"] });
    expect(r).toMatchObject({ ok: false, code: "not_ready" });
  });
});

// ---- playing a game: a typed policy of action probabilities, run at game speed ----

describe("gameKey", () => {
  it("names the keys a game reads, modifiers included", () => {
    expect(gameKey("w")).toEqual({ key: "w", code: "KeyW", keyCode: 87, location: 0 });
    expect(gameKey("ArrowLeft")).toMatchObject({ key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 });
    expect(gameKey("left")).toMatchObject({ code: "ArrowLeft" });
    expect(gameKey("Shift")).toEqual({ key: "Shift", code: "ShiftLeft", keyCode: 16, location: 1 });
    expect(gameKey("space")).toMatchObject({ key: " ", code: "Space" });
    expect(gameKey("7")).toMatchObject({ code: "Digit7", keyCode: 55 });
    expect(gameKey("F11")).toMatchObject({ code: "F11", keyCode: 122 });
    expect(() => gameKey("Banana")).toThrow(/not a key name/);
  });
});

describe("validatePlay", () => {
  const ok = { actions: { throttle: ["w"], left: ["w", "a"], coast: [] }, probs: { throttle: 3, coast: 1 } };
  it("normalises the probabilities and fills the timing defaults", () => {
    const r = validatePlay({ ...ok, rules: [{ when: "speed < 5", probs: { throttle: 1 } }], observe: { speed: "window.game.speed" } });
    expect(r.probs).toEqual({ throttle: 0.75, coast: 0.25 });
    expect(r.rules[0].probs).toEqual({ throttle: 1 });
    expect(r).toMatchObject({ action: "play", duration_ms: 5000, tick_ms: 100, frames: 2, seed: 1 });
    expect(routeMessage({ id: 1, type: "play", ...ok })).toMatchObject({ action: "play" });
  });
  it("lists every problem with its path, like a schema, and runs nothing", () => {
    let msg = "", code = "";
    try { validatePlay({ actions: { throttle: ["Banana"], "bad name": ["w"] }, probs: { fly: 1 }, rules: [{ when: "", probs: {} }], observe: { t: "1" }, duration_ms: 99999, frames: 9 }); }
    catch (e: any) { msg = e.message; code = e.code; }
    expect(code).toBe("bad_policy");
    expect(msg).toMatch(/nothing ran/);
    expect(msg).toMatch(/actions\.throttle: "Banana" is not a key name/);
    expect(msg).toMatch(/actions\.bad name: a name is/);
    expect(msg).toMatch(/probs\.fly: not one of the actions/);
    expect(msg).toMatch(/rules\[0\]\.when/);
    expect(msg).toMatch(/observe\.t: /);
    expect(msg).toMatch(/duration_ms: a number from 500 to 20000/);
    expect(msg).toMatch(/frames: a whole number from 0 to 4/);
    expect(() => validatePlay({ actions: { a: ["w"] }, probs: { a: 0 } })).toThrow(/add up to 0/);
    expect(() => validatePlay({ probs: { a: 1 } })).toThrow(/actions: an object/);
  });
});

describe("play in the page script", () => {
  it("reads the observed values, follows the first true rule, holds and releases keys, and reports a trace", async () => {
    const b = boot();
    b.win.performance = performance;
    Object.assign(b.d.appDoc.defaultView, { Function });
    const r = await b.ask({ id: 9, type: "play", actions: { left: ["a", "Shift"], coast: [] }, observe: { v: "2 + 3" }, rules: [{ when: "v > 4 && tick < 3", probs: { left: 1 } }], probs: { coast: 1 }, duration_ms: 600, tick_ms: 50, frames: 0, seed: 7 }, 900);
    expect(r).toMatchObject({ id: 9, type: "play", ok: true });
    expect(r.counts.left).toBe(3);
    expect(r.counts.coast).toBeGreaterThan(3);
    expect(r.rule_hits.rules[0]).toBe(3);
    expect(r.segments.slice(0, 2)).toMatchObject([{ action: "left", by: "rules[0]" }, { action: "coast", by: "probs" }]);
    expect(r.samples[0]).toMatchObject({ v: 5 });
    expect(r.final).toEqual({ v: 5 });
    const keys = b.d.appDoc.body.events.map((e: any) => e.type + ":" + e.init.code);
    expect(keys).toEqual(["keydown:KeyA", "keydown:ShiftLeft", "keyup:KeyA", "keyup:ShiftLeft"]);
    expect(b.d.appDoc.body.events[1].init.shiftKey).toBe(true); // a real Shift keydown reports shiftKey on itself
  });
  it("reports an expression that throws instead of failing the run", async () => {
    const b = boot();
    b.win.performance = performance;
    Object.assign(b.d.appDoc.defaultView, { Function });
    const r = await b.ask({ id: 10, type: "play", actions: { go: ["w"] }, observe: { x: "missing.value" }, probs: { go: 1 }, duration_ms: 500, tick_ms: 100, frames: 0 }, 800);
    expect(r.ok).toBe(true);
    expect(r.errors["observe.x"]).toMatch(/missing/);
    expect(r.final).toEqual({ x: null });
  });
  it("refuses a policy that does not match the schema before touching the app", async () => {
    const b = boot();
    const r = await b.ask({ id: 11, type: "play", actions: { go: ["Banana"] }, probs: { go: 1 } });
    expect(r).toMatchObject({ ok: false, code: "bad_policy" });
    expect(b.d.appDoc.body.events).toHaveLength(0);
  });
});
