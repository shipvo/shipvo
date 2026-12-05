// The Native SDK bridge for shape-A apps (a web frontend in a webview): `window.zero`.
// Documented at https://native-sdk.dev/docs/bridge and https://native-sdk.dev/docs/bridge/builtin-commands. This installs the
// same global and answers the documented `native-sdk.*` commands through the simulated desktop (windows, dialogs, clipboard,
// notifications, open URL, reveal path), exactly as the Electron and Tauri stand-ins do. Credentials and recent documents are
// kept in memory only. Native views and child webviews cannot be drawn here and reject with a clear message. A command the
// simulator cannot answer rejects with a message that names it and says how to mock it. Every call is recorded (simulated).
// Erasable TypeScript only.
import type { DesktopHost } from "../types.ts";
import { lookupNativeSdkMock } from "./mocks.ts";

/** The parts of `app.json` / `app.zon` the bridge enforces. All optional: with no manifest every command is allowed (and one `capability.unchecked` entry says so). */
export type BridgeManifest = {
  id?: string; name?: string; display_name?: string; version?: string;
  permissions?: string[];
  js_window_api?: boolean;
  /** `builtin_bridge` (or `bridge`): the listed commands with their permissions and origins. Dialog, OS, clipboard and credential commands need to be listed. */
  builtin_bridge?: { enabled?: boolean; commands?: { name: string; permissions?: string[]; origins?: string[] }[] };
  bridge?: { commands?: { name: string; permissions?: string[]; origins?: string[] }[] };
  security?: { navigation?: { allowed_origins?: string[]; external_links?: { action?: string; allowed_urls?: string[] } } };
  commands?: { id: string; title?: string; enabled?: boolean; checked?: boolean }[];
  shortcuts?: { id: string; key: string; modifiers?: string[] }[];
  menus?: { title: string; items: { label?: string; command?: string; key?: string; modifiers?: string[]; separator?: boolean }[] }[];
  shell?: { windows?: { label?: string; title?: string; width?: number; height?: number }[] };
};

export type BridgeMock = (payload: unknown, ctx: { command: string }) => unknown | Promise<unknown>;

export type BridgeDeps = {
  host: DesktopHost;
  /** The desktop window this page lives in (default "main"). */
  windowId?: string | (() => string);
  manifest?: BridgeManifest;
  /** Answers for commands the simulator cannot (the app's own `native.ping`, `native-sdk.view.create`...). Same idea as the Tauri mocks. */
  mocks?: Record<string, BridgeMock>;
  /** The origin the page claims (default `zero://app`). */
  origin?: string;
  /** Called when a command is dispatched into the app runtime (`command.invoke`, a menu or a notification action). */
  onCommand?: (name: string, source: "bridge" | "menu" | "notification") => void;
};

export class BridgeError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "BridgeError";
    this.code = code;
  }
}

type Listener = (detail: Record<string, unknown>) => void;

export type NativeSdkBridge = {
  /** The object installed as `window.zero`. */
  zero: Record<string, unknown>;
  invoke(command: string, payload?: unknown): Promise<unknown>;
  registerMocks(map: Record<string, BridgeMock>): void;
  /** Delivers an event to `zero.on` listeners: `shortcut`, `drop:files`, `app:activate`, `app:deactivate`. */
  emit(name: string, detail?: Record<string, unknown>): void;
  /** Every command name the stand-in answers. */
  supported(): string[];
  uninstall(): void;
};

const MAX_MESSAGE = 16 * 1024;
const MAX_RESPONSE = 16 * 1024;
const P = "native-sdk.";

const PERMISSION: Record<string, string> = {
  "command.invoke": "command", "command.list": "command", "platform.supports": "window",
  "window.list": "window", "window.create": "window", "window.focus": "window", "window.close": "window",
  "view.create": "view", "view.list": "view", "view.update": "view", "view.setFrame": "view", "view.setVisible": "view", "view.focus": "view", "view.focusNext": "view", "view.focusPrevious": "view", "view.close": "view",
  "webview.create": "window", "webview.list": "window", "webview.setFrame": "window", "webview.navigate": "window", "webview.setZoom": "window", "webview.setLayer": "window", "webview.close": "window",
  "dialog.openFile": "dialog", "dialog.saveFile": "dialog", "dialog.showMessage": "dialog",
  "os.openUrl": "network", "os.showNotification": "notifications", "os.revealPath": "filesystem", "os.addRecentDocument": "filesystem", "os.clearRecentDocuments": "filesystem",
  "clipboard.readText": "clipboard", "clipboard.writeText": "clipboard", "clipboard.read": "clipboard", "clipboard.write": "clipboard",
  "credentials.set": "credentials", "credentials.get": "credentials", "credentials.delete": "credentials",
};
/** Documented as "always default-deny": they need an explicit policy that lists them. */
const DEFAULT_DENY = new Set(Object.keys(PERMISSION).filter((k) => /^(dialog|os|clipboard|credentials)\./.test(k)));

/** Platform features (https://native-sdk.dev/docs/platform-support). Answers describe THIS simulator, not a real host. */
const FEATURES: Record<string, boolean> = {
  notifications: true, dialogs: true, clipboard: true, clipboard_rich_data: false, credentials: true, tray: true,
  file_drops: false, audio_playback: false, audio_streaming: false, audio_spectrum: false, microphone_capture: false, system_audio_capture: false,
  keyboard_input: false, native_views: false, gpu_surfaces: false, global_shortcuts: false, window_chrome: false,
};
const snake = (s: string) => s.replace(/([A-Z])/g, "_$1").toLowerCase();

const MENU_MOD: Record<string, string> = { primary: "CmdOrCtrl", command: "Cmd", control: "Ctrl", option: "Alt", alt: "Alt", shift: "Shift" };
const accel = (mods: string[] | undefined, key: string) => [...(mods ?? []).map((m) => MENU_MOD[m] ?? m), key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1)].join("+");

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const asStr = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function matchUrl(url: string, allowed: string[]): boolean {
  return allowed.some((a) => a === "*" || a === url || (a.endsWith("*") && a.indexOf("*") === a.length - 1 && /^https?:\/\/[^*/]+\//.test(a) && url.startsWith(a.slice(0, -1))));
}

/** Installs `window.zero` on `win` and returns the bridge. Call it again to replace. */
export function installNativeSdkBridge(win: Window | Record<string, unknown>, deps: BridgeDeps): NativeSdkBridge {
  const host = deps.host;
  const origin = deps.origin ?? "zero://app";
  const mf = deps.manifest;
  const mocks = new Map<string, BridgeMock>(Object.entries(deps.mocks ?? {}));
  const listeners = new Map<string, Set<Listener>>();
  const secrets = new Map<string, string>();
  const recent: string[] = [];
  let rich: { mime: string; data: string; plain: string } | null = null;
  const unbind: (() => void)[] = [];
  let warnedUnchecked = false;
  const wid = () => (typeof deps.windowId === "function" ? deps.windowId() : deps.windowId ?? "main");
  const rec = (kind: string, detail: Record<string, unknown> = {}) => { try { host.record(kind, detail); } catch { /* the log must never break the app */ } };

  const policyCommands = () => mf?.builtin_bridge?.commands ?? mf?.bridge?.commands ?? [];

  function authorize(command: string): void {
    if (!mf) {
      if (!warnedUnchecked) { warnedUnchecked = true; rec("capability.unchecked", { note: "no app manifest was given to the bridge; every documented command is allowed", first: command }); }
      return;
    }
    const short = command.startsWith(P) ? command.slice(P.length) : command;
    const listed = policyCommands().find((c) => c.name === command);
    if (listed?.origins && !listed.origins.includes("*") && !listed.origins.includes(origin)) throw new BridgeError("permission_denied", `${command} is not allowed from the origin ${origin}`);
    if (DEFAULT_DENY.has(short) && !listed) throw new BridgeError("permission_denied", `${command} is default-deny: list it in the manifest's builtin_bridge commands (with the "${PERMISSION[short]}" permission)`);
    if (!listed && mf.js_window_api === false && command.startsWith(P) && !DEFAULT_DENY.has(short)) throw new BridgeError("permission_denied", `${command} needs js_window_api or a builtin_bridge entry`);
    const need = PERMISSION[short];
    const grants = mf.permissions;
    if (need && grants && !grants.includes(need) && !((need === "command" || need === "view") && grants.includes("window"))) throw new BridgeError("permission_denied", `${command} needs the "${need}" permission in the manifest`);
  }

  const windowJson = (id: string) => {
    const w = host.windows.get(id);
    return w ? { id: w.id, label: w.id, title: w.title, width: w.width, height: w.height, x: w.x, y: w.y, focused: w.focused, hidden: !w.visible, minimized: w.minimized, maximized: w.maximized, url: w.url } : null;
  };

  const need = (payload: unknown, name: string): Record<string, unknown> => {
    if (!isObj(payload)) throw new BridgeError("invalid_request", `${name} needs an object payload`);
    return payload;
  };
  const idOf = (payload: unknown): string => {
    if (typeof payload === "string") return payload;
    const p = isObj(payload) ? payload : {};
    return asStr(p.id) ?? asStr(p.windowId) ?? asStr(p.label) ?? wid();
  };
  const unavailable = (command: string, why: string): never => {
    rec("native-sdk.bridge.unavailable", { command, reason: why });
    throw new BridgeError("invalid_request", `${command} is not available in the Shipvo simulator: ${why}. Mock it with registerMocks({ "${command}": (payload) => result }).`);
  };

  // ---- the builtin commands ----
  const builtin: Record<string, (p: unknown) => unknown | Promise<unknown>> = {
    "command.invoke": (p) => {
      const name = typeof p === "string" ? p : asStr(need(p, "command.invoke").command) ?? asStr((p as Record<string, unknown>).name);
      if (!name) throw new BridgeError("invalid_request", "command.invoke needs a command name");
      deps.onCommand?.(name, "bridge");
      rec("native-sdk.command", { name, source: "bridge", note: "dispatched into the app's command path (the page itself when the page handles it)" });
      emit("command", { command: name, id: name, source: "bridge", windowId: wid() });
      return { ok: true };
    },
    "command.list": () => (mf?.commands ?? []).map((c) => ({ id: c.id, title: c.title ?? c.id, enabled: c.enabled ?? true, checked: c.checked ?? false })),
    "platform.supports": (p) => {
      const raw = typeof p === "string" ? p : asStr(need(p, "platform.supports").feature) ?? asStr((p as Record<string, unknown>).name) ?? "";
      const f = snake(raw);
      return Object.prototype.hasOwnProperty.call(FEATURES, f) ? FEATURES[f] : false;
    },
    "window.list": () => host.windows.list().map((w) => windowJson(w.id)),
    "window.create": (p) => {
      const o = isObj(p) ? p : {};
      const label = asStr(o.label) ?? `window-${host.windows.list().length + 1}`;
      if (host.windows.get(label)) throw new BridgeError("invalid_request", `a window labelled "${label}" already exists`);
      const info = host.windows.create({ id: label, title: asStr(o.title) ?? label, width: typeof o.width === "number" ? o.width : undefined, height: typeof o.height === "number" ? o.height : undefined, url: asStr(o.url), frameless: o.titlebar === "chromeless" });
      return windowJson(info.id);
    },
    "window.focus": (p) => { const id = idOf(p); if (!host.windows.get(id)) throw new BridgeError("handler_failed", `no window "${id}"`); host.windows.focus(id); return windowJson(id); },
    "window.close": async (p) => { const id = idOf(p); if (!host.windows.get(id)) throw new BridgeError("handler_failed", `no window "${id}"`); const closed = await host.windows.close(id); return { id, closed }; },
    "dialog.openFile": async (p) => {
      const o = isObj(p) ? p : {};
      const props: ("openFile" | "openDirectory" | "multiSelections")[] = [o.allowDirectories === true ? "openDirectory" : "openFile"];
      if (o.allowMultiple === true) props.push("multiSelections");
      const paths = await host.dialog.open({ title: asStr(o.title), defaultPath: asStr(o.defaultPath), filters: Array.isArray(o.filters) ? (o.filters as { name: string; extensions: string[] }[]) : undefined, properties: props, windowId: wid() });
      return { count: paths?.length ?? 0, paths: paths ?? [] };
    },
    "dialog.saveFile": async (p) => {
      const o = isObj(p) ? p : {};
      let def = asStr(o.defaultPath);
      const name = asStr(o.defaultName);
      if (name) def = host.paths.join(def ?? host.paths.get("documents"), name);
      return (await host.dialog.save({ title: asStr(o.title), defaultPath: def, filters: Array.isArray(o.filters) ? (o.filters as { name: string; extensions: string[] }[]) : undefined, windowId: wid() })) ?? null;
    },
    "dialog.showMessage": async (p) => {
      const o = isObj(p) ? p : {};
      const style = asStr(o.style) ?? "info";
      const buttons = [asStr(o.primaryButton) ?? "OK", asStr(o.secondaryButton), asStr(o.tertiaryButton)].filter((b): b is string => Boolean(b));
      const r = await host.dialog.message({ type: style === "critical" ? "error" : style === "warning" ? "warning" : "info", title: asStr(o.title), message: asStr(o.message) ?? "", detail: asStr(o.informativeText), buttons, windowId: wid() });
      return (["primary", "secondary", "tertiary"] as const)[Math.max(0, Math.min(2, r.response))];
    },
    "os.openUrl": async (p) => {
      const url = typeof p === "string" ? p : asStr(need(p, "os.openUrl").url);
      if (!url || !/^https?:\/\//i.test(url)) throw new BridgeError("invalid_request", "os.openUrl opens http:// and https:// URLs only");
      if (mf) {
        const links = mf.security?.navigation?.external_links;
        if (links?.action !== "open_system_browser" || !matchUrl(url, links.allowed_urls ?? [])) throw new BridgeError("permission_denied", `${url} is not allowed by security.navigation.external_links (denied by default)`);
      }
      await host.shell.openExternal(url);
      return null;
    },
    "os.showNotification": (p) => {
      const o = need(p, "os.showNotification");
      const title = asStr(o.title);
      if (!title) throw new BridgeError("invalid_request", "os.showNotification needs a title");
      const actionCommand = asStr(o.actionCommand);
      if (actionCommand && mf) authorize(`${P}command.invoke`);
      const id = host.notifications.show({ id: asStr(o.id), title, body: [asStr(o.subtitle), asStr(o.body)].filter(Boolean).join(" - ") });
      if (actionCommand) {
        const off = host.notifications.on("click", (n) => { if (n.id === id) { off(); deps.onCommand?.(actionCommand, "notification"); emit("command", { command: actionCommand, id: actionCommand, source: "notification", windowId: wid() }); } });
        unbind.push(off);
      }
      return null;
    },
    "os.revealPath": (p) => { const path = typeof p === "string" ? p : asStr(need(p, "os.revealPath").path); if (!path) throw new BridgeError("invalid_request", "os.revealPath needs a path"); host.shell.showItemInFolder(path); return null; },
    "os.addRecentDocument": (p) => { const path = typeof p === "string" ? p : asStr(need(p, "os.addRecentDocument").path); if (!path) throw new BridgeError("invalid_request", "needs a path"); recent.push(path); rec("native-sdk.bridge.note", { command: "os.addRecentDocument", note: "kept in an in-memory list; the simulated desktop has no recent-documents menu", path }); return null; },
    "os.clearRecentDocuments": () => { recent.length = 0; rec("native-sdk.bridge.note", { command: "os.clearRecentDocuments", note: "in-memory list cleared" }); return null; },
    "clipboard.readText": () => host.clipboard.readText(),
    "clipboard.writeText": (p) => { const t = typeof p === "string" ? p : asStr(need(p, "clipboard.writeText").text); if (t === undefined) throw new BridgeError("invalid_request", "clipboard.writeText needs text"); rich = null; host.clipboard.writeText(t); return null; },
    "clipboard.read": (p) => {
      const mime = typeof p === "string" ? p : asStr(need(p, "clipboard.read").mimeType) ?? "text/plain";
      const plain = host.clipboard.readText();
      if (mime === "text/plain") return { mimeType: mime, data: plain };
      if (rich && rich.mime === mime && rich.plain === plain) return { mimeType: mime, data: rich.data };
      throw new BridgeError("invalid_request", `the simulated clipboard holds text/plain and the last rich value written through the bridge; there is no ${mime} on it`);
    },
    "clipboard.write": (p) => {
      const o = need(p, "clipboard.write");
      const mime = asStr(o.mimeType) ?? "text/plain";
      const data = asStr(o.data);
      if (data === undefined) throw new BridgeError("invalid_request", "clipboard.write needs data");
      if (mime === "text/plain") { rich = null; host.clipboard.writeText(data); return null; }
      if (!["text/html", "text/rtf", "application/rtf"].includes(mime)) throw new BridgeError("invalid_request", `unsupported clipboard type ${mime}`);
      const plain = mime === "text/html" ? data.replace(/<[^>]*>/g, "") : data;
      host.clipboard.writeText(plain);
      rich = { mime, data, plain };
      return null;
    },
    "credentials.set": (p) => { const o = need(p, "credentials.set"); const s = asStr(o.service), a = asStr(o.account), v = asStr(o.secret); if (!s || !a || v === undefined) throw new BridgeError("invalid_request", "credentials.set needs service, account and secret"); secrets.set(`${s}\u0000${a}`, v); return null; },
    "credentials.get": (p) => { const o = need(p, "credentials.get"); return secrets.get(`${asStr(o.service)}\u0000${asStr(o.account)}`) ?? null; },
    "credentials.delete": (p) => { const o = need(p, "credentials.delete"); secrets.delete(`${asStr(o.service)}\u0000${asStr(o.account)}`); return null; },
    "webview.list": () => [{ label: "main", url: origin, frame: null, layer: 0, bridge: true }],
  };
  const NOT_DRAWABLE: Record<string, string> = {
    view: "native views (toolbars, sidebars, native buttons) are drawn by the platform, and the simulator has no native layer",
    webview: "child webviews are not simulated",
  };
  const REDACT = new Set(["secret", "data", "text"]);
  const summary = (p: unknown): unknown => {
    if (!isObj(p)) return typeof p === "string" ? p.slice(0, 120) : p;
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(p)) o[k] = REDACT.has(k) && typeof v === "string" ? `[${v.length} chars]` : v;
    return o;
  };

  async function invoke(command: string, payload?: unknown): Promise<unknown> {
    try {
      if (typeof command !== "string" || command === "" || command.length > 128 || /[\s/]/.test(command)) throw new BridgeError("invalid_request", `"${String(command).slice(0, 40)}" is not a valid command name (1 to 128 bytes, no "/" or spaces)`);
      let size = 0;
      try { size = JSON.stringify({ id: "1", command, payload: payload ?? null }).length; } catch { throw new BridgeError("invalid_request", "the payload is not JSON"); }
      if (size > MAX_MESSAGE) throw new BridgeError("payload_too_large", `the message is ${size} bytes; the limit is ${MAX_MESSAGE}`);
      let result: unknown;
      const mock = mocks.get(command) ?? lookupNativeSdkMock(command);
      if (mock) {
        authorize(command);
        result = await mock(payload, { command });
        rec("native-sdk.bridge.call", { command, payload: summary(payload), answeredBy: "user mock" });
      } else if (command.startsWith(P) && builtin[command.slice(P.length)]) {
        authorize(command);
        result = await builtin[command.slice(P.length)](payload);
        rec("native-sdk.bridge.call", { command, payload: summary(payload) });
      } else if (command.startsWith(P) && NOT_DRAWABLE[command.slice(P.length).split(".")[0]]) {
        authorize(command);
        unavailable(command, NOT_DRAWABLE[command.slice(P.length).split(".")[0]]);
      } else {
        rec("native-sdk.bridge.unavailable", { command, reason: command.startsWith(P) ? "no such built-in command" : "an app-defined native handler: its Zig code cannot run here" });
        throw new BridgeError("unknown_command", command.startsWith(P) ? `${command} is not a built-in command the simulator knows. Mock it with registerMocks({ "${command}": (payload) => result }).` : `${command} is an app-defined native command and is not available in the Shipvo simulator. Mock it with registerMocks({ "${command}": (payload) => result }).`);
      }
      const out = result === undefined ? null : result;
      const respSize = JSON.stringify(out)?.length ?? 4;
      if (respSize > MAX_RESPONSE) throw new BridgeError("handler_failed", `the result is ${respSize} bytes; the limit is ${MAX_RESPONSE}`);
      return out;
    } catch (e) {
      const err = e instanceof BridgeError ? e : new BridgeError("handler_failed", String((e as Error)?.message ?? e));
      rec("native-sdk.bridge.error", { command: String(command), code: err.code, message: err.message });
      throw err;
    }
  }

  function emit(name: string, detail: Record<string, unknown> = {}): void {
    rec("native-sdk.bridge.event", { event: name });
    for (const cb of [...(listeners.get(name) ?? [])]) { try { cb(detail); } catch (e) { rec("native-sdk.bridge.error", { event: name, message: String((e as Error)?.message ?? e) }); } }
  }

  // ---- window.zero ----
  const call = (cmd: string) => (payload?: unknown) => invoke(P + cmd, payload);
  const zero: Record<string, unknown> = {
    invoke,
    on(name: string, cb: Listener): () => void {
      let set = listeners.get(name);
      if (!set) listeners.set(name, (set = new Set()));
      set.add(cb);
      return () => { set!.delete(cb); };
    },
    commands: { invoke: (name: string) => invoke(`${P}command.invoke`, { command: name }), list: call("command.list") },
    platform: { supports: (f: string | { feature?: string; name?: string }) => invoke(`${P}platform.supports`, typeof f === "string" ? { feature: f } : f) },
    windows: { list: call("window.list"), create: call("window.create"), focus: (id: unknown) => invoke(`${P}window.focus`, typeof id === "string" ? { id } : id), close: (id: unknown) => invoke(`${P}window.close`, typeof id === "string" ? { id } : id) },
    views: Object.fromEntries(["create", "list", "update", "setFrame", "setVisible", "focus", "focusNext", "focusPrevious", "close"].map((n) => [n, (...a: unknown[]) => invoke(`${P}view.${n}`, a.length > 1 ? { label: a[0], patch: a[1] } : a[0])])),
    webviews: Object.fromEntries(["create", "list", "setFrame", "navigate", "setZoom", "setLayer", "close"].map((n) => [n, (...a: unknown[]) => invoke(`${P}webview.${n}`, a[0])])),
    os: { openUrl: (url: string) => invoke(`${P}os.openUrl`, { url }), showNotification: call("os.showNotification"), revealPath: (path: string) => invoke(`${P}os.revealPath`, { path }), addRecentDocument: (path: string) => invoke(`${P}os.addRecentDocument`, { path }), clearRecentDocuments: call("os.clearRecentDocuments") },
    clipboard: { readText: call("clipboard.readText"), writeText: (text: string) => invoke(`${P}clipboard.writeText`, { text }), read: call("clipboard.read"), write: call("clipboard.write") },
    credentials: { set: call("credentials.set"), get: call("credentials.get"), delete: call("credentials.delete") },
  };

  const bridge: NativeSdkBridge = {
    zero,
    invoke,
    registerMocks(map) { for (const [k, v] of Object.entries(map)) mocks.set(k, v); },
    emit,
    supported: () => [...Object.keys(builtin).map((k) => P + k), ...mocks.keys()],
    uninstall() {
      for (const u of unbind.splice(0)) try { u(); } catch { /* ignore */ }
      const w = win as Record<string, unknown>;
      if (w.zero === zero) delete w.zero;
      if (w.__SHIPVO_NATIVE_SDK_BRIDGE__ === bridge) delete w.__SHIPVO_NATIVE_SDK_BRIDGE__;
    },
  };
  const w = win as unknown as Record<string, unknown>;
  w.zero = zero;
  w.__SHIPVO_NATIVE_SDK_BRIDGE__ = bridge;

  // ---- manifest wiring: window title, menus and shortcuts reach the page the way the docs say ----
  try {
    const title = mf?.shell?.windows?.[0]?.title ?? mf?.display_name;
    if (title && host.windows.get(wid())) host.windows.setTitle(wid(), title);
    if (mf?.menus?.length) {
      host.menu.setApplicationMenu(mf.menus.map((m) => ({
        label: m.title,
        submenu: m.items.map((i) => (i.separator ? { type: "separator" as const } : { label: i.label, accelerator: i.key ? accel(i.modifiers, i.key) : undefined, click: () => { deps.onCommand?.(i.command ?? "", "menu"); emit("command", { command: i.command, id: i.command, source: "menu", windowId: wid() }); } })),
      })));
    }
    for (const s of mf?.shortcuts ?? []) {
      const a = accel(s.modifiers, s.key);
      if (host.shortcuts.register(a, () => emit("shortcut", { id: s.id, command: s.id, key: s.key, windowId: wid(), modifiers: { primary: s.modifiers?.includes("primary") ?? false, shift: s.modifiers?.includes("shift") ?? false, command: s.modifiers?.includes("command") ?? false, control: s.modifiers?.includes("control") ?? false, option: s.modifiers?.some((m) => m === "option" || m === "alt") ?? false } }))) unbind.push(() => host.shortcuts.unregister(a));
    }
    unbind.push(host.on("activate", () => emit("app:activate", {})));
    unbind.push(host.on("window", (e) => { if (e.id === wid() && e.action === "focus") emit("app:activate", {}); else if (e.id === wid() && e.action === "blur") emit("app:deactivate", {}); }));
  } catch (e) { rec("native-sdk.bridge.error", { message: `manifest wiring: ${String((e as Error)?.message ?? e)}` }); }
  rec("native-sdk.bridge.install", { note: "window.zero is a stand-in drawn by the Shipvo simulator; the real bridge is native code", commands: bridge.supported().length, manifest: Boolean(mf) });
  return bridge;
}
