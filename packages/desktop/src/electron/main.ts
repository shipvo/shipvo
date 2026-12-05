// `electron` as the main process sees it. The main host (`../main-host`) runs an app's main file in a Node child process
// with `import ... from "electron"` pointing here. Every call that draws or reads something forwards to the simulated
// desktop page over the relay (see `../main-host/protocol.ts`), keeping Electron's signatures, events and return shapes.
//
// Electron has a few calls that answer at once (`clipboard.readText`, `nativeTheme.shouldUseDarkColors`,
// `screen.getPrimaryDisplay`, `globalShortcut.register`). The page sends a snapshot when it connects and reports changes,
// so these read a local copy. Node side only.
import { EventEmitter } from "node:events";
import path from "node:path";
import { APP_URL_PREFIX } from "../main-host/protocol.ts";
import { assertCloneable, decode, encode } from "./clone.ts";
import type { MainConnection, Msg, PageSnapshot } from "../main-host/protocol.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export type MainConfig = {
  os: "windows" | "mac" | "linux";
  projectDir: string;
  /** What `app.getPath("userData")` returns: the only place the app may write. */
  userData: string;
  appName: string;
  appVersion: string;
};

// ---- connection state ----

let cfg: MainConfig = { os: "linux", projectDir: process.cwd(), userData: path.join(process.cwd(), ".shipvo", "userData"), appName: "app", appVersion: "0.0.0" };
let conn: MainConnection | null = null;
let pageUp = false;
let seenPage = false;
let outbox: Msg[] = [];
let nextReq = 1;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
let exitFn: (code: number) => void = (code) => process.exit(code);
let snapshot: PageSnapshot = { os: "linux", platform: "linux", dark: false, locale: "en-US", screen: { width: 1280, height: 800 }, clipboard: "" };

function post(msg: Msg): void {
  if (conn && pageUp) conn.send(msg); else outbox.push(msg);
}
function request(method: string, params: Record<string, unknown> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const id = nextReq++;
    pending.set(id, { resolve, reject });
    post({ t: "req", id, method, params });
  });
}
function log(kind: string, detail: Record<string, unknown> = {}): void { post({ t: "log", kind, detail }); }
function errorText(err: unknown): string { return err instanceof Error ? `${err.name}: ${err.message}` : String(err); }

/** Joins this module to the relay. `start()` is called once the app's main file has run. */
export function connectMain(connection: MainConnection, config: MainConfig, opts: { exit?: (code: number) => void } = {}): void {
  resetMain();
  cfg = config; conn = connection;
  if (opts.exit) exitFn = opts.exit;
  snapshot = { ...snapshot, os: config.os, platform: ({ windows: "win32", mac: "darwin", linux: "linux" } as const)[config.os] };
  connection.onMessage((m) => { try { onMessage(m); } catch (err) { console.error("[shipvo] main stand-in could not handle a message:", err); } });
  connection.send({ t: "main.hello", reply: false });
}

/** The same, for a connection that carries JSON text: messages are encoded for structured-clone fidelity (see clone.ts). */
export function connectMainText(
  text: { send(t: string): void; onMessage(cb: (t: string) => void): void; sendSync?(id: number, t: string): string | null },
  config: MainConfig, opts: { exit?: (code: number) => void } = {},
): void {
  const connection: MainConnection = {
    send: (m) => text.send(JSON.stringify(encode(m))),
    onMessage: (cb) => text.onMessage((t) => cb(decode(JSON.parse(t)) as Msg)),
  };
  if (text.sendSync) {
    connection.sendSync = (m) => { const t = text.sendSync!(m.id as number, JSON.stringify(encode(m))); return t == null ? null : (decode(JSON.parse(t)) as Msg); };
  }
  connectMain(connection, config, opts);
}

/** Like `request`, but blocks this thread until the page answers (for `dialog.show*Sync`). */
function requestSync(method: string, params: Record<string, unknown> = {}): any {
  if (!conn?.sendSync) throw new Error(`${method} must wait for the simulated desktop, and this connection cannot block. Use the async version.`);
  if (!pageUp) throw new Error(`${method}: the simulated desktop is not connected yet.`);
  const id = nextReq++;
  const res = conn.sendSync({ t: "req", id, method, params });
  if (!res) throw new Error(`${method}: the simulated desktop did not answer.`);
  if (!res.ok) throw new Error(String(res.error));
  return res.result;
}

/** Marks the app ready: `app.whenReady()` resolves and `ready` is emitted. */
export function startMain(): void { app._ready(); }

/** Forgets every window, menu and listener. Tests use it; `connectMain` calls it. */
export function resetMain(): void {
  conn = null; pageUp = false; seenPage = false; outbox = []; nextReq = 1;
  pending.clear(); // calls still waiting are dropped
  windows.clear(); windowByHostId.clear(); clickable.clear(); trays.clear(); notifications.clear(); shortcuts.clear();
  ipcMain.removeAllListeners(); handlers.clear();
  app.removeAllListeners(); app._reset();
  earlyIpc.length = 0; nextWindowId = 1; appMenu = null; appMenuTouched = false; cursor = { x: 0, y: 0 }; exitFn = (code) => process.exit(code);
}

// ---- incoming messages ----

function onMessage(m: Msg): void {
  switch (m.t) {
    case "page.hello": {
      snapshot = { ...snapshot, ...(m.snapshot as Partial<PageSnapshot> | undefined) };
      if (m.snapshot && snapshot.platform) (globalThis as Any).__SHIPVO_PLATFORM__ = snapshot.platform;
      const again = seenPage && m.initial === true;
      pageUp = true; seenPage = true;
      if (m.initial !== false) conn!.send({ t: "main.hello", reply: true });
      if (again) resync();
      const queued = outbox; outbox = [];
      for (const q of queued) conn!.send(q);
      return;
    }
    case "res": {
      const p = pending.get(m.id as number);
      if (!p) return;
      pending.delete(m.id as number);
      if (m.ok) p.resolve(m.result); else p.reject(new Error(String(m.error)));
      return;
    }
    case "close.request": {
      const w = windowByHostId.get(String(m.windowId));
      post({ t: "close.reply", id: m.id, allow: w ? w._requestClose() : true });
      return;
    }
    case "evt": return onEvent(String(m.name), (m.data ?? {}) as Any);
    case "ipc.send": case "ipc.invoke":
      // A window can ask before the app has set up its handlers (Electron has no window yet at that point): wait for ready.
      if (!app.isReady()) { earlyIpc.push(m); return; }
      if (m.t === "ipc.send") return onIpcSend(m as Any);
      return void onIpcInvoke(m as Any);
    default: return;
  }
}

function onEvent(name: string, data: Any): void {
  switch (name) {
    case "window": return onWindowEvent(data);
    case "window.loaded": { const w = windowByHostId.get(data.id); if (w) w._loaded(); return; }
    case "menu.click": return onMenuClick(data);
    case "notification.click": { const n = notifications.get(data.id); n?.emit("click", {}); return; }
    case "notification.close": { const n = notifications.get(data.id); n?.emit("close", {}); notifications.delete(data.id); return; }
    case "shortcut": { shortcuts.get(data.accelerator)?.(); return; }
    case "theme": { snapshot.dark = !!data.dark; nativeTheme.emit("updated"); return; }
    case "os": { snapshot.os = String(data.os); snapshot.platform = String(data.platform); (globalThis as Any).__SHIPVO_PLATFORM__ = snapshot.platform; return; }
    case "pointer": { cursor = { x: Number(data.x) || 0, y: Number(data.y) || 0 }; return; }
    case "tray.event": { trays.get(data.id)?.emit(data.name, { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false }, data.bounds ?? { x: 0, y: 0, width: 24, height: 24 }); return; }
    case "app.event": { app.emit(data.name, {}, ...(data.args ?? [])); return; }
    case "clipboard": { snapshot.clipboard = String(data.text ?? ""); return; }
    default: return;
  }
}

// ---- ipcMain ----

type IpcEvent = { sender: WebContents; senderFrame: object; processId: number; frameId: number; reply(channel: string, ...args: unknown[]): void; returnValue?: unknown };
const earlyIpc: Msg[] = [];
const handlers = new Map<string, (event: IpcEvent, ...args: any[]) => any>();

function eventFor(windowId: string): IpcEvent {
  const win = windowByHostId.get(windowId);
  const sender = win?.webContents ?? new WebContents(null);
  return { sender, senderFrame: {}, processId: 0, frameId: 0, reply: (channel, ...args) => sender.send(channel, ...args) };
}

function onIpcSend(m: { windowId: string; channel: string; args: unknown[] }): void {
  if (!ipcMain.listenerCount(m.channel)) {
    log("ipc.unhandled", { channel: m.channel, windowId: m.windowId, reason: "no ipcMain.on listener" });
    return;
  }
  ipcMain.emit(m.channel, eventFor(m.windowId), ...(m.args ?? []));
}

async function onIpcInvoke(m: { id: number; windowId: string; channel: string; args: unknown[] }): Promise<void> {
  const handler = handlers.get(m.channel);
  if (!handler) {
    log("ipc.unhandled", { channel: m.channel, windowId: m.windowId, reason: "no ipcMain.handle handler" });
    post({ t: "ipc.result", id: m.id, ok: false, error: `Error: No handler registered for '${m.channel}'` });
    return;
  }
  try {
    const result = await handler(eventFor(m.windowId), ...(m.args ?? []));
    try { assertCloneable([result]); } catch (err) { post({ t: "ipc.result", id: m.id, ok: false, error: errorText(err) }); return; }
    post({ t: "ipc.result", id: m.id, ok: true, result });
  } catch (err) {
    post({ t: "ipc.result", id: m.id, ok: false, error: errorText(err) });
  }
}

class IpcMain extends EventEmitter {
  handle(channel: string, listener: (event: IpcEvent, ...args: any[]) => any): void {
    if (handlers.has(channel)) throw new Error(`Attempted to register a second handler for '${channel}'`);
    handlers.set(channel, listener);
  }
  handleOnce(channel: string, listener: (event: IpcEvent, ...args: any[]) => any): void {
    this.handle(channel, async (event, ...args) => { handlers.delete(channel); return listener(event, ...args); });
  }
  removeHandler(channel: string): void { handlers.delete(channel); }
}
export const ipcMain = new IpcMain();

// ---- BrowserWindow ----

type Bounds = { x: number; y: number; width: number; height: number };
const windows = new Map<number, BrowserWindow>();
const windowByHostId = new Map<string, BrowserWindow>();
let nextWindowId = 1;
let appMenu: Menu | null = null;
let appMenuTouched = false;
let cursor = { x: 0, y: 0 };

/** Where the app's own build lives for a url or file the main process loads. */
function appFileRest(file: string): string {
  const p = file.replace(/\\/g, "/");
  const cut = /\/(?:dist|build|out|www|public)\/(.*)$/.exec(p);
  const rest = cut ? cut[1] : p.slice(p.lastIndexOf("/") + 1);
  return rest === "index.html" ? "" : rest;
}
export function mapUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.protocol === "file:") return APP_URL_PREFIX + appFileRest(decodeURIComponent(u.pathname)) + u.search + u.hash;
    const local = ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(u.hostname);
    if ((u.protocol === "http:" || u.protocol === "https:") && local) {
      const route = u.pathname.replace(/^\//, "");
      return APP_URL_PREFIX + (route === "index.html" ? "" : route) + u.search + u.hash;
    }
  } catch { /* not a url: leave it alone */ }
  return url;
}

let cssKeys = 0;
class WebContents extends EventEmitter {
  id: number;
  hostWindow: BrowserWindow | null;
  constructor(win: BrowserWindow | null) { super(); this.hostWindow = win; this.id = win ? win.id : 0; }
  send(channel: string, ...args: unknown[]): void {
    if (!this.hostWindow || this.hostWindow.isDestroyed()) return;
    assertCloneable(args);
    post({ t: "ipc.to", windowId: this.hostWindow._hostId, channel, args });
  }
  sendToFrame(_frame: unknown, channel: string, ...args: unknown[]): void { this.send(channel, ...args); }
  postMessage(channel: string, message: unknown): void { this.send(channel, message); }
  getURL(): string { return this.hostWindow?._url ?? ""; }
  getTitle(): string { return this.hostWindow?.getTitle() ?? ""; }
  loadURL(url: string): Promise<void> { return this.hostWindow ? this.hostWindow.loadURL(url) : Promise.resolve(); }
  reload(): void { this.hostWindow?.reload(); }
  isDestroyed(): boolean { return !this.hostWindow || this.hostWindow.isDestroyed(); }
  isLoading(): boolean { return this.hostWindow?._loading ?? false; }
  executeJavaScript(code: string): Promise<any> { return this.hostWindow ? this.hostWindow._call("exec", code) : Promise.resolve(undefined); }
  openDevTools(): void { /* the simulator has no dev tools */ }
  closeDevTools(): void {}
  isDevToolsOpened(): boolean { return false; }
  setWindowOpenHandler(handler: (details: { url: string }) => { action: "allow" | "deny" }): void { this.windowOpenHandler = handler; }
  windowOpenHandler: ((details: { url: string }) => { action: "allow" | "deny" }) | null = null;
  private _zoom = 1;
  setZoomFactor(f: number): void { this._zoom = f; void this.hostWindow?._call("exec", `document.documentElement.style.zoom = ${JSON.stringify(String(f))}`); }
  getZoomFactor(): number { return this._zoom; }
  insertCSS(css: string): Promise<string> {
    const key = "shipvo-css-" + (++cssKeys);
    return (this.hostWindow ? this.hostWindow._call("exec", `(() => { const s = document.createElement("style"); s.setAttribute("data-key", ${JSON.stringify(key)}); s.textContent = ${JSON.stringify(css)}; document.head.appendChild(s); })()`) : Promise.resolve()).then(() => key);
  }
  removeInsertedCSS(key: string): Promise<void> { return (this.hostWindow?._call("exec", `document.querySelector('style[data-key=${JSON.stringify(key)}]')?.remove()`) ?? Promise.resolve()).then(() => undefined); }
  get session() { return session.defaultSession; }
}

type BrowserWindowOptions = {
  width?: number; height?: number; x?: number; y?: number; minWidth?: number; minHeight?: number;
  resizable?: boolean; frame?: boolean; title?: string; show?: boolean; modal?: boolean; parent?: BrowserWindow;
  fullscreen?: boolean; webPreferences?: Record<string, unknown>; [key: string]: unknown;
};

export class BrowserWindow extends EventEmitter {
  readonly id: number;
  readonly webContents: WebContents;
  _hostId: string;
  _url = "";
  _loading = false;
  _closeEmitted = false;
  _bounds: Bounds;
  private _title: string;
  private _state = { visible: true, focused: false, minimized: false, maximized: false, fullscreen: false };
  private _destroyed = false;
  private _resizable: boolean;
  private _parent: BrowserWindow | null;
  private _options: BrowserWindowOptions;
  private _created: Promise<unknown>;
  private _loadWaiters: Array<() => void> = [];

  constructor(options: BrowserWindowOptions = {}) {
    super();
    this._options = options;
    this.id = nextWindowId++;
    this._hostId = windowByHostId.has("main") ? `win${this.id}` : "main";
    this.webContents = new WebContents(this);
    this._title = options.title ?? cfg.appName;
    this._resizable = options.resizable !== false;
    this._parent = options.parent ?? null;
    const width = options.width ?? 800, height = options.height ?? 600;
    this._bounds = { x: options.x ?? Math.max(0, Math.round((snapshot.screen.width - width) / 2)), y: options.y ?? Math.max(0, Math.round((snapshot.screen.height - height) / 2)), width, height };
    this._state.visible = options.show !== false;
    this._state.fullscreen = options.fullscreen === true;
    windows.set(this.id, this);
    windowByHostId.set(this._hostId, this);
    this._created = this._sendCreate();
    this._created.catch((err) => console.error(`[shipvo] could not create window ${this._hostId}:`, err));
  }

  private _sendCreate(): Promise<unknown> {
    const o = this._options;
    const hostOptions: Record<string, unknown> = {
      title: this._title, width: this._bounds.width, height: this._bounds.height,
      resizable: this._resizable, frameless: o.frame === false, modal: o.modal === true, show: o.show !== false,
    };
    if (o.x !== undefined) hostOptions.x = o.x;
    if (o.y !== undefined) hostOptions.y = o.y;
    if (o.minWidth !== undefined) hostOptions.minWidth = o.minWidth;
    if (o.minHeight !== undefined) hostOptions.minHeight = o.minHeight;
    if (this._parent) hostOptions.parent = this._parent._hostId;
    return request("win.create", { id: this._hostId, options: hostOptions }).then((info) => { this._apply(info); return info; });
  }

  /** Called when the page forgets its windows (it was reloaded): makes this one again. */
  _recreate(): void { if (!this._destroyed) void this._sendCreate().then(() => { if (this._url) void this._call("load", this._url); }); }

  _apply(info: Any): void {
    if (!info) return;
    this._bounds = { x: info.x, y: info.y, width: info.width, height: info.height };
    this._title = info.title ?? this._title;
    this._state = { visible: !!info.visible, focused: !!info.focused, minimized: !!info.minimized, maximized: !!info.maximized, fullscreen: !!info.fullscreen };
    if (info.url !== undefined) this._url = info.url;
  }

  _call(fn: string, ...args: unknown[]): Promise<any> {
    return this._created.then(() => request("win.call", { id: this._hostId, fn, args }));
  }
  _loaded(): void {
    this._loading = false;
    this.webContents.emit("dom-ready");
    this.webContents.emit("did-finish-load");
    this.webContents.emit("did-navigate", {}, this._url);
    if (!this._readyShown) { this._readyShown = true; this.emit("ready-to-show"); }
    const waiters = this._loadWaiters; this._loadWaiters = [];
    for (const w of waiters) w();
  }
  private _readyShown = false;

  _destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    windows.delete(this.id);
    if (windowByHostId.get(this._hostId) === this) windowByHostId.delete(this._hostId);
    this.webContents.emit("destroyed");
    this.emit("closed");
    if (app._isQuitting()) { if (!windows.size) app._finishQuit(); return; } // quitting does not emit window-all-closed
    if (!windows.size) {
      if (app.listenerCount("window-all-closed")) app.emit("window-all-closed");
      else app.quit();
    }
  }
  /** Takes in a host `window` event. */
  _onHost(action: string, info: Any): void {
    const before = { ...this._state };
    if (action !== "close") this._apply(info);
    switch (action) {
      case "close":
        if (!this._closeEmitted) this.emit("close", { defaultPrevented: false, preventDefault() {} }); // closed some other way: nothing to veto
        this._destroy(); break;
      case "focus": this.emit("focus"); break;
      case "blur": this.emit("blur"); break;
      case "minimize": this.emit("minimize"); break;
      case "maximize": this.emit("maximize"); break;
      case "restore": if (before.minimized) this.emit("restore"); if (before.maximized && !this._state.maximized) this.emit("unmaximize"); break;
      case "move": this.emit("move"); this.emit("moved"); break;
      case "resize": this.emit("resize"); this.emit("resized"); break;
      case "show": this.emit("show"); break;
      case "hide": this.emit("hide"); break;
      case "fullscreen": this.emit(this._state.fullscreen ? "enter-full-screen" : "leave-full-screen"); break;
      case "title": this.emit("page-title-updated", {}, this._title); break;
      default: break;
    }
  }

  loadURL(url: string, _options?: unknown): Promise<void> {
    const mapped = mapUrl(url);
    this._url = mapped;
    this._loading = true;
    return this._call("load", mapped).then(() => undefined);
  }
  loadFile(filePath: string, options: { query?: Record<string, string>; search?: string; hash?: string } = {}): Promise<void> {
    const search = options.search ?? (options.query ? "?" + new URLSearchParams(options.query).toString() : "");
    const hash = options.hash ? "#" + options.hash.replace(/^#/, "") : "";
    return this.loadURL("file:///" + filePath.replace(/\\/g, "/").replace(/^\//, "") + (search ? (search.startsWith("?") ? search : "?" + search) : "") + hash);
  }
  reload(): void { void this._call("reload"); }

  show(): void { this._state.visible = true; void this._call("show"); }
  showInactive(): void { this.show(); }
  hide(): void { this._state.visible = false; void this._call("hide"); }
  /** Emits `close`; returns false when a handler called `event.preventDefault()`. */
  _requestClose(): boolean {
    if (this._destroyed) return true;
    const ev = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    this._closeEmitted = true;
    this.emit("close", ev);
    if (ev.defaultPrevented) this._closeEmitted = false;
    return !ev.defaultPrevented;
  }
  close(): void {
    if (this._destroyed) return;
    if (this._requestClose()) void this._call("destroy");
  }
  destroy(): void { if (!this._destroyed) { this._closeEmitted = true; void this._call("destroy"); } }
  focus(): void { void this._call("focus"); }
  blur(): void {}
  isFocused(): boolean { return this._state.focused; }
  isVisible(): boolean { return this._state.visible && !this._state.minimized; }
  isDestroyed(): boolean { return this._destroyed; }
  minimize(): void { this._state.minimized = true; void this._call("minimize"); }
  isMinimized(): boolean { return this._state.minimized; }
  maximize(): void { this._state.maximized = true; void this._call("maximize"); }
  unmaximize(): void { this._state.maximized = false; void this._call("restore"); }
  isMaximized(): boolean { return this._state.maximized; }
  restore(): void { this._state.minimized = false; this._state.maximized = false; void this._call("restore"); }
  setFullScreen(flag: boolean): void { this._state.fullscreen = flag; void this._call("setFullScreen", flag); }
  isFullScreen(): boolean { return this._state.fullscreen; }
  setTitle(title: string): void { this._title = title; void this._call("setTitle", title); }
  getTitle(): string { return this._title; }
  setBounds(bounds: Partial<Bounds>, _animate?: boolean): void { this._bounds = { ...this._bounds, ...bounds }; void this._call("setBounds", bounds); }
  getBounds(): Bounds { return { ...this._bounds }; }
  getContentBounds(): Bounds { return { ...this._bounds }; }
  setSize(width: number, height: number): void { this.setBounds({ width, height }); }
  getSize(): [number, number] { return [this._bounds.width, this._bounds.height]; }
  getContentSize(): [number, number] { return this.getSize(); }
  setPosition(x: number, y: number): void { this.setBounds({ x, y }); }
  getPosition(): [number, number] { return [this._bounds.x, this._bounds.y]; }
  setMinimumSize(): void {}
  setMaximumSize(): void {}
  center(): void {
    this.setBounds({ x: Math.max(0, Math.round((snapshot.screen.width - this._bounds.width) / 2)), y: Math.max(0, Math.round((snapshot.screen.height - this._bounds.height) / 2)) });
  }
  setResizable(flag: boolean): void { this._resizable = flag; }
  isResizable(): boolean { return this._resizable; }
  setMenu(menu: Menu | null): void { void this._call("setMenu", menu ? menuToWire(menu) : null); }
  removeMenu(): void { this.setMenu(null); }
  setMenuBarVisibility(): void {}
  setAutoHideMenuBar(): void {}
  setAlwaysOnTop(): void {}
  isAlwaysOnTop(): boolean { return false; }
  setBackgroundColor(): void {}
  setProgressBar(): void {}
  setIcon(): void {}
  setOverlayIcon(): void {}
  flashFrame(): void {}
  getParentWindow(): BrowserWindow | null { return this._parent; }
  getChildWindows(): BrowserWindow[] { return [...windows.values()].filter((w) => w._parent === this); }
  isModal(): boolean { return this._options.modal === true; }
  setSkipTaskbar(): void {}
  capturePage(): Promise<unknown> { return Promise.resolve(null); }

  static getAllWindows(): BrowserWindow[] { return [...windows.values()]; }
  static getFocusedWindow(): BrowserWindow | null { return [...windows.values()].find((w) => w._state.focused) ?? null; }
  static fromId(id: number): BrowserWindow | null { return windows.get(id) ?? null; }
  static fromWebContents(wc: WebContents): BrowserWindow | null { return wc.hostWindow; }
}

function onWindowEvent(e: { action: string; id: string; info: Any }): void {
  windowByHostId.get(e.id)?._onHost(e.action, e.info);
}

/** The page was reloaded and lost its windows and menus: send them again. */
function resync(): void {
  for (const w of windows.values()) w._recreate();
  if (appMenu) void request("menu.setApplication", { template: menuToWire(appMenu) });
}

// ---- Menu and MenuItem ----

const clickable = new Map<string, MenuItem>();
let itemSeq = 0;

type MenuItemOptions = {
  id?: string; label?: string; sublabel?: string; type?: "normal" | "separator" | "submenu" | "checkbox" | "radio"; role?: string;
  accelerator?: string; enabled?: boolean; visible?: boolean; checked?: boolean; submenu?: MenuItemOptions[] | Menu | MenuItem[];
  click?: (item: MenuItem, window: BrowserWindow | null, event: object) => void; [key: string]: unknown;
};

export class MenuItem {
  id?: string; label: string; sublabel: string; type: string; role?: string; accelerator?: string;
  enabled: boolean; visible: boolean; checked: boolean; submenu?: Menu;
  click?: (item: MenuItem, window: BrowserWindow | null, event: object) => void;
  _cid: string;
  constructor(options: MenuItemOptions = {}) {
    this._cid = `m${++itemSeq}`;
    this.id = options.id; this.label = options.label ?? ""; this.sublabel = options.sublabel ?? "";
    this.role = options.role; this.accelerator = options.accelerator;
    this.enabled = options.enabled !== false; this.visible = options.visible !== false; this.checked = options.checked === true;
    this.click = options.click;
    const sub = options.submenu;
    if (sub) this.submenu = sub instanceof Menu ? sub : Menu.buildFromTemplate(sub as MenuItemOptions[]);
    this.type = options.type ?? (this.submenu ? "submenu" : "normal");
  }
}

export class Menu extends EventEmitter {
  items: MenuItem[] = [];
  static buildFromTemplate(template: Array<MenuItemOptions | MenuItem>): Menu {
    const menu = new Menu();
    for (const t of template) menu.append(t instanceof MenuItem ? t : new MenuItem(t));
    return menu;
  }
  static setApplicationMenu(menu: Menu | null): void {
    appMenu = menu; appMenuTouched = true;
    void request("menu.setApplication", { template: menu ? menuToWire(menu) : null });
  }
  static getApplicationMenu(): Menu | null { if (!appMenuTouched && !appMenu) appMenu = defaultMenu(); return appMenu; }
  static sendActionToFirstResponder(): void {}
  append(item: MenuItem): void { this.items.push(item); }
  insert(pos: number, item: MenuItem): void { this.items.splice(pos, 0, item); }
  getMenuItemById(id: string): MenuItem | null {
    const find = (items: MenuItem[]): MenuItem | null => {
      for (const i of items) { if (i.id === id) return i; const f = i.submenu ? find(i.submenu.items) : null; if (f) return f; }
      return null;
    };
    return find(this.items);
  }
  popup(options: { window?: BrowserWindow; x?: number; y?: number; callback?: () => void } = {}): void {
    void request("menu.popup", { template: menuToWire(this), x: options.x, y: options.y, windowId: options.window?._hostId }).then(() => options.callback?.(), () => options.callback?.());
  }
  closePopup(): void {}
}

/** What Electron shows when the app never sets a menu. */
function defaultMenu(): Menu {
  const name = app.getName();
  const mac = cfg.os === "mac";
  const template: MenuItemOptions[] = [];
  if (mac) {
    template.push({ label: name, submenu: [
      { role: "about", label: `About ${name}` }, { type: "separator" },
      { role: "services", label: "Services" }, { type: "separator" },
      { role: "hide", label: `Hide ${name}`, accelerator: "Command+H" },
      { role: "hideOthers", label: "Hide Others", accelerator: "Command+Alt+H" },
      { role: "unhide", label: "Show All" }, { type: "separator" },
      { role: "quit", label: `Quit ${name}`, accelerator: "Command+Q" },
    ] });
  }
  template.push({ label: "File", submenu: [mac ? { role: "close" } : { role: "quit" }] });
  template.push({ role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" });
  return Menu.buildFromTemplate(template);
}

function menuToWire(menu: Menu): Any[] {
  return menu.items.map((item) => {
    const w: Any = { type: item.type };
    if (item.id) w.id = item.id;
    if (item.label) w.label = item.label;
    if (item.role) w.role = item.role;
    if (item.accelerator) w.accelerator = item.accelerator;
    w.enabled = item.enabled; w.visible = item.visible;
    if (item.type === "checkbox" || item.type === "radio") w.checked = item.checked;
    if (item.submenu) w.submenu = menuToWire(item.submenu);
    if (typeof item.click === "function" || item.role === "quit") { w.clickId = item._cid; clickable.set(item._cid, item); }
    return w;
  });
}

function onMenuClick(data: { clickId: string; checked?: boolean }): void {
  const item = clickable.get(data.clickId);
  if (!item) return;
  if (item.type === "checkbox") item.checked = data.checked ?? !item.checked;
  else if (item.type === "radio") item.checked = true;
  if (typeof item.click === "function") item.click(item, BrowserWindow.getFocusedWindow(), { triggeredByAccelerator: false });
  else if (item.role === "quit") app.quit();
}

// ---- dialog ----

const split = (a: Any, b: Any): [BrowserWindow | undefined, Any] => (b === undefined ? [undefined, a] : [a, b]);
const openParams = (win: BrowserWindow | undefined, o: Any) => ({ title: o?.title, defaultPath: o?.defaultPath, filters: o?.filters, properties: o?.properties ?? ["openFile"], buttonLabel: o?.buttonLabel, windowId: win?._hostId });
const saveParams = (win: BrowserWindow | undefined, o: Any) => ({ title: o?.title, defaultPath: o?.defaultPath, filters: o?.filters, windowId: win?._hostId });
const messageParams = (win: BrowserWindow | undefined, o: Any) => ({
  type: o?.type, title: o?.title, message: o?.message ?? "", detail: o?.detail, buttons: o?.buttons,
  defaultId: o?.defaultId, cancelId: o?.cancelId, checkboxLabel: o?.checkboxLabel, windowId: win?._hostId,
});

export const dialog = {
  async showOpenDialog(a: Any, b?: Any): Promise<{ canceled: boolean; filePaths: string[]; bookmarks?: string[] }> {
    const [win, o] = split(a, b);
    const paths: string[] | null = await request("dialog.open", openParams(win, o));
    return { canceled: paths === null || paths === undefined, filePaths: paths ?? [] };
  },
  async showSaveDialog(a: Any, b?: Any): Promise<{ canceled: boolean; filePath: string }> {
    const [win, o] = split(a, b);
    const filePath: string | null = await request("dialog.save", saveParams(win, o));
    return { canceled: !filePath, filePath: filePath ?? "" };
  },
  async showMessageBox(a: Any, b?: Any): Promise<{ response: number; checkboxChecked: boolean }> {
    const [win, o] = split(a, b);
    const r = await request("dialog.message", messageParams(win, o));
    return { response: r.response, checkboxChecked: !!r.checked };
  },
  showErrorBox(title: string, content: string): void {
    void request("dialog.message", { type: "error", title, message: title, detail: content, buttons: ["OK"] }).catch(() => undefined);
  },
  /** Blocks the main process until the dialog is answered. Returns the paths, or undefined when cancelled. */
  showOpenDialogSync(a: Any, b?: Any): string[] | undefined {
    const [win, o] = split(a, b);
    const paths: string[] | null = requestSync("dialog.open", openParams(win, o));
    return paths ?? undefined;
  },
  showSaveDialogSync(a: Any, b?: Any): string | undefined {
    const [win, o] = split(a, b);
    return requestSync("dialog.save", saveParams(win, o)) || undefined;
  },
  showMessageBoxSync(a: Any, b?: Any): number {
    const [win, o] = split(a, b);
    return requestSync("dialog.message", messageParams(win, o)).response;
  },
};

// ---- tray, notification ----

const trays = new Map<string, Tray>();
let trayCount = 0;

export class Tray extends EventEmitter {
  private _id: string;
  private _tooltip = "";
  private _title = "";
  private _menu: Menu | null = null;
  private _destroyed = false;
  private _made: Promise<unknown>;
  constructor(_image?: unknown, _guid?: string) {
    super();
    this._id = `tray${++trayCount}`;
    trays.set(this._id, this);
    this._made = request("tray.create", { id: this._id, tooltip: "", title: "" });
    this._made.catch((e) => console.error("[shipvo] could not create tray item:", e));
  }
  private _update(): void { void this._made.then(() => request("tray.update", { id: this._id, tooltip: this._tooltip, title: this._title, menu: this._menu ? menuToWire(this._menu) : [] })); }
  setToolTip(tooltip: string): void { this._tooltip = tooltip; this._update(); }
  setTitle(title: string): void { this._title = title; this._update(); }
  getTitle(): string { return this._title; }
  setContextMenu(menu: Menu | null): void { this._menu = menu; this._update(); }
  setImage(): void {}
  setPressedImage(): void {}
  displayBalloon(): void {}
  popUpContextMenu(): void { void this._made.then(() => request("tray.popup", { id: this._id })); }
  closeContextMenu(): void {}
  getBounds() { return { x: 0, y: 0, width: 24, height: 24 }; }
  getGUID(): string | null { return null; }
  isDestroyed(): boolean { return this._destroyed; }
  destroy(): void { if (this._destroyed) return; this._destroyed = true; trays.delete(this._id); void this._made.then(() => request("tray.remove", { id: this._id })); }
}

const notifications = new Map<string, Notification>();
export class Notification extends EventEmitter {
  title: string; body: string; silent: boolean;
  private _id: string | null = null;
  private _extra: Record<string, unknown>;
  constructor(options: { title?: string; body?: string; silent?: boolean; [key: string]: unknown } = {}) {
    super();
    this._extra = { subtitle: options.subtitle, urgency: options.urgency, timeoutType: options.timeoutType, actions: options.actions, hasReply: options.hasReply };
    this.title = options.title ?? ""; this.body = options.body ?? ""; this.silent = options.silent === true;
  }
  static isSupported(): boolean { return true; }
  show(): void {
    void request("notification.show", { title: this.title, body: this.body, silent: this.silent, ...this._extra }).then((id: string) => {
      this._id = id; notifications.set(id, this); this.emit("show", {});
    });
  }
  close(): void { if (this._id) void request("notification.close", { id: this._id }); }
}

// ---- shell, clipboard, nativeTheme, globalShortcut, screen ----

export const shell = {
  openExternal: (url: string, _options?: unknown): Promise<void> => request("shell.openExternal", { url }).then(() => undefined),
  openPath: (p: string): Promise<string> => request("shell.openPath", { path: p }).then((r) => r ?? ""),
  showItemInFolder: (p: string): void => { void request("shell.showItemInFolder", { path: p }); },
  beep: (): void => { void request("shell.beep"); },
  trashItem: (p: string): Promise<void> => request("shell.trashItem", { path: p }).then(() => undefined),
};

let htmlClip = "";
export const clipboard = {
  readText: (_type?: string): string => snapshot.clipboard,
  writeText: (text: string, _type?: string): void => { snapshot.clipboard = text; htmlClip = ""; void request("clipboard.writeText", { text }); },
  readHTML: (_type?: string): string => htmlClip,
  writeHTML: (markup: string, _type?: string): void => { htmlClip = markup; const text = markup.replace(/<[^>]*>/g, ""); snapshot.clipboard = text; void request("clipboard.writeText", { text }); },
  write(data: { text?: string; html?: string }, _type?: string): void {
    if (data.html !== undefined) clipboard.writeHTML(data.html);
    if (data.text !== undefined) { const h = htmlClip; clipboard.writeText(data.text); htmlClip = h; }
  },
  clear: (_type?: string): void => { snapshot.clipboard = ""; htmlClip = ""; void request("clipboard.clear"); },
  availableFormats: (_type?: string): string[] => { const f: string[] = []; if (snapshot.clipboard) f.push("text/plain"); if (htmlClip) f.push("text/html"); return f; },
};

class NativeTheme extends EventEmitter {
  private _source: "system" | "light" | "dark" = "system";
  get shouldUseDarkColors(): boolean { return snapshot.dark; }
  get shouldUseHighContrastColors(): boolean { return false; }
  get shouldUseInvertedColorScheme(): boolean { return false; }
  get inForcedColorsMode(): boolean { return false; }
  get themeSource() { return this._source; }
  set themeSource(v: "system" | "light" | "dark") {
    this._source = v;
    if (v !== "system") snapshot.dark = v === "dark";
    void request("theme.set", { source: v }); // "system" puts the desktop's own theme back
  }
}
export const nativeTheme = new NativeTheme();

const shortcuts = new Map<string, () => void>();
export const globalShortcut = {
  register(accelerator: string, callback: () => void): boolean {
    if (!accelerator || shortcuts.has(accelerator)) return false;
    shortcuts.set(accelerator, callback);
    void request("shortcut.register", { accelerator }).then((ok) => { if (ok === false) shortcuts.delete(accelerator); });
    return true;
  },
  registerAll(accelerators: string[], callback: () => void): void { for (const a of accelerators) globalShortcut.register(a, callback); },
  unregister(accelerator: string): void { shortcuts.delete(accelerator); void request("shortcut.unregister", { accelerator }); },
  unregisterAll(): void { shortcuts.clear(); void request("shortcut.unregisterAll"); },
  isRegistered: (accelerator: string): boolean => shortcuts.has(accelerator),
};

function display() {
  const { width, height } = snapshot.screen;
  // The skins' reserved bands (packages/sim/desktop-frame.mjs): top and bottom, in pixels.
  const [top, bottom] = ({ windows: [0, 48], mac: [24, 76], linux: [28, 60] } as const)[cfg.os];
  return {
    id: 1, label: "Simulated display", scaleFactor: 1, rotation: 0, internal: true, touchSupport: "unknown", monochrome: false, colorDepth: 24,
    bounds: { x: 0, y: 0, width, height }, size: { width, height },
    workArea: { x: 0, y: top, width, height: height - top - bottom },
    workAreaSize: { width, height: height - top - bottom },
  };
}
class Screen extends EventEmitter {
  getPrimaryDisplay() { return display(); }
  getAllDisplays() { return [display()]; }
  getCursorScreenPoint() { return { ...cursor }; }
  getDisplayNearestPoint() { return display(); }
  getDisplayMatching() { return display(); }
}
export const screen = new Screen();

// ---- app ----

class App extends EventEmitter {
  isPackaged = false;
  private _isReady = false;
  private _name: string | null = null;
  private _paths = new Map<string, string>();
  private _quitting = false;
  private _finished = false;
  private _readyWaiters: Array<() => void> = [];
  commandLine = { appendSwitch() {}, appendArgument() {}, hasSwitch: () => false, getSwitchValue: () => "" };

  _ready(): void {
    if (this._isReady) return;
    this._isReady = true;
    this.emit("will-finish-launching");
    this.emit("ready", {}, {});
    for (const w of this._readyWaiters.splice(0)) w();
    // Let the app's ready handlers run (they register ipcMain handlers and make windows), then answer what waited.
    setImmediate(() => {
      if (!appMenuTouched) void request("menu.setApplication", { template: menuToWire(Menu.getApplicationMenu()!) });
      for (const m of earlyIpc.splice(0)) { try { onMessage(m); } catch (err) { console.error(err); } } });
  }
  _reset(): void { this._isReady = false; this._name = null; this._paths.clear(); this._quitting = false; this._finished = false; this._readyWaiters = []; }

  isReady(): boolean { return this._isReady; }
  whenReady(): Promise<void> { return this._isReady ? Promise.resolve() : new Promise((resolve) => this._readyWaiters.push(resolve)); }
  getName(): string { return this._name ?? cfg.appName; }
  setName(name: string): void { this._name = name; }
  getVersion(): string { return cfg.appVersion; }
  getAppPath(): string { return cfg.projectDir; }
  getLocale(): string { return snapshot.locale; }
  getLocaleCountryCode(): string { return snapshot.locale.split("-")[1] ?? "US"; }
  getPath(name: string): string {
    const set = this._paths.get(name);
    if (set) return set;
    const u = cfg.userData;
    const home = path.join(u, "home");
    switch (name) {
      case "userData": case "sessionData": return u;
      case "appData": return path.dirname(u);
      case "temp": return path.join(u, "tmp");
      case "logs": return path.join(u, "logs");
      case "cache": return path.join(u, "cache");
      case "crashDumps": return path.join(u, "crashDumps");
      case "home": return home;
      case "desktop": return path.join(home, "Desktop");
      case "documents": return path.join(home, "Documents");
      case "downloads": return path.join(home, "Downloads");
      case "music": return path.join(home, "Music");
      case "pictures": return path.join(home, "Pictures");
      case "videos": return path.join(home, "Videos");
      case "recent": return path.join(home, "Recent");
      case "exe": case "module": return path.join(path.dirname(u), "bin", cfg.appName + (cfg.os === "windows" ? ".exe" : ""));
      default: throw new Error(`Failed to get '${name}' path`);
    }
  }
  setPath(name: string, value: string): void { this._paths.set(name, value); }
  requestSingleInstanceLock(): boolean { return true; }
  hasSingleInstanceLock(): boolean { return true; }
  releaseSingleInstanceLock(): void {}
  focus(): void { BrowserWindow.getAllWindows()[0]?.focus(); }
  hide(): void {}
  show(): void {}
  setAppUserModelId(): void {}
  setAboutPanelOptions(): void {}
  setBadgeCount(): boolean { return true; }
  setLoginItemSettings(): void {}
  getLoginItemSettings() { return { openAtLogin: false }; }
  setAsDefaultProtocolClient(): boolean { return true; }
  disableHardwareAcceleration(): void {}
  enableSandbox(): void {}
  addRecentDocument(): void {}
  relaunch(): void { log("window.relaunch", { note: "app.relaunch is not supported; quit and run the command again" }); }
  get dock() {
    if (cfg.os !== "mac") return undefined;
    return { setBadge() {}, getBadge: () => "", bounce: () => 0, cancelBounce() {}, hide() {}, show: () => Promise.resolve(), isVisible: () => true, setMenu() {}, setIcon() {} };
  }
  _isQuitting(): boolean { return this._quitting; }
  /** Electron's order: before-quit, every window's close (a veto cancels the quit), will-quit, quit. */
  quit(): void {
    if (this._quitting) return;
    const ev = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    this.emit("before-quit", ev);
    if (ev.defaultPrevented) return;
    this._quitting = true;
    const open = [...windows.values()];
    for (const w of open) if (!w._requestClose()) { this._quitting = false; return; }
    for (const w of open) void w._call("destroy");
    if (!windows.size) this._finishQuit();
    else setTimeout(() => this._finishQuit(), 3000).unref(); // the page did not confirm the windows closed
  }
  _finishQuit(): void {
    if (!this._quitting || this._finished) return;
    const ev = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    this.emit("will-quit", ev);
    if (ev.defaultPrevented) { this._quitting = false; return; }
    this._finished = true;
    this.exit(0);
  }
  exit(code = 0): void {
    this.emit("quit", {}, code);
    if (conn) { try { conn.send({ t: "main.bye" }); } catch { /* closing anyway */ } }
    exitFn(code);
  }
}
export const app = new App();

// ---- small stand-ins apps touch while starting up ----

class NativeImage {
  path: string;
  constructor(p = "") { this.path = p; }
  isEmpty(): boolean { return true; }
  getSize() { return { width: 0, height: 0 }; }
  resize(): NativeImage { return this; }
  crop(): NativeImage { return this; }
  setTemplateImage(): void {}
  isTemplateImage(): boolean { return false; }
  toDataURL(): string { return ""; }
  toPNG(): Buffer { return Buffer.alloc(0); }
  toJPEG(): Buffer { return Buffer.alloc(0); }
  getAspectRatio(): number { return 1; }
}
export const nativeImage = {
  createEmpty: () => new NativeImage(),
  createFromPath: (p: string) => new NativeImage(p),
  createFromDataURL: () => new NativeImage(),
  createFromBuffer: () => new NativeImage(),
};

export const session = {
  defaultSession: Object.assign(new EventEmitter(), {
    setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, clearCache: () => Promise.resolve(), clearStorageData: () => Promise.resolve(),
    webRequest: { onBeforeRequest() {}, onBeforeSendHeaders() {}, onHeadersReceived() {} },
    cookies: { get: () => Promise.resolve([]), set: () => Promise.resolve(), remove: () => Promise.resolve() },
  }),
  fromPartition() { return session.defaultSession; },
};
export const protocol = { registerSchemesAsPrivileged() {}, registerFileProtocol() {}, handle() {}, registerHttpProtocol() {} };
export const powerMonitor = Object.assign(new EventEmitter(), { getSystemIdleTime: () => 0, isOnBatteryPower: () => false });
export const autoUpdater = Object.assign(new EventEmitter(), { setFeedURL() {}, checkForUpdates() {}, quitAndInstall() {} });

export default {
  app, BrowserWindow, ipcMain, dialog, Menu, MenuItem, Tray, Notification, shell, clipboard, nativeTheme, globalShortcut, screen,
  nativeImage, session, protocol, powerMonitor, autoUpdater,
};
