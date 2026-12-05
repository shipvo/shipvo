// A small in-memory DesktopHost: just the parts the Tauri stand-ins call.
const LAYOUT = {
  windows: { sep: "\\", home: "C:\\Users\\me", appData: "C:\\Users\\me\\AppData\\Roaming", exe: "C:\\Program Files\\App\\app.exe", temp: "C:\\Users\\me\\AppData\\Local\\Temp", docs: "Documents" },
  mac: { sep: "/", home: "/Users/me", appData: "/Users/me/Library/Application Support", exe: "/Applications/App.app/Contents/MacOS/app", temp: "/tmp", docs: "Documents" },
  linux: { sep: "/", home: "/home/me", appData: "/home/me/.config", exe: "/usr/bin/app", temp: "/tmp", docs: "Documents" },
};

export function createFakeHost(os = "linux", opts = {}) {
  const L = LAYOUT[os];
  const sep = L.sep;
  const split = (p) => p.split(/[\\/]/).filter(Boolean);
  const join = (...parts) => {
    const first = parts[0] ?? "";
    const joined = parts.filter((x) => x !== "").join(sep).replace(/[\\/]+/g, sep);
    return joined || first;
  };
  const dirname = (p) => {
    const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
    return i <= 0 ? (i === 0 ? sep : ".") : p.slice(0, i);
  };
  const basename = (p) => split(p).pop() ?? "";
  const extname = (p) => {
    const b = basename(p);
    const i = b.lastIndexOf(".");
    return i > 0 ? b.slice(i) : "";
  };
  const app = opts.app ?? "My App";
  const paths = {
    sep,
    join, dirname, basename, extname,
    get(name) {
      switch (name) {
        case "home": return L.home;
        case "desktop": return join(L.home, "Desktop");
        case "documents": return join(L.home, L.docs);
        case "downloads": return join(L.home, "Downloads");
        case "appData": return L.appData;
        case "userData": return join(L.appData, app);
        case "temp": return L.temp;
        case "exe": return L.exe;
      }
      throw new Error("bad path name " + name);
    },
  };

  // fs: map of path -> { dir } | { data: Uint8Array }
  const files = new Map();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const err = (code, path) => Object.assign(new Error(`${code}: ${path}`), { code, path });
  const isDir = (p) => files.get(p)?.dir === true;
  const fs = {
    readFile(p, encoding) {
      const f = files.get(p);
      if (!f) throw err("ENOENT", p);
      if (f.dir) throw err("EISDIR", p);
      return encoding ? dec.decode(f.data) : f.data;
    },
    writeFile(p, data) {
      if (isDir(p)) throw err("EISDIR", p);
      if (!isDir(dirname(p))) throw err("ENOENT", p);
      files.set(p, { data: typeof data === "string" ? enc.encode(data) : data, mtimeMs: 1000 });
    },
    readdir(p) {
      if (!isDir(p)) throw err(files.has(p) ? "ENOTDIR" : "ENOENT", p);
      const out = [];
      for (const [k, v] of files) if (k !== p && dirname(k) === p) out.push({ name: basename(k), isDirectory: !!v.dir });
      return out;
    },
    stat(p) {
      const f = files.get(p);
      if (!f) return null;
      return { isFile: !f.dir, isDirectory: !!f.dir, size: f.dir ? 0 : f.data.length, mtimeMs: f.mtimeMs ?? 0 };
    },
    mkdir(p, o = {}) {
      if (files.has(p)) { if (o.recursive) return; throw err("EEXIST", p); }
      const parent = dirname(p);
      if (!isDir(parent)) { if (o.recursive) fs.mkdir(parent, o); else throw err("ENOENT", p); }
      files.set(p, { dir: true });
    },
    rm(p, o = {}) {
      if (!files.has(p)) throw err("ENOENT", p);
      const kids = [...files.keys()].filter((k) => k !== p && k.startsWith(p + sep));
      if (kids.length && !o.recursive) throw err("ENOTEMPTY", p);
      for (const k of kids) files.delete(k);
      files.delete(p);
    },
    rename(a, b) {
      const f = files.get(a);
      if (!f) throw err("ENOENT", a);
      files.set(b, f);
      files.delete(a);
    },
    exists: (p) => files.has(p),
  };
  for (const root of ["/", "C:", "."]) files.set(root, { dir: true });
  fs.mkdir(L.home, { recursive: true });
  for (const d of ["Desktop", L.docs, "Downloads"]) fs.mkdir(join(L.home, d), { recursive: true });

  const log = [];
  const listeners = { change: new Set(), window: new Set(), log: new Set() };
  const emit = (ev, p) => { for (const cb of [...listeners[ev]]) cb(p); };

  // windows
  const wins = new Map();
  let focusOrder = [];
  const info = (w) => ({ ...w });
  const windows = {
    create(o = {}) {
      const id = o.id ?? "w" + (wins.size + 1);
      if (wins.has(id)) throw new Error(`window "${id}" exists`);
      const w = { id, title: o.title ?? "", x: o.x ?? 0, y: o.y ?? 0, width: o.width ?? 800, height: o.height ?? 600, focused: false, minimized: false, maximized: false, fullscreen: false, visible: o.show !== false, url: o.url ?? "/app/", opts: o };
      wins.set(id, w);
      windows.focus(id);
      emit("window", { action: "create", id, info: info(w) });
      return info(w);
    },
    list: () => [...wins.values()].map(info),
    get: (id) => (wins.has(id) ? info(wins.get(id)) : null),
    focus(id) {
      for (const w of wins.values()) w.focused = w.id === id;
      emit("window", { action: "focus", id, info: info(wins.get(id)) });
    },
    close(id) { const w = wins.get(id); wins.delete(id); emit("window", { action: "close", id, info: info(w) }); },
    minimize(id) { wins.get(id).minimized = true; emit("window", { action: "minimize", id, info: info(wins.get(id)) }); },
    maximize(id) { wins.get(id).maximized = true; emit("window", { action: "maximize", id, info: info(wins.get(id)) }); },
    restore(id) { const w = wins.get(id); w.maximized = false; w.minimized = false; w.fullscreen = false; emit("window", { action: "restore", id, info: info(w) }); },
    setBounds(id, b) { Object.assign(wins.get(id), b); emit("window", { action: "resize", id, info: info(wins.get(id)) }); },
    setTitle(id, t) { wins.get(id).title = t; },
    setMenu(id, m) { wins.get(id).menu = m; },
    getMenu: (id) => wins.get(id)?.menu ?? null,
    show(id) { wins.get(id).visible = true; },
    hide(id) { wins.get(id).visible = false; },
    setFullscreen(id, on) { wins.get(id).fullscreen = on; },
    load(id, url) { wins.get(id).url = url; },
    frameOf: () => null,
  };

  let appMenu = null;
  let popupAnswer = null;
  const menu = {
    setApplicationMenu(m) { appMenu = m; },
    getApplicationMenu: () => appMenu,
    async popup(items, at) { menu.lastPopup = { items, at }; return popupAnswer; },
    click: () => false,
    closeAll() {},
  };

  let clip = "";
  const clipboard = { readText: () => clip, writeText(t) { clip = t; }, clear() { clip = ""; } };

  const toasts = [];
  const notifications = {
    show(o) { const id = o.id ?? "n" + (toasts.length + 1); toasts.push({ id, title: o.title, body: o.body ?? "", silent: !!o.silent, t: 0 }); return id; },
    list: () => [...toasts],
    click: () => true,
    close(id) { const i = toasts.findIndex((t) => t.id === id); if (i >= 0) toasts.splice(i, 1); return i >= 0; },
    on: () => () => {},
  };

  const trays = new Map();
  const tray = {
    create(o = {}) { const id = o.id ?? "t" + (trays.size + 1); trays.set(id, { id, tooltip: o.tooltip ?? "", title: o.title ?? "", menu: o.menu ?? [] }); return id; },
    update(id, p) { if (!trays.has(id)) return false; Object.assign(trays.get(id), p); return true; },
    remove: (id) => trays.delete(id),
    async click() { return null; },
    list: () => [...trays.values()],
  };

  const shortcutMap = new Map();
  const shortcuts = {
    register(a, cb) { if (shortcutMap.has(a)) return false; shortcutMap.set(a, cb); return true; },
    unregister(a) { shortcutMap.delete(a); },
    unregisterAll() { shortcutMap.clear(); },
    isRegistered: (a) => shortcutMap.has(a),
    press(a) { const cb = shortcutMap.get(a); if (cb) cb(); return !!cb; },
  };

  const shellCalls = [];
  const shell = {
    async openExternal(u) { shellCalls.push(["openExternal", u]); },
    showItemInFolder(p) { shellCalls.push(["showItemInFolder", p]); },
    async openPath(p) { shellCalls.push(["openPath", p]); return ""; },
    beep() {},
  };

  const answers = [];
  const dialogCalls = [];
  const dialog = {
    async open(o) { dialogCalls.push(["open", o]); return answers.length ? answers.shift() : null; },
    async save(o) { dialogCalls.push(["save", o]); return answers.length ? answers.shift() : null; },
    async message(o) { dialogCalls.push(["message", o]); return answers.length ? answers.shift() : { response: 0, checked: false }; },
  };

  let dark = !!opts.dark;
  const host = {
    os, platform: { windows: "win32", mac: "darwin", linux: "linux" }[os], online: true, locale: opts.locale ?? "en-US", app,
    get dark() { return dark; },
    set() {},
    windows, menu, dialog, fs, paths, clipboard, notifications, tray, shortcuts, shell,
    theme: {
      get: () => (dark ? "dark" : "light"),
      set(v) { dark = v === "dark"; emit("change", {}); },
      on: () => () => {},
    },
    log: () => log,
    clearLog() { log.length = 0; },
    record(kind, detail = {}) { log.push({ t: 0, kind, simulated: true, detail }); },
    on(ev, cb) { listeners[ev].add(cb); return () => listeners[ev].delete(cb); },
    control: {},
    describe: () => "",
    refresh() {},
    // test-only helpers
    _answers: answers, _dialogCalls: dialogCalls, _shellCalls: shellCalls, _files: files,
    _setPopupAnswer(v) { popupAnswer = v; },
  };
  windows.create({ id: "main", title: app });
  return host;
}

/** Install a fresh fake host as the global host and reset the window id. */
export function install(os = "linux", opts) {
  const h = createFakeHost(os, opts);
  globalThis.__SHIPVO_DESKTOP_HOST__ = h;
  globalThis.__TEST_WINDOW_ID__ = "main";
  return h;
}

export function asWindow(id) {
  globalThis.__TEST_WINDOW_ID__ = id;
}
