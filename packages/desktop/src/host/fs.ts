// The simulated file system: an in-memory tree per OS, kept in sessionStorage so a reload keeps the files.
// Errors carry Node-style `code`s. Nothing here touches the real machine.
import type { DesktopFs, DesktopOS, DirEntry, FsError, FsStat } from "../types.ts";
import { createPathApi, layoutFor } from "./pathlib.ts";

type DirNode = { d: true; m: number; c: Record<string, FsNode> };
type FileNode = { d: false; m: number; t?: string; b?: string };
type FsNode = DirNode | FileNode;

const MESSAGES: Record<string, string> = {
  ENOENT: "no such file or directory", EEXIST: "file already exists", EISDIR: "illegal operation on a directory",
  ENOTDIR: "not a directory", ENOTEMPTY: "directory not empty", EPERM: "operation not permitted", EINVAL: "invalid argument",
};
export function fsError(code: FsError["code"], syscall: string, path: string): FsError {
  const e = new Error(`${code}: ${MESSAGES[code]}, ${syscall} '${path}'`) as FsError;
  e.code = code; e.syscall = syscall; e.path = path;
  return e;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64); const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const bytesOf = (n: FileNode): Uint8Array => (n.t !== undefined ? encoder.encode(n.t) : n.b !== undefined ? fromBase64(n.b) : new Uint8Array(0));

// Windows file names: no < > : " | ? * or control characters, no trailing space or period, no reserved device names (also with an extension).
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
export function isValidWindowsName(name: string): boolean {
  if (/[<>:"|?*\u0000-\u001f]/.test(name)) return false;
  if (/[ .]$/.test(name)) return false;
  return !WIN_RESERVED.test(name.split(".")[0]);
}

const dir = (): DirNode => ({ d: true, m: Date.now(), c: {} });

export type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
export const FS_STORAGE_KEY = "shipvo.desktop.fs";

export type FsController = {
  fs: DesktopFs;
  /** Throws away every tree (all three OSes) and seeds them again. */
  reset(): void;
  /** Writes many files, creating folders as needed. Paths follow the current OS; `~` is the home folder. */
  seed(files: Record<string, string>): void;
  /** Turns any path into an absolute path for the current OS (relative paths start in the home folder). */
  resolve(p: string): string;
};

export function createFs(opts: { getOs: () => DesktopOS; app: string; storage?: StorageLike | null; storageKey?: string }): FsController {
  const key = opts.storageKey ?? FS_STORAGE_KEY;
  const storage = opts.storage ?? null;
  const trees: Partial<Record<DesktopOS, FsNode>> = {};
  let batching = 0;

  try {
    const raw = storage?.getItem(key);
    if (raw) { const parsed = JSON.parse(raw); for (const os of ["windows", "mac", "linux"] as const) if (parsed?.[os]?.d === true) trees[os] = parsed[os]; }
  } catch { /* unreadable storage: start from the seed */ }

  const save = () => {
    if (batching || !storage) return;
    try { storage.setItem(key, JSON.stringify(trees)); } catch { /* storage full or blocked: kept for this page only */ }
  };

  function seedTree(os: DesktopOS): DirNode {
    const root = dir();
    const l = layoutFor(os, opts.app);
    const api = createPathApi(os);
    const list = [l.home, l.desktop, l.documents, l.downloads, l.pictures, l.music, l.videos, l.appData, l.userData, l.temp];
    if (os === "windows") list.push("C:\\Windows", "C:\\Program Files", "C:\\Program Files (x86)");
    if (os === "mac") list.push("/Applications", "/Library", l.home + "/Library/Caches");
    if (os === "linux") list.push("/etc", "/opt", "/usr", "/var", l.home + "/.local/share", l.home + "/.cache");
    for (const p of list) {
      const { root: r, segs } = api.parse(p);
      let cur: DirNode = root;
      const keys = os === "windows" ? [r.slice(0, 2), ...segs] : segs;
      for (const k of keys) { cur = (cur.c[k] ??= dir()) as DirNode; }
    }
    return root;
  }
  const treeOf = (os: DesktopOS): DirNode => (trees[os] ??= seedTree(os)) as DirNode;

  const insensitive = () => opts.getOs() !== "linux";
  const checkName = (name: string, syscall: string, path: string) => { if (opts.getOs() === "windows" && !isValidWindowsName(name)) throw fsError("EINVAL", syscall, path); };
  function childKey(d: DirNode, name: string): string | null {
    if (Object.prototype.hasOwnProperty.call(d.c, name)) return name;
    if (!insensitive()) return null;
    const low = name.toLowerCase();
    for (const k of Object.keys(d.c)) if (k.toLowerCase() === low) return k;
    return null;
  }

  function resolve(p: string): string {
    const os = opts.getOs(); const api = createPathApi(os); const home = layoutFor(os, opts.app).home;
    let s = String(p);
    if (s === "~" || s.startsWith("~/") || s.startsWith("~\\")) s = home + s.slice(1);
    const abs = api.resolve(home, s);
    if (os === "windows" && abs.startsWith("\\")) return "C:" + abs;
    return abs;
  }
  function keysOf(p: string): string[] {
    const os = opts.getOs(); const api = createPathApi(os);
    const { root, segs } = api.parse(resolve(p));
    return os === "windows" ? [root.slice(0, 2), ...segs] : segs;
  }

  type Found = { node: FsNode | null; why?: "ENOENT" | "ENOTDIR" };
  function find(keys: string[]): Found {
    let n: FsNode = treeOf(opts.getOs());
    for (const k of keys) {
      if (!n.d) return { node: null, why: "ENOTDIR" };
      const ck = childKey(n, k);
      if (ck === null) return { node: null, why: "ENOENT" };
      n = n.c[ck];
    }
    return { node: n };
  }
  function need(p: string, syscall: string): FsNode {
    const f = find(keysOf(p));
    if (!f.node) throw fsError(f.why ?? "ENOENT", syscall, p);
    return f.node;
  }
  function needParentDir(keys: string[], p: string, syscall: string): DirNode {
    const f = find(keys.slice(0, -1));
    if (!f.node) throw fsError(f.why ?? "ENOENT", syscall, p);
    if (!f.node.d) throw fsError("ENOTDIR", syscall, p);
    return f.node;
  }

  const fs: DesktopFs = {
    readFile(path, encoding) {
      const n = need(path, "open");
      if (n.d) throw fsError("EISDIR", "read", path);
      const enc = encoding?.toLowerCase();
      if (!enc) return bytesOf(n);
      if (enc === "utf8" || enc === "utf-8") return n.t ?? decoder.decode(bytesOf(n));
      const bytes = bytesOf(n);
      if (enc === "base64") return toBase64(bytes);
      if (enc === "hex") return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      if (enc === "latin1" || enc === "binary" || enc === "ascii") return Array.from(bytes, (b) => String.fromCharCode(b)).join("");
      throw fsError("EINVAL", "read", path);
    },
    writeFile(path, data) {
      const keys = keysOf(path);
      if (!keys.length || (opts.getOs() === "windows" && keys.length === 1)) throw fsError("EISDIR", "open", path);
      const parent = needParentDir(keys, path, "open");
      const name = keys[keys.length - 1];
      const ck = childKey(parent, name);
      if (ck !== null && parent.c[ck].d) throw fsError("EISDIR", "open", path);
      if (ck === null) checkName(name, "open", path);
      const node: FileNode = { d: false, m: Date.now() };
      if (typeof data === "string") node.t = data; else node.b = toBase64(data);
      parent.c[ck ?? name] = node; parent.m = node.m;
      save();
    },
    readdir(path) {
      const n = need(path, "scandir");
      if (!n.d) throw fsError("ENOTDIR", "scandir", path);
      return Object.keys(n.c).sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : a < b ? -1 : 1))
        .map((name): DirEntry => ({ name, isDirectory: n.c[name].d }));
    },
    stat(path): FsStat | null {
      const f = find(keysOf(path));
      if (!f.node) return null;
      const n = f.node;
      return { isFile: !n.d, isDirectory: n.d, size: n.d ? 0 : n.t !== undefined ? encoder.encode(n.t).length : n.b !== undefined ? fromBase64(n.b).length : 0, mtimeMs: n.m };
    },
    mkdir(path, o) {
      const keys = keysOf(path);
      if (o?.recursive) {
        let cur = treeOf(opts.getOs()); let made = false;
        for (let i = 0; i < keys.length; i++) {
          const ck = childKey(cur, keys[i]);
          if (ck === null) { if (!(opts.getOs() === "windows" && i === 0)) checkName(keys[i], "mkdir", path); const nd = dir(); cur.c[keys[i]] = nd; cur = nd; made = true; continue; }
          const next = cur.c[ck];
          if (!next.d) throw fsError(i === keys.length - 1 ? "EEXIST" : "ENOTDIR", "mkdir", path);
          cur = next;
        }
        if (made) save();
        return;
      }
      if (!keys.length || find(keys).node) throw fsError("EEXIST", "mkdir", path);
      const parent = needParentDir(keys, path, "mkdir");
      checkName(keys[keys.length - 1], "mkdir", path);
      parent.c[keys[keys.length - 1]] = dir(); parent.m = Date.now();
      save();
    },
    rm(path, o) {
      const keys = keysOf(path);
      const f = find(keys);
      if (!f.node) throw fsError(f.why ?? "ENOENT", "rm", path);
      if (!keys.length || (opts.getOs() === "windows" && keys.length === 1)) throw fsError("EPERM", "rm", path);
      if (f.node.d && Object.keys(f.node.c).length && !o?.recursive) throw fsError("ENOTEMPTY", "rm", path);
      const parent = find(keys.slice(0, -1)).node as DirNode;
      const ck = childKey(parent, keys[keys.length - 1]) as string;
      delete parent.c[ck]; parent.m = Date.now();
      save();
    },
    rename(from, to) {
      const fk = keysOf(from); const tk = keysOf(to);
      const src = need(from, "rename");
      if (!fk.length) throw fsError("EPERM", "rename", from);
      const same = fk.length === tk.length && fk.every((k, i) => (insensitive() ? k.toLowerCase() === tk[i].toLowerCase() : k === tk[i]));
      if (same && fk.every((k, i) => k === tk[i])) return;
      if (src.d && tk.length > fk.length && fk.every((k, i) => (insensitive() ? k.toLowerCase() === tk[i].toLowerCase() : k === tk[i]))) throw fsError("EINVAL", "rename", to);
      if (!tk.length) throw fsError(src.d ? "ENOTEMPTY" : "EISDIR", "rename", to);
      const toParent = needParentDir(tk, to, "rename");
      const tname = tk[tk.length - 1];
      if (childKey(toParent, tname) === null) checkName(tname, "rename", to);
      const existingKey = childKey(toParent, tname);
      if (existingKey !== null && !same) {
        const ex = toParent.c[existingKey];
        if (!src.d && ex.d) throw fsError("EISDIR", "rename", to);
        if (src.d && !ex.d) throw fsError("ENOTDIR", "rename", to);
        if (ex.d && Object.keys(ex.c).length) throw fsError("ENOTEMPTY", "rename", to);
      }
      const fromParent = find(fk.slice(0, -1)).node as DirNode;
      const fromKey = childKey(fromParent, fk[fk.length - 1]) as string;
      delete fromParent.c[fromKey];
      if (existingKey !== null) delete toParent.c[existingKey];
      toParent.c[tname] = src; src.m = Date.now(); toParent.m = src.m; fromParent.m = src.m;
      save();
    },
    exists(path) { return find(keysOf(path)).node !== null; },
  };

  return {
    fs,
    resolve,
    reset() { for (const os of ["windows", "mac", "linux"] as const) delete trees[os]; try { storage?.removeItem(key); } catch { /* ignore */ } },
    seed(files) {
      batching++;
      try {
        const api = createPathApi(opts.getOs());
        for (const [p, content] of Object.entries(files)) {
          const abs = resolve(p);
          fs.mkdir(api.dirname(abs), { recursive: true });
          fs.writeFile(abs, content);
        }
      } finally { batching--; save(); }
    },
  };
}
