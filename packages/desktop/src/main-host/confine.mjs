// Keeps the main process's file writes inside one folder (`<project>/.shipvo/userData`). Reads stay real.
// `installFsConfinement(fs, root)` wraps the write functions of an `fs` object (and `fs.promises`) so a write outside
// `root` fails with a clear error. Callback functions get the error in their callback, promise functions reject, the
// rest throw.
import path from "node:path";
import { fileURLToPath } from "node:url";

const WRITE_FIRST = ["writeFile", "appendFile", "mkdir", "rm", "rmdir", "unlink", "truncate", "mkdtemp", "chmod", "lchmod", "chown", "lchown", "utimes", "lutimes", "createWriteStream", "writev"];
const WRITE_SECOND = ["symlink", "link"]; // the second argument is the new path; the first is only read
const WRITE_BOTH = ["rename"];
const WRITE_DEST = ["copyFile", "cp"]; // the second argument is written, the first only read

export function isWriteFlag(flags) {
  if (flags === undefined || flags === null) return false;
  if (typeof flags === "number") return (flags & (1 | 2 | 64 | 512 | 1024)) !== 0; // O_WRONLY | O_RDWR | O_CREAT | O_TRUNC | O_APPEND
  return /[wa+]/.test(String(flags));
}

export function installFsConfinement(fsModule, root) {
  const base = path.resolve(root);
  const toPath = (p) => {
    if (typeof p === "number") return null; // a file descriptor: opened earlier, already checked
    if (p instanceof URL) return fileURLToPath(p);
    return path.resolve(String(p));
  };
  const allowed = (abs) => { const rel = path.relative(base, abs); return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel)); };
  const refuse = (p, fn) => {
    const err = new Error(`Shipvo desktop simulator: ${fn} refused to write "${p}". A simulated app may write only inside ${base} (app.getPath("userData")).`);
    err.code = "EACCES"; err.syscall = fn; err.path = p;
    return err;
  };
  const check = (p, fn) => { const abs = p === undefined ? null : toPath(p); if (abs !== null && !allowed(abs)) throw refuse(abs, fn); };

  function wrap(target, name, kind, picks) {
    const orig = target[name];
    if (typeof orig !== "function") return;
    target[name] = function (...args) {
      try { picks(args); } catch (err) {
        if (kind === "promise") return Promise.reject(err);
        const cb = args[args.length - 1];
        if (kind === "callback" && typeof cb === "function") { process.nextTick(cb, err); return undefined; }
        throw err;
      }
      return orig.apply(this, args);
    };
  }
  const targetsOf = (target, kind, spec, suffixSync) => {
    for (const [name, picks] of spec) {
      wrap(target, name, kind, picks);
      if (suffixSync) wrap(target, name + "Sync", "sync", picks);
    }
  };

  const specs = [];
  for (const n of WRITE_FIRST) specs.push([n, (a) => { if (n === "createWriteStream" && a[1] && typeof a[1] === "object" && a[1].fd !== undefined && a[0] == null) return; check(a[0], n); }]);
  for (const n of WRITE_SECOND) specs.push([n, (a) => check(a[1], n)]);
  for (const n of WRITE_BOTH) specs.push([n, (a) => { check(a[0], n); check(a[1], n); }]);
  for (const n of WRITE_DEST) specs.push([n, (a) => check(a[1], n)]);
  const openSpec = [["open", (a) => { if (isWriteFlag(typeof a[1] === "function" ? undefined : a[1])) check(a[0], "open"); }]];

  // Callback and sync forms on `fs`.
  targetsOf(fsModule, "callback", specs.filter(([n]) => n !== "createWriteStream"), true);
  wrap(fsModule, "createWriteStream", "sync", specs.find(([n]) => n === "createWriteStream")[1]);
  wrap(fsModule, "open", "callback", openSpec[0][1]);
  wrap(fsModule, "openSync", "sync", openSpec[0][1]);
  // Promise form on `fs.promises` (the same object `fs/promises` exports).
  if (fsModule.promises) {
    targetsOf(fsModule.promises, "promise", specs.filter(([n]) => n !== "createWriteStream" && n !== "writev"), false);
    wrap(fsModule.promises, "open", "promise", openSpec[0][1]);
  }
  return { root: base };
}
