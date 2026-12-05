import { host, logEvent, pathString, state } from "./_host.ts";
import { BaseDirectory, baseDirPath, withBase } from "./_dirs.ts";
import { desktopFsError } from "./_fserr.ts";
import { need, needPath } from "./_caps.ts";
import { Resource } from "./core.ts";

export { BaseDirectory };

export type BaseDirOptions = { baseDir?: number };
export type ReadDirOptions = BaseDirOptions;
export type ReadFileOptions = BaseDirOptions & { encoding?: string };
export type WriteFileOptions = BaseDirOptions & { append?: boolean; create?: boolean; createNew?: boolean; mode?: number };
export type MkdirOptions = BaseDirOptions & { mode?: number; recursive?: boolean };
export type RemoveOptions = BaseDirOptions & { recursive?: boolean };
export type RenameOptions = { oldPathBaseDir?: number; newPathBaseDir?: number };
export type CopyFileOptions = { fromPathBaseDir?: number; toPathBaseDir?: number };
export type ExistsOptions = BaseDirOptions;
export type StatOptions = BaseDirOptions;
export type OpenOptions = BaseDirOptions & {
  read?: boolean; write?: boolean; append?: boolean; truncate?: boolean; create?: boolean; createNew?: boolean; mode?: number;
};
export type DirEntry = { name: string; isDirectory: boolean; isFile: boolean; isSymlink: boolean };
export type FileInfo = {
  isFile: boolean; isDirectory: boolean; isSymlink: boolean; size: number;
  mtime: Date | null; atime: Date | null; birthtime: Date | null; readonly: boolean;
  fileAttributes: number | null; dev: number | null; ino: number | null; mode: number | null;
  nlink: number | null; uid: number | null; gid: number | null; rdev: number | null;
  blksize: number | null; blocks: number | null;
};
export const SeekMode = { Start: 0, Current: 1, End: 2 } as const;
export type SeekMode = (typeof SeekMode)[keyof typeof SeekMode];

const enc = new TextEncoder();

/** `fs:allow-read-text-file` and `plugin:fs|read_text_file` for the op `read-text-file`. */
function perm(op: string): [string, string] {
  return [`fs:allow-${op}`, `plugin:fs|${op.replace(/-/g, "_")}`];
}
/** Check the permission and the scope; return the absolute path. */
function resolve(op: string, path: string | URL, baseDir?: number): string {
  const [permission, command] = perm(op);
  need(permission, command);
  const p = withBase(pathString(path), baseDir);
  needPath(permission, command, p, baseDirPath);
  return p;
}
function bytesOf(v: string | Uint8Array): Uint8Array {
  return typeof v === "string" ? enc.encode(v) : v;
}
function truthy(v: unknown): boolean {
  return typeof v === "function" ? Boolean((v as () => unknown)()) : Boolean(v);
}
function run<T>(path: string, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    throw desktopFsError(err, path);
  }
}
function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}
function readBytes(p: string): Uint8Array {
  const r = host().fs.readFile(p);
  return typeof r === "string" ? enc.encode(r) : r;
}

// ---- watching: events come from this plugin's own writes ----
type Watcher = { paths: string[]; recursive: boolean; cb: (e: WatchEvent) => void };
export type WatchEvent = { type: unknown; paths: string[]; attrs: unknown };
function watchers(): Set<Watcher> {
  const bag = state().bag;
  return (bag.fsWatchers ??= new Set<Watcher>()) as Set<Watcher>;
}
function notify(type: unknown, ...paths: string[]): void {
  const h = host();
  for (const w of [...watchers()]) {
    const hit = paths.some((p) =>
      w.paths.some((root) => p === root || h.paths.dirname(p) === root || (w.recursive && p.startsWith(root + h.paths.sep))),
    );
    if (hit) w.cb({ type, paths, attrs: {} });
  }
}

export async function readTextFile(path: string | URL, options?: ReadFileOptions): Promise<string> {
  const p = resolve("read-text-file", path, options?.baseDir);
  return run(p, () => new TextDecoder(options?.encoding ?? "utf-8").decode(readBytes(p)));
}

export async function readFile(path: string | URL, options?: BaseDirOptions): Promise<Uint8Array> {
  const p = resolve("read-file", path, options?.baseDir);
  return run(p, () => readBytes(p));
}

export async function readTextFileLines(path: string | URL, options?: BaseDirOptions): Promise<AsyncIterableIterator<string>> {
  const p = resolve("read-text-file", path, options?.baseDir);
  const lines = run(p, () => new TextDecoder().decode(readBytes(p))).split(/\r?\n/);
  let i = 0;
  const it = {
    async next() {
      return i < lines.length ? { value: lines[i++], done: false } : { value: undefined, done: true };
    },
    [Symbol.asyncIterator]() {
      return it;
    },
  };
  return it as unknown as AsyncIterableIterator<string>;
}

function store(p: string, data: Uint8Array, options: WriteFileOptions | undefined): void {
  const fs = host().fs;
  const exists = fs.exists(p);
  if (options?.createNew && exists) throw Object.assign(new Error("file exists"), { code: "EEXIST" });
  if (options?.create === false && !exists) throw Object.assign(new Error("no such file"), { code: "ENOENT" });
  fs.writeFile(p, options?.append && exists ? concat(readBytes(p), data) : data);
  notify(exists ? { modify: { kind: "data", mode: "content" } } : { create: { kind: "file" } }, p);
}

export async function writeFile(path: string | URL, data: Uint8Array | ReadableStream<Uint8Array>, options?: WriteFileOptions): Promise<void> {
  const p = resolve("write-file", path, options?.baseDir);
  let bytes: Uint8Array;
  if (data instanceof Uint8Array) bytes = data;
  else {
    const chunks: Uint8Array[] = [];
    const reader = (data as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    bytes = chunks.reduce((a, c) => concat(a, c), new Uint8Array(0));
  }
  run(p, () => store(p, bytes, options));
}

export async function writeTextFile(path: string | URL, data: string, options?: WriteFileOptions): Promise<void> {
  const p = resolve("write-text-file", path, options?.baseDir);
  run(p, () => store(p, enc.encode(data), options));
}

export async function readDir(path: string | URL, options?: ReadDirOptions): Promise<DirEntry[]> {
  const p = resolve("read-dir", path, options?.baseDir);
  return run(p, () =>
    host().fs.readdir(p).map((e) => {
      const isDirectory = truthy((e as { isDirectory: unknown }).isDirectory);
      return { name: e.name, isDirectory, isFile: !isDirectory, isSymlink: false };
    }),
  );
}

export async function mkdir(path: string | URL, options?: MkdirOptions): Promise<void> {
  const p = resolve("mkdir", path, options?.baseDir);
  run(p, () => host().fs.mkdir(p, { recursive: options?.recursive }));
  notify({ create: { kind: "folder" } }, p);
}

export async function remove(path: string | URL, options?: RemoveOptions): Promise<void> {
  const p = resolve("remove", path, options?.baseDir);
  const st = host().fs.stat(p);
  run(p, () => host().fs.rm(p, { recursive: options?.recursive }));
  notify({ remove: { kind: st && truthy(st.isDirectory) ? "folder" : "file" } }, p);
}

export async function rename(oldPath: string | URL, newPath: string | URL, options?: RenameOptions): Promise<void> {
  const a = resolve("rename", oldPath, options?.oldPathBaseDir);
  const b = resolve("rename", newPath, options?.newPathBaseDir);
  run(a, () => host().fs.rename(a, b));
  notify({ modify: { kind: "rename", mode: "both" } }, a, b);
}

export async function copyFile(from: string | URL, to: string | URL, options?: CopyFileOptions): Promise<void> {
  const a = resolve("copy-file", from, options?.fromPathBaseDir);
  const b = resolve("copy-file", to, options?.toPathBaseDir);
  run(a, () => {
    host().fs.writeFile(b, host().fs.readFile(a));
    logEvent("fs.copy", { from: a, to: b });
  });
  notify({ create: { kind: "file" } }, b);
}

export async function exists(path: string | URL, options?: ExistsOptions): Promise<boolean> {
  return host().fs.exists(resolve("exists", path, options?.baseDir));
}

function info(p: string, op: string): FileInfo {
  const s = run(p, () => host().fs.stat(p));
  if (!s) throw desktopFsError({ code: "ENOENT" }, p);
  const isDirectory = truthy(s.isDirectory);
  const isFile = truthy(s.isFile);
  const win = host().os === "windows";
  const mtime = new Date(s.mtimeMs);
  void op;
  return {
    isFile, isDirectory, isSymlink: false, size: s.size,
    mtime, atime: mtime, birthtime: mtime, readonly: false,
    fileAttributes: win ? (isDirectory ? 16 : 32) : null,
    dev: win ? null : 1, ino: win ? null : 1,
    mode: win ? null : isDirectory ? 0o40755 : 0o100644,
    nlink: win ? null : 1, uid: win ? null : 1000, gid: win ? null : 1000, rdev: win ? null : 0,
    blksize: win ? null : 4096, blocks: win ? null : Math.ceil(s.size / 512),
  };
}

export async function stat(path: string | URL, options?: StatOptions): Promise<FileInfo> {
  const p = resolve("stat", path, options?.baseDir);
  return info(p, "stat");
}

export async function lstat(path: string | URL, options?: StatOptions): Promise<FileInfo> {
  const p = resolve("lstat", path, options?.baseDir);
  return info(p, "lstat");
}

export async function truncate(path: string | URL, len?: number, options?: BaseDirOptions): Promise<void> {
  const p = resolve("truncate", path, options?.baseDir);
  run(p, () => {
    const bytes = readBytes(p);
    const n = len ?? 0;
    host().fs.writeFile(p, n <= bytes.length ? bytes.slice(0, n) : concat(bytes, new Uint8Array(n - bytes.length)));
  });
  notify({ modify: { kind: "data", mode: "content" } }, p);
}

function folderSize(p: string): number {
  const h = host();
  const s = h.fs.stat(p);
  if (!s) throw Object.assign(new Error("no such file"), { code: "ENOENT" });
  if (!truthy(s.isDirectory)) return s.size;
  return h.fs.readdir(p).reduce((n, e) => n + folderSize(h.paths.join(p, e.name)), 0);
}

/** The size of a file, or of a folder and everything in it. */
export async function size(path: string | URL, options?: StatOptions): Promise<number> {
  const p = resolve("size", path, options?.baseDir);
  return run(p, () => folderSize(p));
}

/** An open file. Reads and writes go to the simulated file system. */
export class FileHandle extends Resource {
  #path: string;
  #pos = 0;
  #opts: OpenOptions;
  constructor(rid: number, path: string, opts: OpenOptions) {
    super(rid);
    this.#path = path;
    this.#opts = opts;
  }
  async read(buffer: Uint8Array): Promise<number | null> {
    if (this.#opts.read === false) throw desktopFsError({ code: "EPERM" }, this.#path);
    const all = run(this.#path, () => readBytes(this.#path));
    if (this.#pos >= all.length) return null;
    const chunk = all.subarray(this.#pos, this.#pos + buffer.length);
    buffer.set(chunk, 0);
    this.#pos += chunk.length;
    return chunk.length;
  }
  async write(data: Uint8Array): Promise<number> {
    if (!this.#opts.write && !this.#opts.append) throw desktopFsError({ code: "EPERM" }, this.#path);
    const all = run(this.#path, () => readBytes(this.#path));
    const at = this.#opts.append ? all.length : this.#pos;
    const out = new Uint8Array(Math.max(all.length, at + data.length));
    out.set(all, 0);
    out.set(data, at);
    run(this.#path, () => host().fs.writeFile(this.#path, out));
    this.#pos = at + data.length;
    notify({ modify: { kind: "data", mode: "content" } }, this.#path);
    return data.length;
  }
  async seek(offset: number, whence: SeekMode): Promise<number> {
    const len = run(this.#path, () => readBytes(this.#path)).length;
    const base = whence === SeekMode.Start ? 0 : whence === SeekMode.Current ? this.#pos : len;
    this.#pos = Math.max(0, base + offset);
    return this.#pos;
  }
  async stat(): Promise<FileInfo> {
    return info(this.#path, "stat");
  }
  async truncate(len?: number): Promise<void> {
    const bytes = run(this.#path, () => readBytes(this.#path));
    const n = len ?? 0;
    run(this.#path, () => host().fs.writeFile(this.#path, n <= bytes.length ? bytes.slice(0, n) : concat(bytes, new Uint8Array(n - bytes.length))));
  }
  async sync(): Promise<void> {}
  async syncData(): Promise<void> {}
}

let handles = 0;
export async function open(path: string | URL, options?: OpenOptions): Promise<FileHandle> {
  const p = resolve("open", path, options?.baseDir);
  const fs = host().fs;
  const o: OpenOptions = { read: true, ...options };
  run(p, () => {
    const exists = fs.exists(p);
    if (o.createNew && exists) throw Object.assign(new Error("file exists"), { code: "EEXIST" });
    if (!exists) {
      if (o.create || o.createNew) {
        fs.writeFile(p, new Uint8Array(0));
        notify({ create: { kind: "file" } }, p);
      } else throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    } else if (o.truncate) fs.writeFile(p, new Uint8Array(0));
  });
  return new FileHandle(++handles, p, o);
}

export async function create(path: string | URL, options?: BaseDirOptions): Promise<FileHandle> {
  return open(path, { read: true, write: true, create: true, truncate: true, baseDir: options?.baseDir });
}

export type WatchOptions = BaseDirOptions & { recursive?: boolean; delayMs?: number };
/** Reports changes the app itself makes through this plugin (there is no other writer in the simulator). */
export async function watch(
  paths: string | string[] | URL | URL[],
  cb: (event: WatchEvent) => void,
  options?: WatchOptions,
): Promise<() => void> {
  const list = (Array.isArray(paths) ? paths : [paths]) as (string | URL)[];
  const w: Watcher = { paths: list.map((p) => resolve("watch", p, options?.baseDir)), recursive: !!options?.recursive, cb };
  watchers().add(w);
  return () => {
    watchers().delete(w);
  };
}
export const watchImmediate = watch;
