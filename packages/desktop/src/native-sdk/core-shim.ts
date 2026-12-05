// A browser stand-in for the `@native-sdk/core` package an app's `src/core.ts` imports (https://native-sdk.dev/docs/typescript).
// In the real SDK the core is compiled to native code and these calls are compile-time intrinsics; here they build plain data
// that `effects.ts` interprets after each commit. Alias `@native-sdk/core`, `@native-sdk/core/text` and `@native-sdk/core/events`
// to this file in the app's bundler. Erasable TypeScript only.

export type Bytes = Uint8Array;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** UTF-8 bytes of a string (the real intrinsic is folded at compile time). */
export function utf8Bytes(text: string): Uint8Array {
  return enc.encode(text);
}

/** ASCII bytes. Throws RangeError for non-ASCII text, as the real one does under node. */
export function asciiBytes(text: string): Uint8Array {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 127) throw new RangeError(`asciiBytes: non-ASCII character at ${i}`);
  return enc.encode(text);
}

/** Not part of the SDK: the simulator's way to read bytes back as text. */
export function bytesToString(bytes: Uint8Array): string {
  return dec.decode(bytes);
}

/** The route of an effect: the Msg arms (string literals) that receive its results. */
export type Route = { readonly key?: string | number | Uint8Array; readonly ok?: string; readonly err?: string; readonly line?: string; readonly exit?: string; readonly event?: string; readonly miss?: string; readonly [k: string]: unknown };

/** One effect, as data. `args` are exactly what the app passed. */
export type CmdData = { readonly $cmd: string; readonly args: readonly unknown[] };
// `Msg` is a phantom parameter, as in the real package.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export type Cmd<Msg = unknown> = CmdData;

const cmd = (name: string) => (...args: unknown[]): CmdData => Object.freeze({ $cmd: name, args: Object.freeze(args) });

export const Cmd = {
  none: Object.freeze({ $cmd: "none", args: Object.freeze([]) }) as CmdData,
  now: cmd("now"),
  delay: cmd("delay"),
  batch: (list: readonly CmdData[]): CmdData => Object.freeze({ $cmd: "batch", args: Object.freeze([list]) }),
  cancel: cmd("cancel"),
  readFile: cmd("readFile"),
  writeFile: cmd("writeFile"),
  appendFile: cmd("appendFile"),
  statFile: cmd("statFile"),
  deleteFile: cmd("deleteFile"),
  readFileStream: cmd("readFileStream"),
  writeFileStream: cmd("writeFileStream"),
  writeFileChunk: cmd("writeFileChunk"),
  writeFileClose: cmd("writeFileClose"),
  fetch: cmd("fetch"),
  clipboardWrite: cmd("clipboardWrite"),
  clipboardRead: cmd("clipboardRead"),
  showNotification: cmd("showNotification"),
  openExternalUrl: cmd("openExternalUrl"),
  revealPath: cmd("revealPath"),
  credentials: { set: cmd("credentials.set"), get: cmd("credentials.get"), delete: cmd("credentials.delete") },
  keyboard: { sendChord: cmd("keyboard.sendChord"), accessStatus: cmd("keyboard.accessStatus") },
  formatLocalTime: cmd("formatLocalTime"),
  spawn: cmd("spawn"),
  audioPlay: cmd("audioPlay"),
  audioPause: cmd("audioPause"),
  audioResume: cmd("audioResume"),
  audioStop: cmd("audioStop"),
  audioSeek: cmd("audioSeek"),
  audioSetVolume: cmd("audioSetVolume"),
  showWindow: cmd("showWindow"),
  hideWindow: cmd("hideWindow"),
  quitApp: cmd("quitApp"),
  setDockPresence: cmd("setDockPresence"),
  launchAtLoginStatus: cmd("launchAtLoginStatus"),
  setLaunchAtLogin: cmd("setLaunchAtLogin"),
  imageLoad: cmd("imageLoad"),
  imageCancel: cmd("imageCancel"),
  imageUnregister: cmd("imageUnregister"),
  channelOpen: cmd("channelOpen"),
  channelClose: cmd("channelClose"),
  audioCaptureStart: cmd("audioCaptureStart"),
  audioCaptureStop: cmd("audioCaptureStop"),
  videoLoad: cmd("videoLoad"),
  videoCtl: cmd("videoCtl"),
  persist: cmd("persist"),
  store: { set: cmd("store.set"), get: cmd("store.get"), delete: cmd("store.delete"), scan: cmd("store.scan"), setMany: cmd("store.setMany") },
  db: { query: cmd("db.query"), exec: cmd("db.exec") },
  host: cmd("host"),
  request: cmd("request"),
};

/** One declared subscription, as data. */
export type SubData =
  | { readonly $sub: "none" }
  | { readonly $sub: "batch"; readonly list: readonly SubData[] }
  | { readonly $sub: "timer"; readonly key: string | number | Uint8Array; readonly ms: number; readonly arm: string }
  | { readonly $sub: "globalShortcut"; readonly id: string | Uint8Array; readonly binding: Record<string, unknown>; readonly arm: string };
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export type Sub<Msg = unknown> = SubData;

export const Sub = {
  none: Object.freeze({ $sub: "none" }) as SubData,
  batch: (list: readonly SubData[]): SubData => Object.freeze({ $sub: "batch", list }),
  timer: (key: string | number | Uint8Array, ms: number, arm: string): SubData => Object.freeze({ $sub: "timer", key, ms, arm }),
  globalShortcut: (id: string | Uint8Array, binding: Record<string, unknown>, arm: string): SubData => Object.freeze({ $sub: "globalShortcut", id, binding, arm }),
};

/** Builds a secondary-window descriptor (`windows(model)`). The simulator does not open model-declared windows. */
export function windowDescriptor<T extends Record<string, unknown>>(d: T): T {
  return d;
}

// ---- the small slice of `@native-sdk/core/text` the simulator can answer ----
// The real module is a byte-splice engine with caret, selection and IME state. The event field names below are NOT documented in
// the pages we studied; they are the simulator's own, and the markup runtime emits exactly these. Treat as an approximation.

export type TextInputEvent =
  | { readonly kind: "insert_text"; readonly text: Uint8Array }
  | { readonly kind: "delete_backward" }
  | { readonly kind: "delete_forward" }
  | { readonly kind: "clear" }
  | { readonly kind: string; readonly [k: string]: unknown };

/** Applies an edit to a whole text (append / backspace / clear). Caret and selection are not modelled. */
export function applyTextInputEvent(text: Uint8Array, event: TextInputEvent): Uint8Array {
  switch (event.kind) {
    case "insert_text": {
      const add = (event as { text: Uint8Array }).text;
      const out = new Uint8Array(text.length + add.length);
      out.set(text, 0);
      out.set(add, text.length);
      return out;
    }
    case "delete_backward": {
      if (text.length === 0) return text;
      let end = text.length - 1;
      while (end > 0 && (text[end] & 0xc0) === 0x80) end--; // step back over UTF-8 continuation bytes
      return text.slice(0, end);
    }
    case "clear": return new Uint8Array(0);
    default: return text;
  }
}

export function containsIgnoreCase(haystack: Uint8Array, needle: Uint8Array): boolean {
  return dec.decode(haystack).toLowerCase().includes(dec.decode(needle).toLowerCase());
}

/** One-based comma lists and inclusive ranges: "5, 9-11". Returns null when invalid. */
export function parseCodeLineNumberSpec(spec: string | Uint8Array): number[] | null {
  const s = typeof spec === "string" ? spec : dec.decode(spec);
  const out = new Set<number>();
  for (const part of s.split(",")) {
    const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < a || b > 128) return null;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return [...out].sort((x, y) => x - y);
}

export function textClipboardRange(text: Uint8Array, start: number, end: number): Uint8Array {
  const a = Math.max(0, Math.min(start, end));
  const b = Math.min(text.length, Math.max(start, end));
  return text.slice(a, b);
}
