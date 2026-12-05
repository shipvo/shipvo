// A small stand-in for the simulated desktop host: just enough of `DesktopHost` for the Electron stand-ins and the page
// script, recording what they call. Not a model of the real host.
export function makeFrame(url = "") {
  const listeners = new Set();
  const f = {
    url, reloaded: false,
    contentDocument: { readyState: "complete" },
    contentWindow: { eval: (code) => (0, eval)(code), location: { reload() { f.reloaded = true; } } },
    addEventListener(type, cb) { if (type === "load") listeners.add(cb); },
    removeEventListener(type, cb) { listeners.delete(cb); },
    fire() { for (const cb of [...listeners]) cb({}); },
  };
  return f;
}

export function fakeHost(over = {}) {
  const calls = [];
  const log = [];
  const handlers = { window: [], change: [], log: [] };
  const wins = new Map();
  const frames = new Map();
  const notifHandlers = { click: [], close: [] };
  let clip = "";
  let dark = over.dark ?? false;
  const info = (id, o = {}) => ({ id, title: o.title ?? "", x: o.x ?? 0, y: o.y ?? 0, width: o.width ?? 800, height: o.height ?? 600, focused: false, minimized: false, maximized: false, fullscreen: false, visible: o.show !== false, url: o.url ?? "/app/" });
  const rec = (name) => (...args) => { calls.push([name, ...args]); };
  const host = {
    os: over.os ?? "windows", platform: over.platform ?? "win32", locale: "en-US", app: "App", online: true,
    get dark() { return dark; },
    calls, log, wins, frames,
    emit(event, payload) { for (const cb of handlers[event] ?? []) cb(payload); },
    on(event, cb) { (handlers[event] ??= []).push(cb); return () => {}; },
    record(kind, detail) { log.push({ kind, detail }); },
    set(patch) { Object.assign(host, patch); if ("dark" in patch) dark = patch.dark; host.emit("change", { os: host.os, platform: host.platform, dark, online: true, locale: "en-US" }); },
    windows: {
      create(o) { calls.push(["windows.create", o]); const w = info(o.id, o); wins.set(o.id, w); frames.set(o.id, makeFrame(o.url)); return w; },
      list: () => [...wins.values()],
      get: (id) => wins.get(id) ?? null,
      frameOf: (id) => frames.get(id) ?? null,
      focus: rec("windows.focus"), minimize: rec("windows.minimize"), maximize: rec("windows.maximize"), restore: rec("windows.restore"),
      show: rec("windows.show"), hide: rec("windows.hide"),
      close(id) { calls.push(["windows.close", id]); const w = wins.get(id); wins.delete(id); host.emit("window", { action: "close", id, info: w }); },
      setBounds(id, b) { calls.push(["windows.setBounds", id, b]); Object.assign(wins.get(id), b); },
      setTitle(id, t) { calls.push(["windows.setTitle", id, t]); wins.get(id).title = t; },
      setMenu: rec("windows.setMenu"), setFullscreen: rec("windows.setFullscreen"),
      load(id, url) { calls.push(["windows.load", id, url]); wins.get(id).url = url; },
      getMenu: () => null,
    },
    menu: {
      setApplicationMenu(m) { calls.push(["menu.setApplicationMenu", m]); host.appMenu = m; },
      popup(m, at) { calls.push(["menu.popup", m, at]); return Promise.resolve(host.popupChoice ?? null); },
    },
    dialog: {
      open: (o) => { calls.push(["dialog.open", o]); return Promise.resolve(host.openAnswer ?? null); },
      save: (o) => { calls.push(["dialog.save", o]); return Promise.resolve(host.saveAnswer ?? null); },
      message: (o) => { calls.push(["dialog.message", o]); return Promise.resolve(host.messageAnswer ?? { response: 0, checked: false }); },
    },
    fs: { exists: (p) => host.files?.has(p) ?? false, rm: (p) => { calls.push(["fs.rm", p]); host.files?.delete(p); } },
    clipboard: { readText: () => clip, writeText: (t) => { clip = t; calls.push(["clipboard.writeText", t]); }, clear: () => { clip = ""; calls.push(["clipboard.clear"]); } },
    notifications: {
      show(o) { calls.push(["notifications.show", o]); return "n1"; },
      close(id) { calls.push(["notifications.close", id]); return true; },
      on(event, cb) { notifHandlers[event].push(cb); return () => {}; },
      fire(event, n) { for (const cb of notifHandlers[event]) cb(n); },
    },
    tray: {
      create(o) { calls.push(["tray.create", o]); return o.id ?? "t1"; },
      update(id, p) { calls.push(["tray.update", id, p]); return true; },
      remove(id) { calls.push(["tray.remove", id]); return true; },
    },
    shortcuts: {
      callbacks: new Map(),
      register(a, cb) { if (host.shortcuts.callbacks.has(a)) return false; host.shortcuts.callbacks.set(a, cb); return true; },
      unregister(a) { host.shortcuts.callbacks.delete(a); },
    },
    shell: {
      openExternal: (u) => { calls.push(["shell.openExternal", u]); return Promise.resolve(); },
      showItemInFolder: rec("shell.showItemInFolder"),
      openPath: (p) => { calls.push(["shell.openPath", p]); return Promise.resolve(""); },
      beep: rec("shell.beep"),
    },
    theme: { get: () => (dark ? "dark" : "light"), set(v) { calls.push(["theme.set", v]); dark = v === "dark"; host.emit("change", { os: host.os, platform: host.platform, dark, online: true, locale: "en-US" }); }, on(_e, cb) { host._themeCb = cb; return () => {}; } },
  };
  return host;
}
