import { host, state } from "./_host.ts";
import { need } from "./_caps.ts";
import { Resource } from "./core.ts";
import { baseDirPath, BaseDirectory } from "./_dirs.ts";

/** `autoSave` is the debounce in milliseconds (default 100); `false` turns it off. */
export type StoreOptions = { defaults?: Record<string, unknown>; autoSave?: boolean | number; overrideDefaults?: boolean; createNew?: boolean };
export type UnlistenFn = () => void;

function storePath(path: string): string {
  const h = host();
  if (h.os === "windows" ? /^([a-zA-Z]:[\\/]|\\\\)/.test(path) : path.startsWith("/")) return path;
  return h.paths.join(baseDirPath(BaseDirectory.AppData), path);
}

function cache(): Map<string, Store> {
  return state().stores as Map<string, Store>;
}

/** A key-value file kept as JSON in the simulated file system, under the app data folder. */
let rids = 0;
export class Store extends Resource {
  path: string;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #data: Record<string, unknown> = {};
  #opts: StoreOptions;
  #keyWatchers = new Map<string, Set<(v: unknown) => void>>();
  #watchers = new Set<(k: string, v: unknown) => void>();

  constructor(path: string, opts: StoreOptions = {}) {
    super(++rids);
    this.path = path;
    this.#opts = opts;
  }

  static async load(path: string, options: StoreOptions = {}): Promise<Store> {
    const full = storePath(path);
    need("store:allow-load", "plugin:store|load");
    const hit = cache().get(full);
    if (hit && !options.createNew) return hit;
    const s = new Store(full, options);
    if (options.createNew) {
      // A fresh store with the defaults, whatever is on disk.
      s.#data = { ...(options.defaults ?? {}) };
    } else await s.reload({ ignoreDefaults: false });
    cache().set(full, s);
    return s;
  }

  static async get(path: string): Promise<Store | null> {
    return cache().get(storePath(path)) ?? null;
  }

  async reload(opts?: { ignoreDefaults?: boolean }): Promise<void> {
    const fs = host().fs;
    let data: Record<string, unknown> = {};
    if (fs.exists(this.path)) {
      const raw = fs.readFile(this.path, "utf8");
      try {
        data = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
      } catch {
        data = {};
      }
    }
    if (!opts?.ignoreDefaults) {
      for (const [k, v] of Object.entries(this.#opts.defaults ?? {})) if (this.#opts.overrideDefaults || !(k in data)) data[k] = v;
    }
    this.#data = data;
  }

  async save(): Promise<void> {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    const fs = host().fs;
    fs.mkdir(host().paths.dirname(this.path), { recursive: true });
    fs.writeFile(this.path, JSON.stringify(this.#data, null, 2));
  }

  async #changed(key: string, value: unknown): Promise<void> {
    for (const cb of this.#keyWatchers.get(key) ?? []) cb(value);
    for (const cb of this.#watchers) cb(key, value);
    this.#autoSave();
  }

  /** Writes after a pause (100 ms unless `autoSave` is a number), like the real plugin. `save()` writes at once. */
  #autoSave(): void {
    const a = this.#opts.autoSave;
    if (a === false) return;
    const ms = typeof a === "number" ? a : 100;
    if (ms <= 0) {
      void this.save();
      return;
    }
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.save();
    }, ms);
  }

  async set(key: string, value: unknown): Promise<void> {
    this.#data[key] = value;
    await this.#changed(key, value);
  }
  async get<T>(key: string): Promise<T | undefined> {
    return this.#data[key] as T | undefined;
  }
  async has(key: string): Promise<boolean> {
    return key in this.#data;
  }
  async delete(key: string): Promise<boolean> {
    const had = key in this.#data;
    delete this.#data[key];
    if (had) await this.#changed(key, undefined);
    return had;
  }
  async clear(): Promise<void> {
    const keys = Object.keys(this.#data);
    this.#data = {};
    for (const k of keys) await this.#changed(k, undefined);
    this.#autoSave();
  }
  async reset(): Promise<void> {
    this.#data = { ...(this.#opts.defaults ?? {}) };
    this.#autoSave();
  }
  async keys(): Promise<string[]> {
    return Object.keys(this.#data);
  }
  async values<T>(): Promise<T[]> {
    return Object.values(this.#data) as T[];
  }
  async entries<T>(): Promise<[string, T][]> {
    return Object.entries(this.#data) as [string, T][];
  }
  async length(): Promise<number> {
    return Object.keys(this.#data).length;
  }
  async onKeyChange<T>(key: string, cb: (value: T | undefined) => void): Promise<UnlistenFn> {
    let set = this.#keyWatchers.get(key);
    if (!set) this.#keyWatchers.set(key, (set = new Set()));
    set.add(cb as (v: unknown) => void);
    return () => set!.delete(cb as (v: unknown) => void);
  }
  async onChange<T>(cb: (key: string, value: T | undefined) => void): Promise<UnlistenFn> {
    this.#watchers.add(cb as (k: string, v: unknown) => void);
    return () => this.#watchers.delete(cb as (k: string, v: unknown) => void);
  }
  async close(): Promise<void> {
    if (this.#timer) await this.save();
    cache().delete(this.path);
  }
}

/** Loads on first use. */
export class LazyStore {
  #path: string;
  #opts: StoreOptions;
  #store: Promise<Store> | null = null;
  constructor(path: string, options: StoreOptions = {}) {
    this.#path = path;
    this.#opts = options;
  }
  get #s(): Promise<Store> {
    return (this.#store ??= Store.load(this.#path, this.#opts));
  }
  async init(): Promise<void> {
    await this.#s;
  }
  async set(key: string, value: unknown): Promise<void> {
    return (await this.#s).set(key, value);
  }
  async get<T>(key: string): Promise<T | undefined> {
    return (await this.#s).get<T>(key);
  }
  async has(key: string): Promise<boolean> {
    return (await this.#s).has(key);
  }
  async delete(key: string): Promise<boolean> {
    return (await this.#s).delete(key);
  }
  async clear(): Promise<void> {
    return (await this.#s).clear();
  }
  async reset(): Promise<void> {
    return (await this.#s).reset();
  }
  async keys(): Promise<string[]> {
    return (await this.#s).keys();
  }
  async values<T>(): Promise<T[]> {
    return (await this.#s).values<T>();
  }
  async entries<T>(): Promise<[string, T][]> {
    return (await this.#s).entries<T>();
  }
  async length(): Promise<number> {
    return (await this.#s).length();
  }
  async reload(): Promise<void> {
    return (await this.#s).reload();
  }
  async save(): Promise<void> {
    return (await this.#s).save();
  }
  async onKeyChange<T>(key: string, cb: (v: T | undefined) => void): Promise<UnlistenFn> {
    return (await this.#s).onKeyChange<T>(key, cb);
  }
  async onChange<T>(cb: (k: string, v: T | undefined) => void): Promise<UnlistenFn> {
    return (await this.#s).onChange<T>(cb);
  }
  async close(): Promise<void> {
    return (await this.#s).close();
  }
}

export async function load(path: string, options?: StoreOptions): Promise<Store> {
  return Store.load(path, options);
}
export async function getStore(path: string): Promise<Store | null> {
  return Store.get(path);
}
