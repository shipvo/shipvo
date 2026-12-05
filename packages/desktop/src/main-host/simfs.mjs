// Paths of the simulated desktop, for an Electron main process that uses real `fs`. A save dialog returns a path of the
// simulated OS (`C:\Users\me\Documents\a.txt`, `/Users/me/Documents/a.txt`, `/home/me/Documents/a.txt`). The app's own code
// then calls `fs.writeFile(thatPath, data)`. This module makes that work unchanged:
//   - a path inside the simulated home folder (or `/tmp` on mac and linux) is mapped to a real file under
//     `<userData>/fs/<os>/...`, which is inside the write confinement; reads and writes both go there;
//   - what the app writes there is mirrored into the page's simulated file system (so the file dialogs list it);
//   - a file that exists only in the page's simulated file system is copied to the real folder when the app first reads it.
// Folder listings of files that exist only in the page are not mirrored: a file shows up in `readdir` once it was read or written.
import path from "node:path";

const ROOTS = { windows: ["C:\\Users\\me"], mac: ["/Users/me", "/tmp"], linux: ["/home/me", "/tmp"] };

/** Pure mapping, no I/O. `simToReal` returns undefined for a path that is not in the simulated home; `realToSim` is the inverse. */
export function createPathMap({ os, userData }) {
  const base = path.resolve(userData, "fs", os);
  const roots = ROOTS[os] ?? ROOTS.linux;
  const win = os === "windows";
  const norm = (p) => (win ? p.replace(/\//g, "\\") : p.replace(/\\/g, "/"));
  const under = (p) => roots.some((r) => (win ? p.toLowerCase() === r.toLowerCase() || p.toLowerCase().startsWith(r.toLowerCase() + "\\") : p === r || p.startsWith(r + "/")));
  return {
    base,
    simToReal(p) {
      if (typeof p !== "string") return undefined;
      const s = norm(p);
      if (!under(s)) return undefined;
      const parts = win ? s.slice(3).split("\\") : s.split("/");
      const clean = path.posix.normalize("/" + parts.filter(Boolean).join("/")).split("/").filter(Boolean);
      return path.join(base, win ? "C" : ".", ...clean);
    },
    realToSim(real) {
      const rel = path.relative(base, path.resolve(real));
      if (rel.startsWith("..") || path.isAbsolute(rel)) return undefined;
      const parts = rel.split(path.sep).filter(Boolean);
      if (win) { parts.shift(); return "C:\\" + parts.join("\\"); }
      return "/" + parts.join("/");
    },
  };
}

// Functions whose first argument is a path (all forms: callback, Sync, promise). `exists` has no promise form.
const ONE = ["readFile", "writeFile", "appendFile", "mkdir", "rm", "rmdir", "unlink", "truncate", "readdir", "stat", "lstat", "access", "exists", "open", "createReadStream", "createWriteStream", "realpath", "readlink", "opendir", "utimes", "chmod", "copyFile", "cp", "rename", "symlink", "link"];
const TWO = new Set(["copyFile", "cp", "rename"]); // the second argument is a path too
const WRITES = new Set(["writeFile", "appendFile", "mkdir", "rm", "rmdir", "unlink", "truncate", "copyFile", "cp", "rename"]);
const MAKES_PARENT = new Set(["writeFile", "appendFile", "mkdir", "copyFile", "cp", "rename", "createWriteStream", "open", "symlink", "link"]);
const READS = new Set(["readFile", "stat", "lstat", "access", "exists", "open", "createReadStream", "readlink"]);

/**
 * Wraps `fsModule` (and `fsModule.promises`). Install it after the write confinement, so it runs first and the confinement sees real paths.
 * `mirror(op, simPath, data)` reports a change to the page (`op` is "write", "mkdir" or "rm", `data` a Buffer for "write").
 * `fetchFromPage(simPath)` asks the page for a file it holds and returns a Buffer or null (it may block).
 */
export function installSimFs(fsModule, { os, userData, mirror, fetchFromPage }) {
  const map = createPathMap({ os, userData });
  const orig = { existsSync: fsModule.existsSync.bind(fsModule), statSync: fsModule.statSync.bind(fsModule), readFileSync: fsModule.readFileSync.bind(fsModule), mkdirSync: fsModule.mkdirSync.bind(fsModule), writeFileSync: fsModule.writeFileSync.bind(fsModule) };

  function pull(sim, real) {
    if (!fetchFromPage || orig.existsSync(real)) return;
    let data = null;
    try { data = fetchFromPage(sim); } catch { /* the page did not answer: the read fails as it would for a missing file */ }
    if (data) { orig.mkdirSync(path.dirname(real), { recursive: true }); orig.writeFileSync(real, data); }
  }
  function report(sim, real, name) {
    if (!mirror) return;
    try {
      if (!orig.existsSync(real)) return mirror("rm", sim);
      const st = orig.statSync(real);
      if (st.isDirectory()) return mirror("mkdir", sim);
      mirror("write", sim, orig.readFileSync(real));
    } catch { /* mirroring never breaks the app */ }
    void name;
  }
  /** Maps the path arguments; returns the list of [sim, real] pairs that were mapped. */
  function rewrite(name, args) {
    const hits = [];
    const n = TWO.has(name) ? 2 : name === "symlink" || name === "link" ? 2 : 1;
    for (let i = 0; i < n && i < args.length; i++) {
      const real = map.simToReal(args[i]);
      if (real) { hits.push([args[i], real]); args[i] = real; }
    }
    return hits;
  }
  function settle(name, hits) {
    if (!WRITES.has(name)) return;
    for (const [sim, real] of hits) report(sim, real, name);
    // A rename or copy also puts something at the second path; report it from the first path's hit list order.
  }
  function wrapFn(target, fname, kind, base) {
    const f = target[fname];
    if (typeof f !== "function") return;
    target[fname] = function (...args) {
      const hits = rewrite(base, args);
      if (!hits.length) return f.apply(this, args);
      // The simulated folder exists in the page's file system, so create it on the real side before the app writes into it.
      if (MAKES_PARENT.has(base)) for (const [, real] of hits) { try { orig.mkdirSync(path.dirname(real), { recursive: true }); } catch { /* the write reports it */ } }
      if (READS.has(base)) for (const [sim, real] of hits) pull(sim, real);
      if (kind === "sync") { const r = f.apply(this, args); settle(base, hits); return r; }
      if (kind === "promise") return f.apply(this, args).then((r) => { settle(base, hits); return r; });
      // callback form (and streams): report when the callback fires, or when a write stream closes
      const cb = args[args.length - 1];
      if (base === "createWriteStream") { const s = f.apply(this, args); s.once("close", () => settle("writeFile", hits)); return s; }
      if (typeof cb === "function" && base !== "createReadStream") { args[args.length - 1] = function (...a) { settle(base, hits); return cb.apply(this, a); }; }
      return f.apply(this, args);
    };
  }
  for (const name of ONE) {
    wrapFn(fsModule, name, "callback", name);
    wrapFn(fsModule, name + "Sync", "sync", name);
    if (fsModule.promises && name !== "exists" && !/^create|^opendir$/.test(name)) wrapFn(fsModule.promises, name, "promise", name);
  }
  return map;
}
