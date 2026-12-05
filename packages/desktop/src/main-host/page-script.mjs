// The page-side half of the Electron main-process bridge. The run command's frame page includes `mainPageScript()`
// (see index.ts), which is `pageMain` below written out as a script. It runs on the top page, next to the simulated
// desktop host, and follows the protocol in protocol.ts.
//
// It must stay self-contained: no imports, nothing from outside `pageMain`. The test in test/electron-page.test.mjs
// runs it against a fake host and a fake WebSocket.

export function pageMain(g) {
  if (g.__SHIPVO_MAIN_PAGE__) return;
  g.__SHIPVO_MAIN_PAGE__ = true;
  var cfg = g.__SHIPVO_DESKTOP_MAIN__ || {};
  var APP_PREFIX = "shipvo:app";
  var ws = null;
  var mainUp = false;
  var stopped = false;
  var nextId = 1;
  var pending = new Map();
  var watched = new WeakSet();
  var mainShortcuts = new Set();
  var lastDark = null;
  var lastClip = "";
  var lastOs = null;
  var setting = false;
  var systemDark = false;
  var lastPointer = "";
  var pointer = { x: 0, y: 0 };
  var clipTimer = null;

  function host() { return g.__SHIPVO_DESKTOP_HOST__; }

  // Structured-clone transport: the same rules as electron/clone.ts (a test checks they agree).
  var TAG = "$shipvo";
  var TYPED = ["Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array", "DataView"];
  function cloneError(what) { var e = new Error(what + " could not be cloned."); e.name = "DataCloneError"; return e; }
  function b64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(t) { var s = atob(t), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
  function encode(v, anc) {
    anc = anc || [];
    var tag = {};
    switch (typeof v) {
      case "undefined": tag[TAG] = "undefined"; return tag;
      case "function": throw cloneError(String(v).slice(0, 60) || "A function");
      case "symbol": throw cloneError("A Symbol");
      case "bigint": tag[TAG] = "bigint"; tag.v = v.toString(); return tag;
      case "number": if (isFinite(v) && !Object.is(v, -0)) return v; tag[TAG] = "number"; tag.v = Object.is(v, -0) ? "-0" : String(v); return tag;
      case "string": case "boolean": return v;
    }
    if (v === null) return null;
    if (anc.indexOf(v) >= 0) throw cloneError("A circular structure");
    var next = anc.concat([v]);
    // Values made in an app window belong to that window's realm, so `instanceof` would miss them: read the class tag instead.
    var cls = Object.prototype.toString.call(v);
    if (cls === "[object Date]") { tag[TAG] = "Date"; tag.v = v.getTime(); return tag; }
    if (cls === "[object RegExp]") { tag[TAG] = "RegExp"; tag.source = v.source; tag.flags = v.flags; return tag; }
    if (cls === "[object Map]") { tag[TAG] = "Map"; tag.v = Array.from(v).map(function (e) { return [encode(e[0], next), encode(e[1], next)]; }); return tag; }
    if (cls === "[object Set]") { tag[TAG] = "Set"; tag.v = Array.from(v).map(function (e) { return encode(e, next); }); return tag; }
    if (cls === "[object ArrayBuffer]") { tag[TAG] = "ArrayBuffer"; tag.b64 = b64(new Uint8Array(v)); return tag; }
    if (ArrayBuffer.isView(v)) { var n = v.constructor && v.constructor.name; tag[TAG] = "view"; tag.type = TYPED.indexOf(n) >= 0 ? n : "Uint8Array"; tag.b64 = b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); return tag; }
    if (cls === "[object Error]") { tag[TAG] = "Error"; tag.name = v.name; tag.message = v.message; return tag; }
    if (Array.isArray(v)) return v.map(function (e) { return encode(e, next); });
    if (cls === "[object Promise]" || cls === "[object WeakMap]" || cls === "[object WeakSet]") throw cloneError("A " + cls.slice(8, -1));
    if (typeof v.nodeType === "number" && Object.getPrototypeOf(v) !== Object.prototype) throw cloneError("A DOM object");
    var out = {};
    Object.keys(v).forEach(function (k) { out[k] = encode(v[k], next); });
    if (TAG in out) { tag[TAG] = "object"; tag.v = out; return tag; }
    return out;
  }
  function decode(v) {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(decode);
    var t = v[TAG];
    if (t === undefined) { var o = {}; Object.keys(v).forEach(function (k) { o[k] = decode(v[k]); }); return o; }
    switch (t) {
      case "undefined": return undefined;
      case "bigint": return BigInt(v.v);
      case "number": return Number(v.v);
      case "Date": return new Date(v.v);
      case "RegExp": return new RegExp(v.source, v.flags);
      case "Map": return new Map(v.v.map(function (e) { return [decode(e[0]), decode(e[1])]; }));
      case "Set": return new Set(v.v.map(decode));
      case "ArrayBuffer": { var b = unb64(v.b64); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
      case "view": { var by = unb64(v.b64), C = g[v.type] || Uint8Array; return v.type === "DataView" ? new DataView(by.buffer) : new C(by.buffer, 0, by.byteLength / (C.BYTES_PER_ELEMENT || 1)); }
      case "Error": { var e = new Error(v.message); e.name = v.name; return e; }
      case "object": { var r = {}; Object.keys(v.v).forEach(function (k) { r[k] = decode(v.v[k]); }); return r; }
      default: return v;
    }
  }
  g.__SHIPVO_MAIN_PAGE_CODEC__ = { encode: encode, decode: decode };
  function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(encode(msg))); }
  function evt(name, data) { send({ t: "evt", name: name, data: data || {} }); }
  function appUrl() { return cfg.appUrl || "/app/"; }
  function mapUrl(u) { return typeof u === "string" && u.indexOf(APP_PREFIX) === 0 ? appUrl() + u.slice(APP_PREFIX.length) : u; }

  // The IPC channel the renderer stand-in reads (ipc-channel.ts makes the same shape).
  var channel = g.__SHIPVO_DESKTOP_IPC__;
  if (!channel) {
    var listeners = new Map();
    channel = g.__SHIPVO_DESKTOP_IPC__ = {
      transport: null,
      deliver: function (windowId, ch, args) { (listeners.get(windowId) || new Set()).forEach(function (cb) { cb(ch, args); }); },
      listen: function (windowId, cb) {
        var set = listeners.get(windowId);
        if (!set) listeners.set(windowId, (set = new Set()));
        set.add(cb);
        return function () { set.delete(cb); };
      },
    };
  }
  // With cfg.expectMain the run command is starting a main process: calls made before it is up wait for it.
  var waiting = [];
  var transport = {
    send: function (windowId, ch, args) {
      encode(args);
      if (!mainUp && cfg.expectMain) { waiting.push(function () { transport.send(windowId, ch, args); }); return; }
      send({ t: "ipc.send", windowId: windowId, channel: ch, args: args });
    },
    invoke: function (windowId, ch, args) {
      return new Promise(function (resolve, reject) {
        try { encode(args); } catch (err) { return reject(err); }
        if (!mainUp && !cfg.expectMain) return reject(new Error("the Electron main process is not connected"));
        var go = function () {
          var id = nextId++;
          pending.set(id, { resolve: resolve, reject: reject });
          send({ t: "ipc.invoke", id: id, windowId: windowId, channel: ch, args: args });
        };
        if (mainUp) return go();
        waiting.push(go);
        g.setTimeout(function () {
          var i = waiting.indexOf(go);
          if (i >= 0) { waiting.splice(i, 1); reject(new Error("the Electron main process did not start")); }
        }, cfg.waitMs || 15000);
      });
    },
  };
  function setMainUp(up) {
    mainUp = up;
    try { var hh = host(); if (hh && typeof hh.setAppRunning === "function") hh.setAppRunning(up); } catch (e) {}
    channel.transport = up || cfg.expectMain ? transport : null;
    if (up) waiting.splice(0).forEach(function (f) { f(); });
    if (!up) { pending.forEach(function (p) { p.reject(new Error("the Electron main process stopped")); }); pending.clear(); }
  }

  function toItems(list) {
    return (list || []).map(function (it) {
      var o = Object.assign({}, it);
      if (it.submenu) o.submenu = toItems(it.submenu);
      if (it.clickId) {
        var cid = it.clickId;
        delete o.clickId;
        o.click = function () { evt("menu.click", { clickId: cid }); };
      }
      return o;
    });
  }

  // A user close (title-bar button, menu role, shortcut) asks the main process first; its `close` handler can veto.
  var closeWatched = {};
  var closeWaiting = new Map();
  var nextClose = 1;
  function watchClose(id) {
    var w = host().windows;
    if (closeWatched[id] || typeof w.onCloseRequested !== "function") return;
    closeWatched[id] = true;
    w.onCloseRequested(id, function () {
      if (!mainUp) return true;
      return new Promise(function (resolve) {
        var rid = nextClose++;
        closeWaiting.set(rid, resolve);
        send({ t: "close.request", id: rid, windowId: id });
        g.setTimeout(function () { if (closeWaiting.delete(rid)) resolve(true); }, 5000);
      });
    });
  }

  function watchFrame(id) {
    watchClose(id);
    var f = null;
    try { f = host().windows.frameOf(id); } catch (e) { f = null; }
    if (!f || watched.has(f)) return;
    watched.add(f);
    f.addEventListener("load", function () { evt("window.loaded", { id: id }); });
  }

  function createWindow(id, o) {
    var w = host().windows;
    if (w.get(id)) {
      if (o.title) w.setTitle(id, o.title);
      var b = {};
      ["x", "y", "width", "height"].forEach(function (k) { if (typeof o[k] === "number") b[k] = o[k]; });
      if (Object.keys(b).length) w.setBounds(id, b);
      if (o.show === false) w.hide(id);
      watchFrame(id);
      return w.get(id);
    }
    var opts = Object.assign({ id: id }, o);
    if (o.url) opts.url = mapUrl(o.url);
    var info = w.create(opts);
    watchFrame(id);
    return info;
  }

  function loadWindow(id, url) {
    var w = host().windows;
    return new Promise(function (resolve) {
      var f = w.frameOf(id);
      var done = false;
      var finish = function () { if (done) return; done = true; if (f) f.removeEventListener("load", finish); resolve({ url: url }); };
      if (f) f.addEventListener("load", finish);
      var info = w.get(id);
      if (info && info.url === url) {
        var doc = f && f.contentDocument;
        if (doc && doc.readyState === "complete") return finish();
      } else w.load(id, url);
      g.setTimeout(finish, 8000);
    });
  }

  function winCall(id, fn, a) {
    var w = host().windows;
    switch (fn) {
      case "show": case "hide": case "focus": case "minimize": case "maximize": case "restore": w[fn](id); break;
      case "close": case "destroy": if (fn === "destroy" && w.destroy) w.destroy(id); else w.close(id); break;
      case "setTitle": w.setTitle(id, a[0]); break;
      case "setBounds": w.setBounds(id, a[0]); break;
      case "setMenu": w.setMenu(id, a[0] ? toItems(a[0]) : null); break;
      case "setFullScreen": w.setFullscreen(id, !!a[0]); break;
      case "load": return loadWindow(id, mapUrl(a[0]));
      case "reload": { var f = w.frameOf(id); if (f && f.contentWindow) f.contentWindow.location.reload(); break; }
      case "exec": {
        var fr = w.frameOf(id);
        var out = fr && fr.contentWindow ? fr.contentWindow.eval(String(a[0])) : undefined;
        try { return out === undefined ? null : JSON.parse(JSON.stringify(out)); } catch (e) { return null; }
      }
      case "info": break;
      default: throw new Error("unknown window call: " + fn);
    }
    return w.get(id);
  }

  function run(method, p) {
    var h = host();
    switch (method) {
      case "win.create": return createWindow(p.id, p.options || {});
      case "win.call": return winCall(p.id, p.fn, p.args || []);
      case "dialog.open": return h.dialog.open(p);
      case "dialog.save": return h.dialog.save(p);
      case "dialog.message": return h.dialog.message(p);
      case "menu.setApplication": h.menu.setApplicationMenu(p.template ? toItems(p.template) : null); return null;
      case "menu.popup": return h.menu.popup(toItems(p.template), p.x === undefined ? undefined : { x: p.x, y: p.y, windowId: p.windowId });
      case "tray.create": return h.tray.create({ id: p.id, tooltip: p.tooltip, title: p.title, menu: p.menu ? toItems(p.menu) : undefined });
      case "tray.update": return h.tray.update(p.id, { tooltip: p.tooltip, title: p.title, menu: toItems(p.menu || []) });
      case "tray.remove": return h.tray.remove(p.id);
      case "tray.popup": return h.tray.click(p.id);
      case "notification.show": return h.notifications.show({ title: p.title, body: p.body, silent: p.silent, subtitle: p.subtitle, urgency: p.urgency, timeoutType: p.timeoutType, actions: p.actions, hasReply: p.hasReply });
      case "notification.close": return h.notifications.close(p.id);
      case "clipboard.writeText": lastClip = p.text; h.clipboard.writeText(p.text); return null;
      case "clipboard.clear": lastClip = ""; h.clipboard.clear(); return null;
      case "shell.openExternal": return h.shell.openExternal(p.url).then(function () { return null; });
      case "shell.showItemInFolder": h.shell.showItemInFolder(p.path); return null;
      case "shell.openPath": return h.shell.openPath(p.path);
      case "fs.read": {
        var st = h.fs.stat(p.path);
        if (!st || !st.isFile) return null;
        var data = h.fs.readFile(p.path);
        var bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        return b64(bytes);
      }
      case "shell.beep": h.shell.beep(); return null;
      case "shell.trashItem":
        h.record("shell.trashItem", { path: p.path });
        if (h.fs.exists(p.path)) h.fs.rm(p.path, { recursive: true });
        return null;
      case "theme.set":
        if (p.source === "system") { setting = true; h.theme.set(systemDark ? "dark" : "light"); setting = false; } else { setting = true; h.theme.set(p.source); setting = false; }
        return null;
      case "shortcut.register": {
        var acc = p.accelerator;
        var ok = h.shortcuts.register(acc, function () { evt("shortcut", { accelerator: acc }); });
        if (ok) mainShortcuts.add(acc);
        return ok;
      }
      case "shortcut.unregister": mainShortcuts.delete(p.accelerator); h.shortcuts.unregister(p.accelerator); return null;
      case "shortcut.unregisterAll": mainShortcuts.forEach(function (a) { h.shortcuts.unregister(a); }); mainShortcuts.clear(); return null;
      default: throw new Error("unknown request: " + method);
    }
  }

  function snapshot() {
    var h = host();
    var el = g.document && g.document.querySelector && g.document.querySelector('[data-part="desktop"]');
    var width = (el && el.offsetWidth) || 1280, height = (el && el.offsetHeight) || 800;
    return { os: h.os, platform: h.platform, dark: h.dark, locale: h.locale, screen: { width: width, height: height }, clipboard: h.clipboard.readText() };
  }

  function onMessage(m) {
    switch (m.t) {
      case "main.hello":
        setMainUp(true);
        if (!m.reply) send({ t: "page.hello", initial: false, snapshot: snapshot() });
        return;
      case "main.bye": setMainUp(false); return;
      case "ipc.result": {
        var p = pending.get(m.id);
        if (!p) return;
        pending.delete(m.id);
        if (m.ok) p.resolve(m.result); else p.reject(new Error(String(m.error)));
        return;
      }
      case "close.reply": { var cw = closeWaiting.get(m.id); if (cw) { closeWaiting.delete(m.id); cw(m.allow !== false); } return; }
      case "ipc.to": channel.deliver(m.windowId, m.channel, m.args || []); return;
      case "fs.sync": {
        var fh = host().fs;
        try {
          if (m.op === "mkdir") fh.mkdir(m.path, { recursive: true });
          else if (m.op === "rm") { if (fh.exists(m.path)) fh.rm(m.path, { recursive: true }); }
          else if (m.op === "write") {
            var dir = m.path.replace(/[\\/][^\\/]*$/, "");
            if (dir && !fh.exists(dir)) fh.mkdir(dir, { recursive: true });
            fh.writeFile(m.path, unb64(m.b64 || ""));
          }
        } catch (e) {}
        return;
      }
      case "log": host().record(m.kind, m.detail || {}); return;
      case "req": {
        var reply = function (ok, v) { send(ok ? { t: "res", id: m.id, ok: true, result: v === undefined ? null : v } : { t: "res", id: m.id, ok: false, error: String((v && v.message) || v) }); };
        try { Promise.resolve(run(m.method, m.params || {})).then(function (v) { reply(true, v); }, function (e) { reply(false, e); }); } catch (e) { reply(false, e); }
        return;
      }
      default: return;
    }
  }

  function connect() {
    var loc = g.location || {};
    var token = cfg.token || "";
    if (!token && g.document && g.document.querySelector) {
      var tag = g.document.querySelector("script[data-token]");
      token = (tag && tag.getAttribute("data-token")) || "";
    }
    if (!token && loc.search) token = new URLSearchParams(loc.search).get("token") || "";
    var url = cfg.url || ((loc.protocol === "https:" ? "wss:" : "ws:") + "//" + loc.host + "/__shipvo/main?role=page&token=" + encodeURIComponent(token));
    ws = new g.WebSocket(url);
    ws.onopen = function () { send({ t: "page.hello", initial: true, snapshot: snapshot() }); };
    ws.onmessage = function (e) { var m; try { m = decode(JSON.parse(e.data)); } catch (err) { return; } if (m && typeof m.t === "string") onMessage(m); };
    ws.onclose = function () { ws = null; setMainUp(false); if (!stopped) g.setTimeout(connect, 1000); };
    ws.onerror = function () {};
  }

  function init() {
    var h = host();
    lastDark = h.dark;
    systemDark = h.dark;
    lastClip = h.clipboard.readText();
    h.windows.list().forEach(function (w) { watchFrame(w.id); });
    h.on("window", function (e) { watchFrame(e.id); evt("window", { action: e.action, id: e.id, info: e.info }); });
    lastOs = h.os;
    h.on("change", function (s) {
      if (s.os !== lastOs) { lastOs = s.os; evt("os", { os: s.os, platform: s.platform }); }
      if (!setting) systemDark = s.dark;
      if (s.dark !== lastDark) { lastDark = s.dark; evt("theme", { dark: s.dark }); }
    });
    if (h.tray && typeof h.tray.on === "function") {
      ["click", "right-click", "double-click", "middle-click", "mouse-enter", "mouse-leave", "mouse-move"].forEach(function (name) {
        h.tray.on(name, function (a, b) {
          var e = typeof a === "string" ? Object.assign({ id: a }, b || {}) : a || {};
          evt("tray.event", { name: name, id: e.id, button: e.button, count: e.count, bounds: e.bounds || e.rect });
        });
      });
    }
    if (typeof h.on === "function") h.on("activate", function (e) {
      evt("app.event", { name: "activate", args: [(e && e.hasVisibleWindows) !== undefined ? e.hasVisibleWindows : h.windows.list().some(function (w) { return w.visible && !w.minimized; })] });
    });
    h.notifications.on("click", function (n) { evt("notification.click", { id: n.id }); });
    h.notifications.on("close", function (n) { evt("notification.close", { id: n.id }); });
    if (typeof g.addEventListener === "function") g.addEventListener("pointermove", function (e) { pointer = { x: Math.round(e.clientX), y: Math.round(e.clientY) }; });
    clipTimer = g.setInterval(function () {
      var t = host().clipboard.readText();
      if (t !== lastClip) { lastClip = t; evt("clipboard", { text: t }); }
      var pk = pointer.x + "," + pointer.y;
      if (pk !== lastPointer) { lastPointer = pk; evt("pointer", { x: pointer.x, y: pointer.y }); }
    }, 400);
    connect();
  }

  g.__SHIPVO_MAIN_PAGE_STOP__ = function () { stopped = true; if (clipTimer) g.clearInterval(clipTimer); if (ws) ws.close(); };
  if (cfg.expectMain) channel.transport = transport;
  if (host()) init();
  else {
    var tries = 0;
    var timer = g.setInterval(function () {
      if (host()) { g.clearInterval(timer); init(); } else if (++tries > 400) g.clearInterval(timer);
    }, 25);
  }
}

/** `pageMain` as a script the page can include. */
export const PAGE_SCRIPT = "(" + pageMain.toString() + ")(globalThis);";
