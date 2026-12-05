// `electron` as an app window sees it (the renderer and preload side), over the simulated desktop.
// The Vite plugin points `import ... from "electron"` here when `SHIPVO_DESKTOP=1`.
// Browser-side file: no Node imports. Calls that need the Electron main process go through the IPC channel the run page
// installs (`ipc-channel.ts`); with no main process connected, `invoke` rejects with a message that says so.
import { hostOf, windowIdOf } from "../index.ts";
import { getIpcChannel } from "./ipc-channel.ts";
import { assertCloneable } from "./clone.ts";

export type IpcRendererEvent = { sender: unknown; senderId: number };
export type IpcListener = (event: IpcRendererEvent, ...args: any[]) => void;
export type IpcMockHandler = (event: IpcRendererEvent, ...args: any[]) => unknown;

function record(kind: string, detail: Record<string, unknown>): void {
  try { hostOf().record(kind, detail); } catch { /* no host to log to */ }
}
function myWindowId(): string { try { return windowIdOf(); } catch { return "main"; } }

// ---- mocks ----

const mocks = new Map<string, IpcMockHandler>();

/**
 * Answers `ipcRenderer.invoke` and `ipcRenderer.send` for these channels in this window, with no main process.
 * The handler gets `(event, ...args)`, like `ipcMain.handle`. Returns a function that removes the mocks again.
 */
export function mockIpc(handlers: Record<string, IpcMockHandler>): () => void {
  const added = Object.keys(handlers);
  for (const channel of added) mocks.set(channel, handlers[channel]);
  return () => { for (const channel of added) if (mocks.get(channel) === handlers[channel]) mocks.delete(channel); };
}
/** Plays the part of `webContents.send(channel, ...args)` for this window's `ipcRenderer.on` listeners. */
export function mockIpcEmit(channel: string, ...args: unknown[]): void { dispatch(channel, args); }

// ---- ipcRenderer ----

type Entry = { fn: IpcListener; once: boolean };
const listeners = new Map<string, Entry[]>();
let unlisten: (() => void) | null = null;
const event = (): IpcRendererEvent => ({ sender: ipcRenderer, senderId: 0 });

function dispatch(channel: string, args: unknown[]): void {
  for (const entry of [...(listeners.get(channel) ?? [])]) {
    if (entry.once) removeEntry(channel, entry.fn);
    try { entry.fn(event(), ...args.map(intoThisRealm)); } catch (err) { console.error(`ipcRenderer listener for "${channel}" threw`, err); }
  }
}
function removeEntry(channel: string, fn: IpcListener): void {
  const list = listeners.get(channel);
  if (!list) return;
  const i = list.findIndex((e) => e.fn === fn);
  if (i >= 0) list.splice(i, 1);
  if (!list.length) listeners.delete(channel);
}
function add(channel: string, fn: IpcListener, once: boolean): void {
  let list = listeners.get(channel);
  if (!list) listeners.set(channel, (list = []));
  list.push({ fn, once });
  if (!unlisten) unlisten = getIpcChannel().listen(myWindowId(), (ch, args) => dispatch(ch, args));
}

/**
 * Re-creates a value in this window's own realm. The page script that carries IPC lives on the top page, so what it hands over
 * (Date, Map, Set, typed arrays) belongs to another realm and `instanceof` would fail in the app. Electron clones into the
 * renderer the same way.
 */
function intoThisRealm<T>(value: T): T {
  try { return structuredClone(value); } catch { return value; }
}

function noMainMessage(call: string, channel: string): string {
  return `${call}("${channel}"): no Electron main process is connected to the simulator. Run it with \`shipvo run <windows|mac|linux> --main <file>\`, or answer this channel in the page with mockIpc({ "${channel}": handler }) from "@shipvo/desktop/electron".`;
}

export const ipcRenderer = {
  send(channel: string, ...args: unknown[]): void {
    assertCloneable(args);
    const mock = mocks.get(channel);
    if (mock) { record("ipc.mock", { channel, via: "send" }); void Promise.resolve().then(() => mock(event(), ...args)).catch((e) => console.error(e)); return; }
    const transport = getIpcChannel().transport;
    if (!transport) { record("ipc.unhandled", { channel, args, windowId: myWindowId(), reason: "no main process connected" }); return; }
    record("ipc.send", { channel, windowId: myWindowId() });
    transport.send(myWindowId(), channel, args);
  },
  invoke(channel: string, ...args: unknown[]): Promise<any> {
    assertCloneable(args);
    const mock = mocks.get(channel);
    if (mock) {
      record("ipc.mock", { channel, via: "invoke" });
      return new Promise((resolve, reject) => { try { resolve(mock(event(), ...args)); } catch (e) { reject(e); } });
    }
    const transport = getIpcChannel().transport;
    if (!transport) {
      record("ipc.unhandled", { channel, args, windowId: myWindowId(), reason: "no main process connected" });
      return Promise.reject(new Error(noMainMessage("ipcRenderer.invoke", channel)));
    }
    record("ipc.invoke", { channel, windowId: myWindowId() });
    return transport.invoke(myWindowId(), channel, args).then((v: unknown) => intoThisRealm(v)).catch((err: unknown) => {
      const text = err instanceof Error ? err.message : String(err);
      throw new Error(`Error invoking remote method '${channel}': ${text}`);
    });
  },
  sendSync(channel: string, ...args: unknown[]): unknown {
    const mock = mocks.get(channel);
    if (mock) { const value = mock(event(), ...args); if (!(value instanceof Promise)) return value; }
    const message = `ipcRenderer.sendSync("${channel}") cannot wait for the main process in the simulator and returned undefined. Use ipcRenderer.invoke.`;
    record("ipc.sendSync", { channel, warning: message, windowId: myWindowId() });
    console.warn(message);
    return undefined;
  },
  on(channel: string, listener: IpcListener) { add(channel, listener, false); return this; },
  addListener(channel: string, listener: IpcListener) { add(channel, listener, false); return this; },
  once(channel: string, listener: IpcListener) { add(channel, listener, true); return this; },
  off(channel: string, listener: IpcListener) { removeEntry(channel, listener); return this; },
  removeListener(channel: string, listener: IpcListener) { removeEntry(channel, listener); return this; },
  removeAllListeners(channel?: string) {
    if (channel === undefined) listeners.clear(); else listeners.delete(channel);
    return this;
  },
  listenerCount(channel: string): number { return listeners.get(channel)?.length ?? 0; },
  setMaxListeners() { return this; },
  postMessage(channel: string, message: unknown): void { ipcRenderer.send(channel, message); },
  sendToHost(channel: string, ...args: unknown[]): void { record("ipc.unhandled", { channel, args, reason: "sendToHost has no webview in the simulator" }); },
};

// ---- contextBridge ----

/**
 * What crosses the context bridge, as Electron documents it: primitives, arrays, plain data and functions arrive; objects are
 * copied (prototypes and methods of class instances are lost, Symbols are dropped, an Error keeps only its message), results
 * and Promise values are copied again, and the whole `ipcRenderer` arrives as an empty object. The copy is frozen.
 */
function bridgeCopy(value: unknown, dropped: string[], where: string, seen = new Map<object, unknown>()): unknown {
  if (value === ipcRenderer) { dropped.push(where + ": ipcRenderer (arrives empty)"); return Object.freeze({}); }
  switch (typeof value) {
    case "symbol": dropped.push(where + ": Symbol"); return undefined;
    case "function": {
      const fn = value as (...a: unknown[]) => unknown;
      return (...args: unknown[]) => bridgeCopy(fn(...args.map((a, i) => bridgeCopy(a, dropped, `${where}(arg ${i})`))), dropped, where + "()");
    }
  }
  if (value === null || typeof value !== "object") return value;
  const obj = value as object;
  if (seen.has(obj)) return seen.get(obj);
  if (typeof (obj as { then?: unknown }).then === "function") return Promise.resolve(obj).then((v) => bridgeCopy(v, dropped, where + " (resolved)"));
  if (obj instanceof Error) { dropped.push(where + ": Error keeps only its message"); const e = new Error(obj.message); e.name = obj.name; return e; }
  if (obj instanceof Date || obj instanceof RegExp || obj instanceof Map || obj instanceof Set || obj instanceof ArrayBuffer || ArrayBuffer.isView(obj)) return obj;
  if (Array.isArray(obj)) {
    const out: unknown[] = []; seen.set(obj, out);
    obj.forEach((v, i) => out.push(bridgeCopy(v, dropped, `${where}[${i}]`, seen)));
    return Object.freeze(out);
  }
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) dropped.push(where + ": prototype and methods of a class instance");
  const out: Record<string, unknown> = {}; seen.set(obj, out);
  for (const key of Object.keys(obj)) out[key] = bridgeCopy((obj as Record<string, unknown>)[key], dropped, where + "." + key, seen);
  return Object.freeze(out);
}

export const contextBridge = {
  /** Sets `window[key]` in the calling window to a frozen copy of `api`, as the real bridge does. */
  exposeInMainWorld(key: string, api: unknown): void {
    const dropped: string[] = [];
    const copy = bridgeCopy(api, dropped, key);
    Object.defineProperty(globalThis, key, { value: copy, enumerable: true, configurable: true, writable: false });
    record("ipc.expose", { key, members: copy && typeof copy === "object" ? Object.keys(copy as object) : typeof copy });
    if (dropped.length) record("ipc.expose.copy", { key, dropped });
  },
  exposeInIsolatedWorld(_worldId: number, key: string, api: unknown): void { contextBridge.exposeInMainWorld(key, api); },
};

// ---- webFrame ----

const insertedCss = new Map<string, HTMLStyleElement>();
let zoomFactor = 1;
let cssCount = 0;
function setZoom(f: number): void {
  zoomFactor = f;
  const root = (globalThis as unknown as { document?: Document }).document?.documentElement;
  if (root) (root.style as unknown as Record<string, string>).zoom = String(f);
}
export const webFrame = {
  setZoomFactor: setZoom,
  getZoomFactor: () => zoomFactor,
  setZoomLevel: (level: number) => setZoom(Math.pow(1.2, level)),
  getZoomLevel: () => Math.log(zoomFactor) / Math.log(1.2),
  setVisualZoomLevelLimits: () => undefined,
  insertCSS(css: string): string {
    const doc = (globalThis as unknown as { document?: Document }).document;
    const key = `shipvo-css-${++cssCount}`;
    if (doc) {
      const style = doc.createElement("style");
      style.textContent = css;
      (doc.head ?? doc.documentElement).appendChild(style);
      insertedCss.set(key, style);
    }
    return key;
  },
  removeInsertedCSS(key: string): void { insertedCss.get(key)?.remove(); insertedCss.delete(key); },
  executeJavaScript(code: string): Promise<unknown> {
    return new Promise((resolve, reject) => { try { resolve((0, eval)(code)); } catch (e) { reject(e); } });
  },
};

// ---- clipboard, shell ----

let htmlClip = "";
export const clipboard = {
  readText: (_type?: string): string => hostOf().clipboard.readText(),
  writeText: (text: string, _type?: string): void => { htmlClip = ""; hostOf().clipboard.writeText(text); },
  readHTML: (_type?: string): string => htmlClip,
  writeHTML: (markup: string, _type?: string): void => { htmlClip = markup; hostOf().clipboard.writeText(markup.replace(/<[^>]*>/g, "")); },
  write(data: { text?: string; html?: string }, _type?: string): void {
    if (data.html !== undefined) clipboard.writeHTML(data.html);
    if (data.text !== undefined) { const h = htmlClip; hostOf().clipboard.writeText(data.text); htmlClip = h; }
  },
  clear: (_type?: string): void => { htmlClip = ""; hostOf().clipboard.clear(); },
  availableFormats: (_type?: string): string[] => { const f: string[] = []; if (hostOf().clipboard.readText()) f.push("text/plain"); if (htmlClip) f.push("text/html"); return f; },
  has: (format: string, _type?: string): boolean => clipboard.availableFormats().includes(format),
};

export const shell = {
  openExternal: (url: string, _options?: unknown): Promise<void> => hostOf().shell.openExternal(url),
  showItemInFolder: (path: string): void => hostOf().shell.showItemInFolder(path),
  openPath: (path: string): Promise<string> => hostOf().shell.openPath(path),
  beep: (): void => hostOf().shell.beep(),
  async trashItem(path: string): Promise<void> {
    const host = hostOf();
    host.record("shell.trashItem", { path });
    if (host.fs.exists(path)) host.fs.rm(path, { recursive: true });
  },
};

// ---- nativeTheme-like reads ----

let themeSource: "system" | "light" | "dark" = "system";
export const nativeTheme = {
  get shouldUseDarkColors(): boolean { return hostOf().theme.get() === "dark"; },
  get shouldUseHighContrastColors(): boolean { return false; },
  get shouldUseInvertedColorScheme(): boolean { return false; },
  get inForcedColorsMode(): boolean { return false; },
  get themeSource() { return themeSource; },
  set themeSource(v: "system" | "light" | "dark") { themeSource = v; if (v !== "system") hostOf().theme.set(v); },
  on(eventName: "updated", cb: () => void) { if (eventName === "updated") hostOf().theme.on("change", () => cb()); return nativeTheme; },
};

// ---- webUtils ----

export const webUtils = {
  /** The simulator has no real files: the path is the file's name. */
  getPathForFile: (file: { name?: string; path?: string }): string => file.path ?? file.name ?? "",
};

export default { ipcRenderer, contextBridge, webFrame, clipboard, shell, nativeTheme, webUtils, mockIpc };
