// Structured-clone-compatible transport for IPC. Electron copies `send`, `invoke`, `handle` and `webContents.send`
// arguments with the Structured Clone Algorithm: Date, Map, Set, ArrayBuffer, typed arrays, BigInt, RegExp and
// `undefined` survive, and functions or Symbols throw. The relay carries JSON, so `encode` turns those values into
// tagged objects and `decode` turns them back. Browser-side file: no Node imports. The page script holds a copy of the
// same rules (main-host/page-script.mjs); a test checks that the two agree.

export const TAG = "$shipvo";

function dataCloneError(what: string): Error {
  const err = new Error(`${what} could not be cloned.`);
  err.name = "DataCloneError";
  return err;
}
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const TYPED = ["Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array", "DataView"];

/** Throws `DataCloneError` for a value the Structured Clone Algorithm refuses; otherwise returns a JSON-safe value. */
export function encode(value: unknown, ancestors: unknown[] = []): unknown {
  switch (typeof value) {
    case "undefined": return { [TAG]: "undefined" };
    case "function": throw dataCloneError(String(value).slice(0, 60) || "A function");
    case "symbol": throw dataCloneError("A Symbol");
    case "bigint": return { [TAG]: "bigint", v: value.toString() };
    case "number": return Number.isFinite(value) && !Object.is(value, -0) ? value : { [TAG]: "number", v: Object.is(value, -0) ? "-0" : String(value) };
    case "string": case "boolean": return value;
  }
  if (value === null) return null;
  const obj = value as object;
  if (ancestors.includes(obj)) throw dataCloneError("A circular structure");
  const next = [...ancestors, obj];
  if (obj instanceof Date) return { [TAG]: "Date", v: obj.getTime() };
  if (obj instanceof RegExp) return { [TAG]: "RegExp", source: obj.source, flags: obj.flags };
  if (obj instanceof Map) return { [TAG]: "Map", v: [...obj].map(([k, v]) => [encode(k, next), encode(v, next)]) };
  if (obj instanceof Set) return { [TAG]: "Set", v: [...obj].map((v) => encode(v, next)) };
  if (obj instanceof ArrayBuffer) return { [TAG]: "ArrayBuffer", b64: toBase64(new Uint8Array(obj)) };
  if (ArrayBuffer.isView(obj)) {
    const name = (obj.constructor as { name: string }).name;
    const type = TYPED.includes(name) ? name : "Uint8Array"; // a Buffer arrives as a Uint8Array, as it does in Electron
    return { [TAG]: "view", type, b64: toBase64(new Uint8Array(obj.buffer, obj.byteOffset, obj.byteLength)) };
  }
  if (obj instanceof Error) return { [TAG]: "Error", name: obj.name, message: obj.message };
  if (Array.isArray(obj)) return obj.map((v) => encode(v, next));
  if (obj instanceof Promise || obj instanceof WeakMap || obj instanceof WeakSet) throw dataCloneError("A " + (obj as object).constructor.name);
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null && typeof (obj as { nodeType?: unknown }).nodeType === "number") throw dataCloneError("A DOM object");
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) out[key] = encode((obj as Record<string, unknown>)[key], next);
  return TAG in out ? { [TAG]: "object", v: out } : out;
}

/** The inverse of `encode`. */
export function decode(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(decode);
  const o = value as Record<string, any>;
  const tag = o[TAG];
  if (tag === undefined) { const out: Record<string, unknown> = {}; for (const k of Object.keys(o)) out[k] = decode(o[k]); return out; }
  switch (tag) {
    case "undefined": return undefined;
    case "bigint": return BigInt(o.v);
    case "number": return Number(o.v);
    case "Date": return new Date(o.v);
    case "RegExp": return new RegExp(o.source, o.flags);
    case "Map": return new Map((o.v as unknown[][]).map(([k, v]) => [decode(k), decode(v)]));
    case "Set": return new Set((o.v as unknown[]).map(decode));
    case "ArrayBuffer": { const b = fromBase64(o.b64); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
    case "view": {
      const bytes = fromBase64(o.b64);
      const Ctor = (globalThis as any)[o.type];
      return o.type === "DataView" ? new DataView(bytes.buffer) : new Ctor(bytes.buffer, 0, bytes.byteLength / (Ctor.BYTES_PER_ELEMENT || 1));
    }
    case "Error": { const e = new Error(o.message); e.name = o.name; return e; }
    case "object": { const out: Record<string, unknown> = {}; for (const k of Object.keys(o.v)) out[k] = decode(o.v[k]); return out; }
    default: return o;
  }
}

/** Throws `DataCloneError` when the arguments cannot cross to the other side. */
export function assertCloneable(args: unknown[]): void { encode(args); }
