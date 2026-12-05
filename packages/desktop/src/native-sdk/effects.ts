// The interpreter for `Cmd` and `Sub` data (see core-shim.ts). It answers what a browser and the simulated desktop can answer
// honestly, and for everything else records a `native-sdk.effect.unavailable` entry and routes the `err` arm (when the command has
// one) with the reason `unsupported`. Nothing pretends to succeed. Erasable TypeScript only.
import type { DesktopHost } from "../types.ts";
import type { CmdData, SubData } from "./core-shim.ts";
import { display } from "./expr.ts";
import { lookupNativeSdkMock } from "./mocks.ts";

const enc = new TextEncoder();
const dec = new TextDecoder();

export type Clock = {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
};

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

/** A hand-driven clock for tests: `advance(ms)` fires due timers in order. */
export function fakeClock(start = 0): Clock & { advance(ms: number): void; pending(): number } {
  let t = start;
  let nextId = 1;
  const timers = new Map<number, { at: number; every: number; fn: () => void }>();
  return {
    now: () => t,
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { at: t + ms, every: 0, fn }); return id; },
    clearTimeout: (h) => { timers.delete(h as number); },
    setInterval: (fn, ms) => { const id = nextId++; timers.set(id, { at: t + ms, every: Math.max(1, ms), fn }); return id; },
    clearInterval: (h) => { timers.delete(h as number); },
    pending: () => timers.size,
    advance(ms: number) {
      const end = t + ms;
      for (;;) {
        let best: [number, { at: number; every: number; fn: () => void }] | null = null;
        for (const e of timers) if (e[1].at <= end && (!best || e[1].at < best[1].at)) best = e;
        if (!best) break;
        const [id, tm] = best;
        t = tm.at;
        if (tm.every) tm.at += tm.every; else timers.delete(id);
        tm.fn();
      }
      t = end;
    },
  };
}

export type MsgFields = Record<string, string>;

/**
 * Builds a Msg from an arm name and one payload. The arm's field name is not known at run time (it is in a TypeScript type that
 * is erased), so: `fields[arm]` names it when the app supplied `coreSource` or `msgFields`; a record payload is spread; and
 * otherwise the message answers any field read with the payload (`msg.id`, `msg.at`, `msg.edit`...). A Msg with no payload is
 * a plain `{ kind }`.
 */
export function makeMsg(arm: string, payload?: unknown, fields?: MsgFields): Record<string, unknown> {
  if (payload === undefined) return { kind: arm };
  const named = fields?.[arm];
  if (named) return { kind: arm, [named]: payload };
  const isRecord = typeof payload === "object" && payload !== null && !(payload instanceof Uint8Array) && !Array.isArray(payload);
  const rec = isRecord ? (payload as Record<string, unknown>) : null;
  // a record is spread into the Msg (fetch's { status, body }), unless it is itself a tagged value (a TextInputEvent)
  const target: Record<string, unknown> = rec && !("kind" in rec) ? { ...rec, kind: arm } : { kind: arm };
  return new Proxy(target, {
    get(t, k) {
      if (typeof k === "symbol") return (t as Record<symbol, unknown>)[k];
      if (k in t) return t[k];
      if (k === "toJSON") return () => ({ kind: arm, payload });
      if (k === "then" || k === "constructor") return undefined;
      return payload;
    },
    has: (t, k) => k in t,
  });
}

/** Reads the Msg arms out of a core's source text: `{ readonly kind: "toggle"; readonly id: number }` gives the field name and its type. */
export function deriveMsgShapes(coreSource: string): { fields: MsgFields; types: Record<string, string> } {
  const fields: MsgFields = {};
  const types: Record<string, string> = {};
  const re = /\{\s*(?:readonly\s+)?kind\s*:\s*"([A-Za-z0-9_]+)"((?:\s*;\s*(?:readonly\s+)?[A-Za-z0-9_]+\s*\??:\s*[^;{}]+)*)\s*;?\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(coreSource))) {
    const all = [...m[2].matchAll(/;\s*(?:readonly\s+)?([A-Za-z0-9_]+)\s*\??:\s*([^;{}]+)/g)];
    if (all.length === 1) { fields[m[1]] = all[0][1]; types[m[1]] = all[0][2].trim(); }
  }
  return { fields, types };
}

export function deriveMsgFields(coreSource: string): MsgFields {
  return deriveMsgShapes(coreSource).fields;
}

export type EffectEnv = {
  host: DesktopHost | null;
  clock: Clock;
  /** Delivers a Msg to the app. Called asynchronously, never inside `update`. */
  dispatch(msg: Record<string, unknown>): void;
  fields?: MsgFields;
  log(kind: string, detail?: Record<string, unknown>): void;
  /** Answers `Cmd.host(name, ...)` and `Cmd.request(name, payload)`: the stand-ins for the app's own native handlers. */
  mocks?: Record<string, (payload: unknown, ctx: { name: string }) => unknown | Promise<unknown>>;
  quit?(): void;
  fetch?: typeof fetch;
};

const text = (v: unknown): string => (typeof v === "string" ? v : v instanceof Uint8Array ? dec.decode(v) : display(v));
const bytes = (v: string): Uint8Array => enc.encode(v);
const keyOf = (v: unknown): string => text(v);

const REASONS: Record<string, string> = {
  readFileStream: "streamed file reads are not simulated",
  writeFileStream: "streamed file writes are not simulated",
  writeFileChunk: "streamed file writes are not simulated",
  writeFileClose: "streamed file writes are not simulated",
  "keyboard.sendChord": "sending keys to another app is not possible from a browser tab",
  "keyboard.accessStatus": "the OS accessibility grant does not exist here",
  spawn: "a browser tab cannot run subprocesses",
  audioPlay: "audio playback is not simulated", audioPause: "audio playback is not simulated", audioResume: "audio playback is not simulated",
  audioStop: "audio playback is not simulated", audioSeek: "audio playback is not simulated", audioSetVolume: "audio playback is not simulated",
  audioCaptureStart: "microphone and system audio capture are not simulated", audioCaptureStop: "microphone and system audio capture are not simulated",
  setDockPresence: "there is no Dock in the simulator for this call",
  launchAtLoginStatus: "launch at login is an OS registration", setLaunchAtLogin: "launch at login is an OS registration",
  imageLoad: "runtime image registration is not simulated", imageCancel: "runtime image registration is not simulated", imageUnregister: "runtime image registration is not simulated",
  channelOpen: "external-source channels are fed from native threads", channelClose: "external-source channels are fed from native threads",
  videoLoad: "platform video decode is not simulated", videoCtl: "platform video decode is not simulated",
  persist: "model persistence (the engine-owned store) is not simulated",
  "store.set": "the engine-owned record store is not simulated", "store.get": "the engine-owned record store is not simulated", "store.delete": "the engine-owned record store is not simulated",
  "store.scan": "the engine-owned record store is not simulated", "store.setMany": "the engine-owned record store is not simulated",
  "db.query": "relational SQLite is not simulated", "db.exec": "relational SQLite is not simulated",
};

type Route = Record<string, unknown>;

export type Effects = {
  /** Interprets one command (and nested batches). */
  run(c: CmdData | readonly CmdData[] | null | undefined): void;
  /** Makes the active subscriptions equal to `sub` (by key). */
  reconcile(sub: SubData | null | undefined): void;
  /** Stops every timer and subscription. */
  dispose(): void;
  /** Keys of live timers and shortcuts, for the snapshot. */
  active(): { delays: string[]; subs: string[] };
  /** Effects the simulator reported as unavailable, newest last (bounded). */
  unavailable(): { op: string; reason: string }[];
};

export function createEffects(env: EffectEnv): Effects {
  const delays = new Map<string, unknown>();
  const subs = new Map<string, { sig: string; stop: () => void }>();
  const secrets = new Map<string, Uint8Array>();
  const unavailable: { op: string; reason: string }[] = [];
  let disposed = false;

  const later = (fn: () => void) => { void Promise.resolve().then(() => { if (!disposed) fn(); }); };
  const send = (arm: string | undefined, payload?: unknown) => { if (arm) env.dispatch(makeMsg(arm, payload, env.fields)); };
  const reply = (route: Route | undefined, which: string, payload?: unknown) => later(() => send(route?.[which] as string | undefined, payload));
  const fail = (route: Route | undefined, reason: string) => reply(route, "err", bytes(reason));
  const routeOf = (v: unknown): Route | undefined => (v && typeof v === "object" && !(v instanceof Uint8Array) ? (v as Route) : undefined);
  const note = (op: string, reason: string) => {
    unavailable.push({ op, reason });
    if (unavailable.length > 50) unavailable.shift();
    env.log("native-sdk.effect.unavailable", { op, reason: `${reason}; reported to the app as an error where the command has an err arm` });
  };
  const fsOf = () => env.host?.fs ?? null;

  function run1(c: CmdData): void {
    const a = c.args;
    const op = c.$cmd;
    switch (op) {
      case "none": return;
      case "batch": for (const x of (a[0] as CmdData[]) ?? []) run1(x); return;
      case "now": { env.log("native-sdk.cmd", { op, arm: a[0], note: "answered from the page clock" }); later(() => send(a[0] as string, env.clock.now())); return; }
      case "delay": {
        const key = keyOf(a[0]);
        const old = delays.get(key);
        if (old !== undefined) env.clock.clearTimeout(old);
        env.log("native-sdk.cmd", { op, key, ms: a[1], arm: a[2] });
        delays.set(key, env.clock.setTimeout(() => { delays.delete(key); send(a[2] as string, env.clock.now()); }, Number(a[1]) || 0));
        return;
      }
      case "cancel": {
        const key = keyOf(a[0]);
        const h = delays.get(key);
        if (h !== undefined) { env.clock.clearTimeout(h); delays.delete(key); }
        env.log("native-sdk.cmd", { op, key });
        return;
      }
      case "readFile": case "writeFile": case "appendFile": case "statFile": case "deleteFile": return file(op, a);
      case "fetch": return doFetch(a);
      case "clipboardWrite": env.log("native-sdk.cmd", { op }); env.host?.clipboard.writeText(text(a[0])); if (!env.host) note(op, "no desktop host"); return;
      case "clipboardRead": {
        const r = routeOf(a[0]);
        if (!env.host) { note(op, "no desktop host"); fail(r, "unsupported"); return; }
        env.log("native-sdk.cmd", { op });
        reply(r, "ok", bytes(env.host.clipboard.readText()));
        return;
      }
      case "showNotification": {
        const n = (a[0] ?? {}) as Record<string, unknown>;
        if (!env.host) { note(op, "no desktop host"); return; }
        env.log("native-sdk.cmd", { op, title: text(n.title) });
        env.host.notifications.show({ id: n.id === undefined ? undefined : text(n.id), title: text(n.title), body: [n.subtitle, n.body].filter((x) => x !== undefined).map(text).join(" - ") });
        return;
      }
      case "openExternalUrl": if (!env.host) return note(op, "no desktop host"); env.log("native-sdk.cmd", { op, url: text(a[0]) }); void env.host.shell.openExternal(text(a[0])); return;
      case "revealPath": if (!env.host) return note(op, "no desktop host"); env.log("native-sdk.cmd", { op, path: text(a[0]) }); env.host.shell.showItemInFolder(text(a[0])); return;
      case "credentials.set": { const r = routeOf(a[2]); secrets.set(text(a[0]), a[1] instanceof Uint8Array ? a[1] : bytes(text(a[1]))); env.log("native-sdk.cmd", { op, key: text(a[0]), note: "kept in memory only, never persisted" }); reply(r, "ok"); return; }
      case "credentials.get": { const r = routeOf(a[1]); const v = secrets.get(text(a[0])); env.log("native-sdk.cmd", { op, key: text(a[0]), hit: Boolean(v) }); if (v) reply(r, "ok", v); else reply(r, "miss"); return; }
      case "credentials.delete": { const r = routeOf(a[1]); secrets.delete(text(a[0])); env.log("native-sdk.cmd", { op, key: text(a[0]) }); reply(r, "ok"); return; }
      case "formatLocalTime": {
        const r = routeOf(a[2]);
        const style = text(a[1]);
        const d = new Date(Number(a[0]));
        const loc = env.host?.locale;
        const opts: Intl.DateTimeFormatOptions = style === "date" ? { dateStyle: "medium" } : style === "time" ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" };
        env.log("native-sdk.cmd", { op, style, note: "formatted with Intl in the browser's time zone" });
        reply(r, "ok", bytes(new Intl.DateTimeFormat(loc, opts).format(d)));
        return;
      }
      case "showWindow": case "hideWindow": {
        const w = env.host?.windows;
        if (!w) return note(op, "no desktop host");
        const id = text(a[0]);
        env.log("native-sdk.cmd", { op, label: id });
        if (w.get(id)) { if (op === "showWindow") w.show(id); else w.hide(id); } else note(op, `window "${id}" does not exist; model-declared secondary windows are not simulated`);
        return;
      }
      case "quitApp": env.log("native-sdk.cmd", { op }); if (env.quit) env.quit(); else void env.host?.windows.closeAll(); return;
      case "host": case "request": return appHost(op, a);
      default: {
        const reason = REASONS[op] ?? "this command has no simulator answer";
        // route: the last object argument is the route for most commands
        const r = [...a].reverse().map(routeOf).find((x) => x && ("err" in x || "ok" in x || "event" in x));
        note(op, reason);
        if (r?.err) fail(r, "unsupported");
        else if (r?.event) reply(r, "event", { state: bytes("unsupported") });
      }
    }
  }

  function file(op: string, a: readonly unknown[]): void {
    const fs = fsOf();
    const routeArg = op === "readFile" || op === "statFile" || op === "deleteFile" ? a[1] : a[2];
    const r = routeOf(routeArg);
    if (!fs) { note(op, "no desktop host (its simulated file system answers these)"); fail(r, "unsupported"); return; }
    const path = text(a[0]);
    env.log("native-sdk.cmd", { op, path, note: "answered by the simulated file system" });
    const reason = (e: unknown) => ((e as { code?: string }).code === "ENOENT" ? "not_found" : "io_failed");
    later(() => {
      try {
        switch (op) {
          case "readFile": send(r?.ok as string, fs.readFile(path) as Uint8Array); break;
          case "writeFile": case "appendFile": {
            const data = a[1] instanceof Uint8Array ? a[1] : bytes(text(a[1]));
            const dir = env.host!.paths.dirname(path);
            if (dir && !fs.exists(dir)) fs.mkdir(dir, { recursive: true });
            if (op === "appendFile" && fs.exists(path)) {
              const old = fs.readFile(path) as Uint8Array;
              const all = new Uint8Array(old.length + data.length);
              all.set(old, 0); all.set(data, old.length);
              fs.writeFile(path, all);
            } else fs.writeFile(path, data);
            send(r?.ok as string);
            break;
          }
          case "statFile": { const s = fs.stat(path); send(r?.ok as string, s ? { exists: true, size: s.size, mtimeMs: s.mtimeMs } : { exists: false, size: 0, mtimeMs: 0 }); break; }
          case "deleteFile": { if (!fs.exists(path)) { send(r?.err as string, bytes("not_found")); break; } fs.rm(path); send(r?.ok as string); break; }
        }
      } catch (e) { send(r?.err as string, bytes(reason(e))); }
    });
  }

  function doFetch(a: readonly unknown[]): void {
    const r = routeOf(a[1]);
    const f = env.fetch ?? (globalThis as { fetch?: typeof fetch }).fetch;
    if (r?.line) { note("fetch", "line-streamed fetch is not simulated; use a buffered fetch"); fail(r, "unsupported"); return; }
    if (!f) { note("fetch", "no fetch in this page"); fail(r, "unsupported"); return; }
    const spec = a[0];
    const o = (typeof spec === "object" && spec !== null && !(spec instanceof Uint8Array) ? spec : { url: spec }) as Record<string, unknown>;
    const url = text(o.url);
    env.log("native-sdk.cmd", { op: "fetch", url, method: o.method ? text(o.method) : "GET", note: "performed by the browser, subject to CORS" });
    const key = r?.key !== undefined ? keyOf(r.key) : "";
    void f(url, { method: o.method ? text(o.method) : undefined, body: o.body instanceof Uint8Array ? (o.body as BodyInit) : o.body === undefined ? undefined : text(o.body) })
      .then(async (res) => { const body = new Uint8Array(await res.arrayBuffer()); if (!disposed) send(r?.ok as string, { status: res.status, body }); })
      .catch(() => { if (!disposed) send(r?.err as string, bytes("failed")); void key; });
  }

  function appHost(op: string, a: readonly unknown[]): void {
    const name = text(a[0]);
    const route = op === "request" ? routeOf(a[2]) : undefined;
    const mock = env.mocks?.[name] ?? lookupNativeSdkMock(name);
    if (!mock) {
      note(`${op}:${name}`, `the app's native handler "${name}" has no simulator mock; pass it in mountNativeApp({ mocks })`);
      fail(route, "not_available");
      return;
    }
    env.log("native-sdk.cmd", { op, name, note: "answered by a user mock" });
    const payload = op === "request" ? a[1] : a.slice(1);
    void Promise.resolve()
      .then(() => mock(payload, { name }))
      .then((v) => { if (route && !disposed) send(route.ok as string, v === undefined ? undefined : v instanceof Uint8Array || typeof v === "number" || typeof v === "string" ? v : v); })
      .catch((e) => { if (route && !disposed) send(route.err as string, bytes(String((e as Error)?.message ?? e))); });
  }

  // ---- subscriptions ----
  function flatten(s: SubData | null | undefined, out: SubData[]): void {
    if (!s || s.$sub === "none") return;
    if (s.$sub === "batch") { for (const x of s.list) flatten(x, out); return; }
    out.push(s);
  }

  function reconcile(sub: SubData | null | undefined): void {
    const want = new Map<string, SubData>();
    const flat: SubData[] = [];
    flatten(sub, flat);
    for (const s of flat) want.set(`${s.$sub}:${s.$sub === "timer" ? keyOf(s.key) : keyOf((s as { id: unknown }).id)}`, s);
    for (const [k, cur] of [...subs]) {
      const w = want.get(k);
      if (!w || sigOf(w) !== cur.sig) { cur.stop(); subs.delete(k); env.log("native-sdk.sub", { op: "stop", key: k }); }
    }
    for (const [k, s] of want) {
      if (subs.has(k)) continue;
      const stop = s.$sub === "timer" ? startTimer(k, s) : startShortcut(k, s as Extract<SubData, { $sub: "globalShortcut" }>);
      subs.set(k, { sig: sigOf(s), stop });
    }
  }
  const sigOf = (s: SubData): string => (s.$sub === "timer" ? `${s.ms}|${s.arm}` : s.$sub === "globalShortcut" ? `${JSON.stringify(s.binding, (_k, v) => (v instanceof Uint8Array ? dec.decode(v) : v))}|${s.arm}` : "");

  function startTimer(key: string, s: Extract<SubData, { $sub: "timer" }>): () => void {
    env.log("native-sdk.sub", { op: "start", key, ms: s.ms, arm: s.arm });
    const h = env.clock.setInterval(() => send(s.arm, env.clock.now()), Math.max(1, Number(s.ms) || 1));
    return () => env.clock.clearInterval(h);
  }

  function startShortcut(key: string, s: Extract<SubData, { $sub: "globalShortcut" }>): () => void {
    const id = bytes(text(s.id));
    const b = s.binding as Record<string, unknown>;
    const k = text(b.key);
    const accel = [b.primary ? "CmdOrCtrl" : "", b.command ? "Cmd" : "", b.control ? "Ctrl" : "", b.option ? "Alt" : "", b.shift ? "Shift" : "", k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1)].filter(Boolean).join("+");
    const state = (st: string) => send(s.arm, { id, state: bytes(st) });
    if (!env.host) { note("Sub.globalShortcut", "no desktop host"); later(() => state("unsupported")); return () => {}; }
    env.log("native-sdk.sub", { op: "start", key, accelerator: accel, note: "registered as a page-scoped shortcut on the simulated desktop; real global shortcuts work while another app has focus" });
    const ok = env.host.shortcuts.register(accel, () => { state("pressed"); later(() => state("released")); });
    later(() => state(ok ? "registered" : "conflict"));
    return () => { if (ok) env.host!.shortcuts.unregister(accel); };
  }

  return {
    run(c) {
      if (!c) return;
      if (Array.isArray(c)) { for (const x of c) run1(x as CmdData); return; }
      run1(c as CmdData);
    },
    reconcile,
    dispose() {
      disposed = true;
      for (const h of delays.values()) env.clock.clearTimeout(h);
      delays.clear();
      for (const s of subs.values()) s.stop();
      subs.clear();
    },
    active: () => ({ delays: [...delays.keys()], subs: [...subs.keys()] }),
    unavailable: () => unavailable.slice(),
  };
}
