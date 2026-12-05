import { host, logEvent, pathString } from "./_host.ts";
import { BaseDirectory, withBase } from "./_dirs.ts";
import { desktopFsError } from "./_fserr.ts";

export { BaseDirectory };

export type BaseDirOptions = { baseDir?: number };
export type ReadDirOptions = BaseDirOptions;
export type WriteFileOptions = BaseDirOptions & { append?: boolean; create?: boolean; createNew?: boolean; mode?: number };
export type MkdirOptions = BaseDirOptions & { mode?: number; recursive?: boolean };
export type RemoveOptions = BaseDirOptions & { recursive?: boolean };
export type RenameOptions = { oldPathBaseDir?: number; newPathBaseDir?: number };
export type CopyFileOptions = { fromPathBaseDir?: number; toPathBaseDir?: number };
export type ExistsOptions = BaseDirOptions;
export type StatOptions = BaseDirOptions;
export type DirEntry = { name: string; isDirectory: boolean; isFile: boolean; isSymlink: boolean };
export type FileInfo = {
  isFile: boolean; isDirectory: boolean; isSymlink: boolean; size: number;
  mtime: Date | null; atime: Date | null; birthtime: Date | null; readonly: boolean;
  fileAttributes: number | null; dev: number | null; ino: number | null; mode: number | null;
  nlink: number | null; uid: number | null; gid: number | null; rdev: number | null;
  blksize: number | null; blocks: number | null;
};

const enc = new TextEncoder();
const dec = new TextDecoder();

function resolve(path: string | URL, baseDir?: number): string {
  return withBase(pathString(path), baseDir);
}
function bytesOf(v: string | Uint8Array): Uint8Array {
  return typeof v === "string" ? enc.encode(v) : v;
}
function truthy(v: unknown): boolean {
  return typeof v === "function" ? Boolean((v as () => unknown)()) : Boolean(v);
}
function fail(err: unknown, path: string): never {
  throw desktopFsError(err, path);
}
function run<T>(path: string, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    return fail(err, path);
  }
}

export async function readTextFile(path: string | URL, options?: BaseDirOptions): Promise<string> {
  const p = resolve(path, options?.baseDir);
  return run(p, () => {
    const r = host().fs.readFile(p, "utf8");
    return typeof r === "string" ? r : dec.decode(r);
  });
}

export async function readFile(path: string | URL, options?: BaseDirOptions): Promise<Uint8Array> {
  const p = resolve(path, options?.baseDir);
  return run(p, () => {
    const r = host().fs.readFile(p);
    return typeof r === "string" ? enc.encode(r) : r;
  });
}

export async function readTextFileLines(path: string | URL, options?: BaseDirOptions): Promise<AsyncIterableIterator<string>> {
  const lines = (await readTextFile(path, options)).split(/\r?\n/);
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

export async function writeFile(path: string | URL, data: Uint8Array | ReadableStream<Uint8Array>, options?: WriteFileOptions): Promise<void> {
  const p = resolve(path, options?.baseDir);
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
    bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) {
      bytes.set(c, o);
      o += c.length;
    }
  }
  run(p, () => {
    const fs = host().fs;
    const exists = fs.exists(p);
    if (options?.createNew && exists) throw Object.assign(new Error("file exists"), { code: "EEXIST" });
    if (options?.create === false && !exists) throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    if (options?.append && exists) {
      const old = fs.readFile(p);
      const prev = typeof old === "string" ? enc.encode(old) : old;
      const merged = new Uint8Array(prev.length + bytes.length);
      merged.set(prev, 0);
      merged.set(bytes, prev.length);
      fs.writeFile(p, merged);
    } else fs.writeFile(p, bytes);
  });
}

export async function writeTextFile(path: string | URL, data: string, options?: WriteFileOptions): Promise<void> {
  const p = resolve(path, options?.baseDir);
  run(p, () => {
    const fs = host().fs;
    const exists = fs.exists(p);
    if (options?.createNew && exists) throw Object.assign(new Error("file exists"), { code: "EEXIST" });
    if (options?.create === false && !exists) throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    if (options?.append && exists) {
      const old = fs.readFile(p, "utf8");
      fs.writeFile(p, (typeof old === "string" ? old : dec.decode(old)) + data);
    } else fs.writeFile(p, data);
  });
}

export async function readDir(path: string | URL, options?: ReadDirOptions): Promise<DirEntry[]> {
  const p = resolve(path, options?.baseDir);
  return run(p, () =>
    host().fs.readdir(p).map((e) => {
      const isDirectory = truthy((e as { isDirectory: unknown }).isDirectory);
      return { name: e.name, isDirectory, isFile: !isDirectory, isSymlink: false };
    }),
  );
}

export async function mkdir(path: string | URL, options?: MkdirOptions): Promise<void> {
  const p = resolve(path, options?.baseDir);
  run(p, () => host().fs.mkdir(p, { recursive: options?.recursive }));
}

export async function remove(path: string | URL, options?: RemoveOptions): Promise<void> {
  const p = resolve(path, options?.baseDir);
  run(p, () => host().fs.rm(p, { recursive: options?.recursive }));
}

export async function rename(oldPath: string | URL, newPath: string | URL, options?: RenameOptions): Promise<void> {
  const a = resolve(oldPath, options?.oldPathBaseDir);
  const b = resolve(newPath, options?.newPathBaseDir);
  run(a, () => host().fs.rename(a, b));
}

export async function copyFile(from: string | URL, to: string | URL, options?: CopyFileOptions): Promise<void> {
  const a = resolve(from, options?.fromPathBaseDir);
  const b = resolve(to, options?.toPathBaseDir);
  run(a, () => {
    host().fs.writeFile(b, host().fs.readFile(a));
    logEvent("fs.copy", { from: a, to: b });
  });
}

export async function exists(path: string | URL, options?: ExistsOptions): Promise<boolean> {
  return host().fs.exists(resolve(path, options?.baseDir));
}

export async function stat(path: string | URL, options?: StatOptions): Promise<FileInfo> {
  const p = resolve(path, options?.baseDir);
  const s = run(p, () => host().fs.stat(p));
  if (!s) return fail({ code: "ENOENT" }, p);
  const mtime = new Date(s.mtimeMs);
  return {
    isFile: truthy(s.isFile), isDirectory: truthy(s.isDirectory), isSymlink: false, size: s.size,
    mtime, atime: mtime, birthtime: mtime, readonly: false, fileAttributes: null, dev: null, ino: null,
    mode: null, nlink: null, uid: null, gid: null, rdev: null, blksize: null, blocks: null,
  };
}

export const lstat = stat;

export async function truncate(path: string | URL, len?: number, options?: BaseDirOptions): Promise<void> {
  const bytes = await readFile(path, options);
  await writeFile(path, bytes.slice(0, len ?? 0), options);
}

export async function size(path: string | URL, options?: StatOptions): Promise<number> {
  return (await stat(path, options)).size;
}

/** Watching is not simulated. Returns a function that does nothing. */
export async function watch(_paths: string | string[] | URL | URL[], _cb: (event: unknown) => void, _options?: unknown): Promise<() => void> {
  return () => {};
}
export const watchImmediate = watch;
