// `mountNativeApp`: runs a Native SDK shape-B app (TypeScript core + Native markup) in the browser, with the documented loop:
// widget event -> Msg -> `update` -> commit -> render the markup over the model -> reconcile subscriptions -> run commands.
// What is real and what is simulated is stated in README.md and in the `native-sdk.mount` log entry. Erasable TypeScript only.
import type { DesktopHost, DesktopOS } from "../types.ts";
import { closeContextMenu, patch, render, type El, type Rt, SUPPORTED_TAGS } from "./components.ts";
import type { CmdData, SubData } from "./core-shim.ts";
import { createEffects, deriveMsgShapes, makeMsg, realClock, type Clock, type Effects, type MsgFields } from "./effects.ts";
import { display } from "./expr.ts";
import { loadMarkup, buildView, type LoadedMarkup, type ViewIssue, type VNode } from "./view.ts";
import { stylesheet, type ThemeOptions, type ThemePack } from "./theme.ts";
import { snapshotText } from "./snapshot.ts";

export type Msg = Record<string, unknown> & { kind: string };

/** The module a core compiles to: `import * as core from "./src/core.ts"`. */
export type CoreModule = {
  initialModel(): unknown;
  update(model: never, msg: never): unknown;
  subscriptions?(model: never): unknown;
  themeState?(model: never): { pack?: ThemePack; colorScheme?: "light" | "dark" | "system"; accent?: string; highContrast?: boolean; reduceMotion?: boolean };
  themePack?(model: never): ThemePack;
  commandMsg?(name: Uint8Array): unknown;
  [name: string]: unknown;
};

/** The parts of `app.json` the simulator reads. */
export type NativeManifest = {
  id?: string; name?: string; display_name?: string; version?: string; theme?: ThemePack; theme_accent?: string;
  shell?: { windows?: { label?: string; title?: string; width?: number; height?: number }[] };
  commands?: { id: string; title?: string }[];
  shortcuts?: { id: string; key: string; modifiers?: string[] }[];
  menus?: { title: string; items: { label?: string; command?: string; key?: string; modifiers?: string[]; separator?: boolean }[] }[];
  [k: string]: unknown;
};

export type MountOptions = {
  core: CoreModule;
  /** The text of `src/app.native`, or it with the component files its `<import>`s need. */
  markup: string | { source: string; files?: Record<string, string>; entry?: string };
  theme?: { pack?: ThemePack; accent?: string; highContrast?: boolean; reduceMotion?: boolean };
  os?: DesktopOS;
  dark?: boolean;
  onLog?: (kind: string, detail: Record<string, unknown>) => void;
  /** The simulated desktop. Found on `window.top.__SHIPVO_DESKTOP_HOST__` when not given. Effects that need it report "not available" without one. */
  host?: DesktopHost | null;
  /** The id of the desktop window this app lives in (default "main"). */
  windowId?: string;
  clock?: Clock;
  /** The text of core.ts. Lets the runtime learn each Msg arm's payload field name and type (see STUDY.md section 3). */
  coreSource?: string;
  msgFields?: MsgFields;
  /** Stand-ins for the app's own native handlers: `Cmd.host(name, ...)` and `Cmd.request(name, payload, route)`. */
  mocks?: Record<string, (payload: unknown, ctx: { name: string }) => unknown | Promise<unknown>>;
  /** `app.json`: window title, menus, shortcuts and commands are applied to the simulated desktop. */
  manifest?: NativeManifest;
  /** How many `update` errors the ring keeps (default 16). */
  errorRing?: number;
};

export type DispatchError = { t: number; message: string; msg: string };

export type NativeApp = {
  readonly el: El;
  readonly root: El;
  model(): unknown;
  /** Runs one Msg through `update`. Accepts a Msg object or an arm name with an optional payload. */
  dispatch(msg: Msg | string, payload?: unknown): void;
  tree(): VNode | null;
  errors(): DispatchError[];
  issues(): ViewIssue[];
  log(): { t: number; kind: string; detail: Record<string, unknown> }[];
  effects: Effects;
  snapshot(): string;
  setDark(dark: boolean): void;
  setOs(os: DesktopOS): void;
  setTheme(t: Partial<NonNullable<MountOptions["theme"]>>): void;
  /** Replaces the markup (hot reload): keeps the model and the DOM of unchanged widgets. A broken edit keeps the last good view. */
  reload(markup: MountOptions["markup"]): { ok: boolean; errors: { message: string; line: number; column: number }[] };
  /** Resolves after pending effect results have been dispatched. */
  flush(): Promise<void>;
  destroy(): void;
};

const ENTRY_POINTS = new Set(["initialModel", "update", "subscriptions", "themeState", "themePack", "statusItem", "statusItems", "windows", "commandMsg", "keyMsg", "pinchMsg", "dropMsg", "viewUnbound"]);
const NOT_SIMULATED_EXPORTS: Record<string, string> = {
  windows: "model-declared secondary windows are not opened by the simulator",
  statusItem: "model-derived menu-bar status items are not drawn by the simulator",
  statusItems: "model-derived menu-bar status items are not drawn by the simulator",
  pinchMsg: "trackpad pinch is not emitted",
  dropMsg: "file drops are not emitted",
  keyMsg: "the app-level key fallback is not wired (keyboard events reach widgets only)",
};

const accelOf = (mods: string[] | undefined, key: string): string =>
  [...(mods ?? []).map((m) => (m === "primary" ? "CmdOrCtrl" : m === "command" ? "Cmd" : m === "control" ? "Ctrl" : m === "option" || m === "alt" ? "Alt" : m === "shift" ? "Shift" : m)), key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1)].join("+");

function findHost(win: Window | undefined): DesktopHost | null {
  try { return ((win?.top ?? win) as unknown as { __SHIPVO_DESKTOP_HOST__?: DesktopHost })?.__SHIPVO_DESKTOP_HOST__ ?? null; } catch { return null; }
}

/** Draws the app into `el` and runs it. Returns a handle to dispatch, inspect and stop it. */
export function mountNativeApp(el: El, opts: MountOptions): NativeApp {
  const doc = el.ownerDocument;
  const win = doc.defaultView as Window | undefined;
  const host = opts.host === undefined ? findHost(win) : opts.host;
  const clock = opts.clock ?? realClock;
  const core = opts.core;
  const ringSize = opts.errorRing ?? 16;
  let os: DesktopOS = opts.os ?? host?.os ?? "linux";
  let dark = opts.dark ?? host?.dark ?? false;
  let themeOpts = { ...opts.theme };
  const logs: { t: number; kind: string; detail: Record<string, unknown> }[] = [];
  const errors: DispatchError[] = [];
  const issues: ViewIssue[] = [];
  let destroyed = false;

  const log = (kind: string, detail: Record<string, unknown> = {}): void => {
    const d = { ...detail };
    logs.push({ t: clock.now(), kind, detail: d });
    if (logs.length > 300) logs.shift();
    try { host?.record(kind, d); } catch { /* the log must never break the app */ }
    try { opts.onLog?.(kind, d); } catch { /* same */ }
  };
  const jsonish = (v: unknown): string => {
    try { return JSON.stringify(v, (_k, x) => (x instanceof Uint8Array ? `bytes(${new TextDecoder().decode(x).slice(0, 40)})` : x)) ?? String(v); } catch { return "[unprintable]"; }
  };

  // ---- the helper surface: exported functions taking exactly one Model ----
  const helpers: Record<string, (m: never) => unknown> = {};
  for (const [name, fn] of Object.entries(core)) if (typeof fn === "function" && !ENTRY_POINTS.has(name) && (fn as { length: number }).length === 1) helpers[name] = fn as (m: never) => unknown;

  const shapes = opts.coreSource ? deriveMsgShapes(opts.coreSource) : { fields: {}, types: {} };
  const fields: MsgFields = { ...shapes.fields, ...opts.msgFields };

  // ---- dom ----
  const wrapper: El = doc.createElement("div");
  wrapper.setAttribute("class", "ns-app");
  wrapper.setAttribute("data-part", "native-app");
  wrapper.setAttribute("data-os", os);
  const styleEl: El = doc.createElement("style");
  const view: El = doc.createElement("div");
  view.setAttribute("class", "ns-view");
  const layer: El = doc.createElement("div");
  layer.setAttribute("class", "ns-layer");
  layer.style.position = "absolute"; layer.style.left = "0"; layer.style.top = "0"; layer.style.right = "0"; layer.style.bottom = "0";
  layer.style.pointerEvents = "none"; layer.style.zIndex = "80";
  wrapper.appendChild(styleEl); wrapper.appendChild(view); wrapper.appendChild(layer);
  el.appendChild(wrapper);

  const rt: Rt = {
    doc, layer, clock, os,
    send: (ref, extra) => { if (ref) dispatchMany([makeMsg(ref.arm, ref.hasPayload ? ref.payload : extra, fields) as Msg]); },
    sendMany: (items) => dispatchMany(items.filter((i) => i.ref).map((i) => makeMsg(i.ref!.arm, i.ref!.hasPayload ? i.ref!.payload : i.extra, fields) as Msg)),
    inputMode: (arm) => (/\b(Bytes|Uint8Array)\b/.test(shapes.types[arm] ?? "") ? "bytes" : "events"),
    surfaces: [],
    log,
    seen: new Set(),
  };
  rt.os = os;
  const rtMut = rt as { os: DesktopOS };

  // ---- model ----
  let model: unknown;
  let loaded: LoadedMarkup;
  let tree: VNode | null = null;
  let sheetCss = "";

  const effects = createEffects({
    host: host ?? null, clock, fields, log, mocks: opts.mocks,
    dispatch: (m) => dispatchMany([m as Msg]),
  });

  function pushError(e: unknown, msg: unknown): void {
    const message = String((e as Error)?.message ?? e);
    errors.push({ t: clock.now(), message, msg: jsonish(msg) });
    while (errors.length > ringSize) errors.shift();
    log("native-sdk.update.error", { message, msg: jsonish(msg), note: "caught and kept in the error ring; the app keeps running" });
  }

  function split(out: unknown): [unknown, CmdData | CmdData[] | null] {
    return Array.isArray(out) && out.length === 2 && typeof out[0] === "object" && out[0] !== null && !Array.isArray(out[0]) ? [out[0], out[1] as CmdData] : [out, null];
  }

  function applyTheme(): void {
    let pack = themeOpts.pack ?? opts.manifest?.theme;
    let scheme: "light" | "dark" = dark ? "dark" : "light";
    let accent = themeOpts.accent ?? opts.manifest?.theme_accent;
    let highContrast = themeOpts.highContrast;
    let reduceMotion = themeOpts.reduceMotion;
    try {
      if (core.themePack) pack = (core.themePack(model as never) as ThemePack) ?? pack;
      const ts = core.themeState?.(model as never);
      if (ts) {
        pack = ts.pack ?? pack;
        if (ts.colorScheme === "light" || ts.colorScheme === "dark") scheme = ts.colorScheme;
        accent = ts.accent ?? accent;
        if (ts.highContrast !== undefined) highContrast = ts.highContrast;
        if (ts.reduceMotion !== undefined) reduceMotion = ts.reduceMotion;
      }
    } catch (e) { pushError(e, "themeState"); }
    const t: ThemeOptions = { pack, scheme, accent, highContrast, reduceMotion, os };
    const css = stylesheet(t);
    if (css !== sheetCss) { sheetCss = css; styleEl.textContent = css; }
    wrapper.setAttribute("data-scheme", scheme);
    wrapper.setAttribute("data-pack", pack ?? "house");
  }

  function build(): void {
    const next: VNode | null = loaded.root ? buildView(loaded.root, { model: model as Record<string, unknown>, helpers, templates: loaded.templates, issues }) : null;
    // new issues are logged once each
    for (const i of issues) {
      const k = `issue:${i.line}:${i.column}:${i.message}`;
      if (!rt.seen.has(k)) { rt.seen.add(k); log("native-sdk.view.issue", { message: i.message, line: i.line, column: i.column, kind: i.kind }); }
    }
    if (next) { render(rt, view, tree, next); tree = next; }
  }

  function commit(cmds: (CmdData | CmdData[] | null)[]): void {
    if (destroyed) return;
    try { applyTheme(); build(); } catch (e) { pushError(e, "view"); }
    try { effects.reconcile(core.subscriptions?.(model as never) as SubData | undefined); } catch (e) { pushError(e, "subscriptions"); }
    for (const c of cmds) if (c) try { effects.run(c); } catch (e) { pushError(e, "effect"); }
  }

  let dispatching = false;
  function dispatchMany(msgs: Msg[]): void {
    if (destroyed || msgs.length === 0) return;
    const cmds: (CmdData | CmdData[] | null)[] = [];
    for (const msg of msgs) {
      if (dispatching) { void Promise.resolve().then(() => dispatchMany([msg])); continue; }
      dispatching = true;
      try {
        log("native-sdk.dispatch", { msg: jsonish(msg) });
        const [next, cmd] = split(core.update(model as never, msg as never));
        if (next === undefined || next === null || typeof next !== "object") throw new Error(`update returned ${next === null ? "null" : typeof next}; it must return the next Model (or [Model, Cmd])`);
        model = next;
        cmds.push(cmd);
      } catch (e) { pushError(e, msg); } finally { dispatching = false; }
    }
    commit(cmds);
  }

  // ---- first model and view ----
  const src = typeof opts.markup === "string" ? { source: opts.markup, files: {} as Record<string, string>, entry: "src/app.native" } : { source: opts.markup.source, files: opts.markup.files ?? {}, entry: opts.markup.entry ?? "src/app.native" };
  loaded = loadMarkup(src.source, src.files, src.entry);
  for (const e of loaded.errors) issues.push({ message: e.message, line: e.line, column: e.column, kind: "markup" });
  const unsupportedExports = Object.keys(NOT_SIMULATED_EXPORTS).filter((k) => typeof core[k] === "function");
  log("native-sdk.mount", {
    note: "Native SDK app drawn by the Shipvo simulator: markup is rendered as DOM with our own CSS, effects are answered by the page and the simulated desktop. The real SDK compiles the core and draws with its own renderer.",
    os, scheme: dark ? "dark" : "light", components: SUPPORTED_TAGS.length, helpers: Object.keys(helpers),
    notSimulated: unsupportedExports.map((k) => ({ export: k, reason: NOT_SIMULATED_EXPORTS[k] })),
  });
  for (const k of unsupportedExports) log("native-sdk.feature.unavailable", { export: k, reason: NOT_SIMULATED_EXPORTS[k] });

  let bootCmd: CmdData | CmdData[] | null = null;
  try {
    const [m0, c0] = split(core.initialModel());
    model = m0;
    bootCmd = c0;
  } catch (e) { pushError(e, "initialModel"); model = {}; }
  commit([bootCmd]);

  // ---- surfaces: Escape and clicks outside close the topmost dismissible surface (the model owns the close) ----
  const topSurface = () => { for (let i = rt.surfaces.length - 1; i >= 0; i--) if (rt.surfaces[i].v.handlers.dismiss) return rt.surfaces[i]; return null; };
  const onKey = (ev: { key?: string; target?: unknown }) => {
    if (ev.key !== "Escape") return;
    const s = topSurface();
    if (s) rt.send(s.v.handlers.dismiss);
    else closeContextMenu(rt);
  };
  const onDown = (ev: { target?: unknown }) => {
    const target = ev.target as El | null;
    if (layer.__ctx && !(target && layer.__ctx.contains?.(target))) closeContextMenu(rt);
    const s = topSurface();
    if (!s || !target || s.v.tag === "dialog" || s.v.tag === "drawer" || s.v.tag === "sheet") return;
    const inside = s.el.contains?.(target) || (s.v.attrs.anchor && s.el.parentNode?.contains?.(target));
    if (!inside) rt.send(s.v.handlers.dismiss);
  };
  doc.addEventListener("keydown", onKey);
  doc.addEventListener("pointerdown", onDown);

  // ---- manifest: window title, menus, shortcuts and commands on the simulated desktop ----
  const unbind: (() => void)[] = [];
  const runCommand = (name: string, source: string) => {
    log("native-sdk.command", { name, source });
    if (typeof core.commandMsg === "function") {
      try { const m = core.commandMsg(new TextEncoder().encode(name)); if (m) { dispatchMany([m as Msg]); return; } } catch (e) { pushError(e, `commandMsg(${name})`); return; }
    }
    log("native-sdk.command.unmapped", { name, note: "the core has no commandMsg that maps this command to a Msg" });
  };
  if (host && opts.manifest) {
    const mf = opts.manifest;
    const wid = opts.windowId ?? "main";
    try {
      const title = mf.shell?.windows?.[0]?.title ?? mf.display_name;
      if (title && host.windows.get(wid)) host.windows.setTitle(wid, title);
      if (mf.menus?.length) {
        host.menu.setApplicationMenu(mf.menus.map((m) => ({
          label: m.title,
          submenu: m.items.map((i) => (i.separator ? { type: "separator" as const } : { label: i.label, accelerator: i.key ? accelOf(i.modifiers, i.key) : undefined, click: () => runCommand(i.command ?? i.label ?? "", "menu") })),
        })));
        log("native-sdk.manifest", { applied: "menus", count: mf.menus.length });
      }
      for (const s of mf.shortcuts ?? []) {
        const accel = accelOf(s.modifiers, s.key);
        if (host.shortcuts.register(accel, () => runCommand(s.id, "shortcut"))) unbind.push(() => host.shortcuts.unregister(accel));
        else log("native-sdk.manifest", { applied: "shortcut", id: s.id, accelerator: accel, result: "refused by the desktop" });
      }
    } catch (e) { log("native-sdk.manifest", { error: String((e as Error)?.message ?? e) }); }
  }

  const app: NativeApp = {
    el, root: wrapper,
    model: () => model,
    dispatch(msg, payload) { dispatchMany([typeof msg === "string" ? (makeMsg(msg, payload, fields) as Msg) : msg]); },
    tree: () => tree,
    errors: () => errors.slice(),
    issues: () => issues.slice(),
    log: () => logs.slice(),
    effects,
    snapshot: () => snapshotText({ tree, os, dark, errors, issues, effects, windowTitle: host?.windows.get(opts.windowId ?? "main")?.title ?? opts.manifest?.display_name ?? "", ready: !destroyed, unavailable: effects.unavailable() }),
    setDark(d) { dark = d; commit([]); },
    setOs(o) { os = o; rtMut.os = o; wrapper.setAttribute("data-os", o); commit([]); },
    setTheme(t) { themeOpts = { ...themeOpts, ...t }; commit([]); },
    reload(markup) {
      const s = typeof markup === "string" ? { source: markup, files: {} as Record<string, string>, entry: src.entry } : { source: markup.source, files: markup.files ?? {}, entry: markup.entry ?? src.entry };
      const next = loadMarkup(s.source, s.files, s.entry);
      if (next.errors.length || !next.root) {
        for (const e of next.errors) log("native-sdk.markup.error", { message: e.message, line: e.line, column: e.column, note: "kept the last good view" });
        return { ok: false, errors: next.errors };
      }
      loaded = next;
      issues.length = 0;
      commit([]);
      log("native-sdk.markup.reload", { note: "model and widget identity kept" });
      return { ok: true, errors: [] };
    },
    async flush() { for (let i = 0; i < 4; i++) await Promise.resolve(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      effects.dispose();
      doc.removeEventListener?.("keydown", onKey);
      doc.removeEventListener?.("pointerdown", onDown);
      for (const u of unbind) try { u(); } catch { /* ignore */ }
      patch(rt, view, tree ? [tree] : [], []);
      tree = null;
      if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      log("native-sdk.unmount", {});
    },
  };
  void display;
  return app;
}
