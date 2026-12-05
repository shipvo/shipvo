// Capabilities: the permissions an app's `src-tauri/capabilities/*.json` grants.
//
// The Vite plugin fills `globalThis.__SHIPVO_TAURI_CAPABILITIES__` on the top page (the run page) before the app loads:
// an array of permission identifiers, such as "core:default", "dialog:allow-open", "fs:allow-read-text-file".
// An entry may also be an object `{ identifier: "fs:scope", allow?: [{ path }], deny?: [{ path }] }` to carry an fs scope.
// When the global is absent, every call is allowed and `capability.unchecked` is logged once.
// When it is present, a call without a permission rejects with a message like the real runtime's and logs `capability.denied`.
import { logEvent, state } from "./_host.ts";

export type CapabilityEntry = string | { identifier: string; allow?: { path?: string; name?: string }[]; deny?: { path?: string; name?: string }[] };

function read(): CapabilityEntry[] | null {
  const g = globalThis as unknown as { __SHIPVO_TAURI_CAPABILITIES__?: CapabilityEntry[]; top?: { __SHIPVO_TAURI_CAPABILITIES__?: CapabilityEntry[] } | null };
  let v: CapabilityEntry[] | undefined;
  try {
    v = g.__SHIPVO_TAURI_CAPABILITIES__ ?? g.top?.__SHIPVO_TAURI_CAPABILITIES__;
  } catch {
    v = g.__SHIPVO_TAURI_CAPABILITIES__;
  }
  return Array.isArray(v) ? v : null;
}

const ALL = "*";
/** What `<plugin>:default` grants. Read from the plugin documentation pages; the core window set is from memory. */
const DEFAULTS: Record<string, string[] | "*"> = {
  "core:window": ["get-all-windows", "scale-factor", "inner-position", "outer-position", "inner-size", "outer-size", "is-fullscreen", "is-minimized", "is-maximized", "is-focused", "is-decorated", "is-resizable", "is-maximizable", "is-minimizable", "is-closable", "is-visible", "title", "current-monitor", "primary-monitor", "monitor-from-point", "available-monitors", "cursor-position", "theme", "internal-toggle-maximize"],
  "core:app": ["version", "name", "tauri-version", "identifier"],
  "core:event": ALL,
  "core:path": ALL,
  "core:menu": ALL,
  "core:tray": ALL,
  "core:image": ALL,
  "core:resources": ALL,
  "core:webview": ["get-all-webviews", "webview-position", "webview-size", "internal-toggle-devtools"],
  dialog: ["ask", "confirm", "message", "save", "open"],
  notification: ALL,
  os: ALL,
  opener: ["open-url", "reveal-item-in-dir", "default-urls"],
  shell: ["open"],
  store: ALL,
  process: ["exit", "restart"],
  log: ALL,
  fs: [],
  "clipboard-manager": ALL, // default set not confirmed; lenient on purpose
  "global-shortcut": ALL, // default set not confirmed; lenient on purpose
};

const FS_READ = new Set(["read-text-file", "read-file", "read-dir", "exists", "stat", "lstat", "size", "open", "read-text-file-lines"]);

function ids(caps: CapabilityEntry[]): Set<string> {
  return new Set(caps.map((c) => (typeof c === "string" ? c : c.identifier)));
}

function has(caps: CapabilityEntry[], permission: string): boolean {
  const set = ids(caps);
  if (set.has(permission)) return true;
  const parts = permission.split(":");
  const action = parts.pop()!.replace(/^allow-/, "");
  const scope = parts.join(":");
  const plugin = parts[0];
  if (set.has(`${plugin}:default`) || set.has(`${scope}:default`)) {
    const d = DEFAULTS[scope] ?? DEFAULTS[plugin] ?? [];
    if (d === ALL || d.includes(action)) return true;
  }
  if (plugin === "fs") {
    if (FS_READ.has(action) && set.has("fs:read-all")) return true;
    if (!FS_READ.has(action) && set.has("fs:write-all")) return true;
  }
  return false;
}

/** Throws (as a string, like the real runtime rejects) when the app has not been granted `permission`. */
export function need(permission: string, command: string): void {
  const caps = read();
  if (!caps) {
    const st = state();
    if (!st.bag.capWarned) {
      st.bag.capWarned = true;
      logEvent("capability.unchecked", { note: "no capability config was provided; every call is allowed", first: permission });
    }
    return;
  }
  if (has(caps, permission)) return;
  logEvent("capability.denied", { permission, command });
  throw `${command} not allowed. Permissions associated with this command: ${permission}`;
}

function globToRegExp(pattern: string): RegExp {
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        out += ".*";
        i++;
        if (pattern[i + 1] === "/") i++;
      } else out += "[^/]*";
    } else out += c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`, "i");
}

const VARS: Record<string, number> = {
  $AUDIO: 1, $CACHE: 2, $CONFIG: 3, $DATA: 4, $LOCALDATA: 5, $DOCUMENT: 6, $DOWNLOAD: 7, $PICTURE: 8, $PUBLIC: 9, $VIDEO: 10,
  $RESOURCE: 11, $TEMP: 12, $APPCONFIG: 13, $APPDATA: 14, $APPLOCALDATA: 15, $APPCACHE: 16, $APPLOG: 17, $DESKTOP: 18, $EXE: 19,
  $FONT: 20, $HOME: 21, $RUNTIME: 22, $TEMPLATE: 23,
};

const norm = (p: string) => p.replace(/\\/g, "/");

/** Checks an absolute fs path against the scope. `dirPath` resolves `$VAR` folders. Rejects with a string when not allowed. */
export function needPath(permission: string, command: string, path: string, dirPath: (n: number) => string): void {
  if (path.split(/[\\/]/).includes("..")) {
    logEvent("capability.denied", { permission, command, path, reason: "parent directory segment" });
    throw `forbidden path: ${path}, parent directory components (..) are not allowed`;
  }
  const caps = read();
  if (!caps) return;
  const target = norm(path);
  const expand = (p: string) => {
    let s = norm(p);
    for (const [v, n] of Object.entries(VARS)) if (s.startsWith(v)) s = norm(dirPath(n)) + s.slice(v.length);
    return s;
  };
  const allow: string[] = [];
  const deny: string[] = [];
  let anyScope = false;
  for (const c of caps) {
    if (typeof c === "string" || !c.identifier.startsWith("fs:")) continue;
    for (const a of c.allow ?? []) if (a.path) { allow.push(expand(a.path)); anyScope = true; }
    for (const d of c.deny ?? []) if (d.path) deny.push(expand(d.path));
  }
  if (!anyScope) for (const n of [13, 14, 15, 16, 17]) allow.push(norm(dirPath(n)) + "/**");
  const hit = (list: string[]) => list.some((g) => globToRegExp(g).test(target) || globToRegExp(g.replace(/\/\*\*$/, "")).test(target));
  if (hit(deny) || !hit(allow)) {
    logEvent("capability.denied", { permission, command, path });
    throw `forbidden path: ${path}, maybe it is not allowed on the scope for \`${permission.split(":").pop()}\` permission in your capability file`;
  }
}
