// The server of `shipvo run windows|mac|linux`: the frame page at `/`, the web build under `/app/`, the desktop
// modules (`/__shipvo/desktop-frame.mjs`, `/__shipvo/desktop/...`), the agent channel and the main-process relay.
// Loopback, Host, Origin and token rules are the ones of `shipvo run` (run-protocol.ts, run-ws.ts).
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import { AGENT_PATH, MAIN_PATH, hostAllowed, isAgentRole, isLoopback, isMainRole, originAllowed, tokenMatches, type AgentRole, type MainRole, type RunInfo } from "./run-protocol.js";
import { desktopBridgeScript, type DesktopOS } from "./run-desktop-bridge.js";
import { acceptWebSocket, type Peer } from "./run-ws.js";

export const DESKTOP_OSES: readonly DesktopOS[] = ["windows", "mac", "linux"];
export const OS_LABEL: Record<DesktopOS, string> = { windows: "Windows", mac: "macOS", linux: "Linux" };
export const RELOAD_PATH = "/__shipvo/reload";
export const FRAME_MODULE_PATH = "/__shipvo/desktop-frame.mjs";
export const DESKTOP_MODULE_PREFIX = "/__shipvo/desktop/";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon",
  ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm", ".map": "application/json",
};

export type StripTypes = (source: string, file: string) => string;

/** `stripTypeScriptTypes` from `node:module`, or undefined on a Node that has not got it (it came with Node 22.13 and 23.2). */
export async function loadStripTypes(): Promise<StripTypes | undefined> {
  const m = (await import("node:module")) as unknown as { stripTypeScriptTypes?: (code: string, o?: { mode?: string; sourceUrl?: string }) => string };
  const fn = m.stripTypeScriptTypes;
  if (typeof fn !== "function") return undefined;
  return (source) => fn(source, { mode: "strip" });
}

export const NODE_TOO_OLD = "shipvo run windows|mac|linux needs Node 22.13 or newer (it uses node:module's stripTypeScriptTypes to serve @shipvo/desktop). You have Node " + process.versions.node + ". Install a newer Node, then try again.";

/** The folder of a package that holds `file`, found the way `loadFrameRenderer` finds @shipvo/sim: the app's install first, then the one next to this CLI. */
export function resolveFromBases(spec: string, bases: string[]): string | undefined {
  for (const base of bases) {
    try { return createRequire(base).resolve(spec); } catch { /* try the next base */ }
  }
  return undefined;
}

export type DesktopPackages = { frameFile: string; desktopSrc: string; desktopPkg: string };

/** Finds `@shipvo/sim/desktop-frame.mjs` and the `src/` folder of `@shipvo/desktop`. Throws a plain message when one is missing. */
export function locateDesktopPackages(bases: string[] = [process.cwd() + "/package.json", import.meta.url]): DesktopPackages {
  const frameFile = resolveFromBases("@shipvo/sim/desktop-frame.mjs", bases);
  if (!frameFile) throw new Error("This version of @shipvo/sim has no desktop frame. Update it: `npm i -D @shipvo/sim@latest` (or use your package manager).");
  const pkg = resolveFromBases("@shipvo/desktop/package.json", bases);
  if (!pkg) throw new Error("@shipvo/desktop is not installed in this app. Run `npm i -D @shipvo/desktop` (or use your package manager).");
  return { frameFile, desktopPkg: pkg, desktopSrc: join(dirname(pkg), "src") };
}

/**
 * Maps a request path under `/__shipvo/desktop/` to a file inside `root`, or undefined when it is not allowed.
 * Rejects `..` (also encoded), backslashes, NUL bytes, absolute paths and anything that resolves outside `root`.
 */
export function safeJoin(root: string, rel: string): string | undefined {
  if (!rel || rel.includes("\0") || rel.includes("\\")) return undefined;
  const parts = rel.split("/");
  if (parts.some((p) => p === "..")) return undefined;
  if (isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith("/")) return undefined;
  const base = resolve(root);
  const file = normalize(join(base, rel));
  return file.startsWith(base + sep) ? file : undefined;
}

/** `/__shipvo/desktop/host/index.ts` to `host/index.ts`, with percent-encoding decoded once. Undefined for anything odd. */
export function modulePathOf(urlPath: string): string | undefined {
  if (!urlPath.startsWith(DESKTOP_MODULE_PREFIX)) return undefined;
  let rel: string;
  try { rel = decodeURIComponent(urlPath.slice(DESKTOP_MODULE_PREFIX.length)); } catch { return undefined; }
  return rel || undefined;
}

// ---- the frame page ----

/** Makes text safe inside an inline script: no `</script`, no line separators. */
const BS = String.fromCharCode(92);
const inlineJson = (v: unknown) => JSON.stringify(v).replace(/</g, BS + "u003c").replace(new RegExp(String.fromCharCode(0x2028), "g"), BS + "u2028").replace(new RegExp(String.fromCharCode(0x2029), "g"), BS + "u2029");
const esc = (s: string) => s.replace(/[<>&"']/g, "");

/** What a main-process-aware frame page needs from `@shipvo/desktop/main-host`. */
export type MainPage = { script: string };

/**
 * The page that shows the desktop. It sets `__SHIPVO_DESKTOP__`, draws the frame from `/__shipvo/desktop-frame.mjs`,
 * creates the host from `/__shipvo/desktop/host/index.ts`, opens the `main` window on `/app/` (or leaves window creation to
 * the main process) and scales the desktop to the tab. An OS switcher and a light/dark switch call `host.set`.
 */
export function desktopFramePage(o: { os: DesktopOS; dark?: boolean; name: string; token?: string; main?: MainPage }): string {
  const dark = o.dark === true;
  const title = esc(o.name);
  const config = { os: o.os, dark, app: o.name };
  const mainBoot = o.main
    ? `{ const s = document.createElement("script"); s.textContent = ${inlineJson(o.main.script)}; document.body.appendChild(s); }`
    : `host.windows.create({ id: "main", title: ${inlineJson(o.name)}, url: "/app/" });`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} on ${OS_LABEL[o.os]} (simulated desktop)</title>
<style>
html,body{margin:0;height:100%;overflow:hidden;background:${dark ? "#15171a" : "#e8eaed"};font:14px system-ui,sans-serif}
#fit{position:absolute;left:50%;top:50%;transform-origin:center}
#stage{position:relative;overflow:hidden}
.top{position:fixed;left:12px;right:12px;top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;z-index:6;pointer-events:none}
.top>*{pointer-events:auto}
.tag{min-width:0;padding:3px 10px;border-radius:12px;background:#111;color:#fff;font-size:12px;overflow-wrap:anywhere}
.seg{display:inline-flex;gap:2px;padding:2px;border-radius:12px;background:#111}
.seg button,.dark-switch{border:0;border-radius:10px;padding:3px 10px;background:transparent;color:#fff;font:inherit;font-size:12px;cursor:pointer}
.seg button[aria-pressed="true"]{background:#4f46e5}
.dark-switch{background:#111}
.dark-switch[aria-pressed="true"]{background:#4f46e5}
.banner{position:fixed;left:50%;top:44px;transform:translateX(-50%);max-width:min(90vw,640px);box-sizing:border-box;max-height:30vh;overflow:auto;padding:6px 12px;border-radius:8px;background:#b3261e;color:#fff;font-size:12px;white-space:pre-wrap;z-index:9}
.banner[hidden]{display:none}
.updating{position:fixed;left:50%;bottom:6px;transform:translateX(-50%);padding:4px 10px;border-radius:999px;background:#1d2530;color:#fff;font-size:12px;z-index:9}
.updating[hidden]{display:none}
</style><style id="desktop-css"></style></head><body>
<div class="top" id="top"><div class="tag" role="status">Simulated desktop. The app's web build on a simulated <span id="os-name">${OS_LABEL[o.os]}</span> desktop.</div>
<div class="seg" role="group" aria-label="Operating system" data-part="os-switcher"><button type="button" data-os="windows" aria-pressed="${o.os === "windows"}">Windows</button><button type="button" data-os="mac" aria-pressed="${o.os === "mac"}">macOS</button><button type="button" data-os="linux" aria-pressed="${o.os === "linux"}">Linux</button></div>
<button type="button" class="dark-switch" id="dark-switch" role="switch" aria-checked="${dark}" aria-pressed="${dark}" data-part="dark-switch">Dark</button></div>
<div class="updating" id="updating" role="status" aria-live="polite" data-part="updating" hidden>Updating…</div>
<div class="banner" id="banner" role="alert" data-part="build-error" hidden></div>
<div id="fit"><div id="stage"></div></div>
<script>globalThis.__SHIPVO_DESKTOP__ = ${inlineJson(config)};</script>
<script type="module">
import { renderDesktop, desktopChrome, desktopStatusScript } from "${FRAME_MODULE_PATH}";
import { createDesktopHost } from "${DESKTOP_MODULE_PREFIX}host/index.ts";
const cfg = globalThis.__SHIPVO_DESKTOP__;
const frame = renderDesktop(cfg);
document.getElementById("desktop-css").textContent = frame.css;
const stage = document.getElementById("stage");
stage.style.width = frame.width + "px"; stage.style.height = frame.height + "px";
stage.innerHTML = frame.html;
const root = stage.querySelector('[data-part="desktop"]');
const host = createDesktopHost({ root, os: cfg.os, dark: cfg.dark, app: cfg.app, chrome: desktopChrome, appUrl: "/app/" });
globalThis.__SHIPVO_DESKTOP_HOST__ = host;
if (typeof desktopStatusScript === "function") { try { (0, eval)(desktopStatusScript()); } catch (e) {} }
${mainBoot}

// The switchers drive the host. The host tells us when an agent changed the desktop, so the buttons follow.
const names = { windows: "Windows", mac: "macOS", linux: "Linux" };
const osButtons = [...document.querySelectorAll("[data-part=os-switcher] button")];
const darkSwitch = document.getElementById("dark-switch");
function sync() {
  for (const b of osButtons) b.setAttribute("aria-pressed", String(b.dataset.os === host.os));
  darkSwitch.setAttribute("aria-pressed", String(host.dark)); darkSwitch.setAttribute("aria-checked", String(host.dark));
  document.getElementById("os-name").textContent = names[host.os];
  document.title = cfg.app + " on " + names[host.os] + " (simulated desktop)";
  document.body.style.background = host.dark ? "#15171a" : "#e8eaed";
}
for (const b of osButtons) b.onclick = () => host.set({ os: b.dataset.os });
darkSwitch.onclick = () => host.set({ dark: !host.dark });
host.on("change", sync); sync();

// Scale the desktop to fit the tab. The banner sits above it.
function fit() {
  const top = document.getElementById("top"), b = document.getElementById("banner");
  let t = top.offsetHeight + 20;
  if (!b.hidden) { b.style.top = t - 6 + "px"; t += b.offsetHeight + 6; }
  const ah = Math.max(100, innerHeight - t - 10);
  const s = Math.min(1, (innerWidth - 24) / frame.width, ah / frame.height);
  const e = document.getElementById("fit");
  e.style.left = "50%"; e.style.top = t + ah / 2 + "px";
  e.style.width = frame.width + "px"; e.style.height = frame.height + "px";
  e.style.transform = "translate(-50%,-50%) scale(" + s + ")";
}
globalThis.fit = fit;
addEventListener("resize", fit); fit();

// Rebuilds: show the banner on an error, reload every window's app when a build lands.
if (window.EventSource) {
  const banner = document.getElementById("banner"), updating = document.getElementById("updating");
  const es = new EventSource("${RELOAD_PATH}");
  es.onmessage = (m) => {
    let d; try { d = JSON.parse(m.data); } catch { return; }
    if (d.type === "building") { if (!banner.hidden) { banner.hidden = true; fit(); } updating.hidden = false; }
    else if (d.type === "error") { updating.hidden = true; banner.textContent = d.message; banner.hidden = false; fit(); }
    else if (d.type === "reload") {
      updating.hidden = true; if (!banner.hidden) { banner.hidden = true; fit(); }
      for (const w of host.windows.list()) { const f = host.windows.frameOf(w.id); try { f.contentWindow.location.reload(); } catch { f.src = f.src; } }
    }
  };
}
</script>
${o.token ? `<script src="/__shipvo/bridge.js" data-token="${o.token}"></script>` : ""}</body></html>`;
}

// ---- server ----

export type DesktopServer = {
  server: Server; port: number; token: string; mainToken: string;
  notify: (ev: { type: "reload" } | { type: "error"; message: string } | { type: "building" }) => void;
  close: () => Promise<void>;
  /** Names the roles currently connected on each channel (for tests and logs). */
  connected: () => { agent: AgentRole[]; main: MainRole[] };
};

export type DesktopServerOptions = {
  dir: string; os: DesktopOS; name: string; appId?: string; port?: number; projectDir?: string;
  frameFile: string; desktopSrc: string; stripTypes: StripTypes;
  /** Makes the page script from `@shipvo/desktop/main-host`'s `mainPageScript`, given the page's token. With it the main process creates the windows. */
  mainScript?: (pageToken: string) => string;
};

const QUEUE_MAX = 200;

/** Serves the desktop simulator. Port 0 picks a free port. Resolves once listening. */
export async function startDesktopServer(opts: DesktopServerOptions): Promise<DesktopServer> {
  const root = resolve(opts.dir);
  const srcRoot = resolve(opts.desktopSrc);
  const token = randomBytes(24).toString("hex");
  // The page and the main host get their own credentials: random, in memory only, never in run.json, each valid for one role.
  const pageToken = randomBytes(24).toString("hex");
  const mainToken = randomBytes(24).toString("hex");
  const bridge = desktopBridgeScript();
  const page = (os: DesktopOS, dark: boolean) => desktopFramePage({ os, dark, name: opts.name, token: pageToken, main: opts.mainScript ? { script: opts.mainScript(pageToken) } : undefined });
  let boundPort = -1;
  const watchers = new Set<ServerResponse>();
  const notify: DesktopServer["notify"] = (ev) => { for (const w of watchers) w.write(`data: ${JSON.stringify(ev)}\n\n`); };
  const stripped = new Map<string, { mtime: number; code: string }>();
  const frameSource = () => readFileSync(opts.frameFile);

  const server = createServer((req, res) => {
    if (!hostAllowed(req.headers.host, boundPort)) { res.writeHead(403); return void res.end("Forbidden"); }
    let path: string;
    try { path = decodeURIComponent((req.url ?? "/").split("?")[0]); }
    catch { res.writeHead(400); return void res.end("Bad request"); }
    if (path === "/app") { res.writeHead(302, { location: "/app/" }); return void res.end(); }
    if (path === "/" || path === "/index.html") {
      const q = new URL(req.url ?? "/", "http://x").searchParams;
      const os = DESKTOP_OSES.find((x) => x === q.get("os")) ?? opts.os;
      res.writeHead(200, { "content-type": TYPES[".html"], "cache-control": "no-store" });
      return void res.end(page(os, q.get("dark") === "1"));
    }
    if (path === RELOAD_PATH) {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(": ok\n\n");
      watchers.add(res);
      req.on("close", () => watchers.delete(res));
      return;
    }
    if (path === "/__shipvo/bridge.js") { res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" }); return void res.end(bridge); }
    if (path === FRAME_MODULE_PATH) {
      try { const body = frameSource(); res.writeHead(200, { "content-type": TYPES[".mjs"], "cache-control": "no-store" }); return void res.end(body); }
      catch { res.writeHead(404); return void res.end("Not found"); }
    }
    if (path.startsWith(DESKTOP_MODULE_PREFIX)) {
      const rel = modulePathOf(path);
      const file = rel === undefined ? undefined : safeJoin(srcRoot, rel);
      if (!file) { res.writeHead(403); return void res.end("Forbidden"); }
      if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return void res.end("Not found"); }
      const ext = extname(file).toLowerCase();
      if (ext === ".ts" || ext === ".mts") {
        try {
          const mtime = statSync(file).mtimeMs;
          let hit = stripped.get(file);
          if (!hit || hit.mtime !== mtime) { hit = { mtime, code: opts.stripTypes(readFileSync(file, "utf8"), file) }; stripped.set(file, hit); }
          res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" });
          return void res.end(hit.code);
        } catch (e) { res.writeHead(500, { "content-type": TYPES[".txt"] }); return void res.end(`Cannot serve ${rel}: ${(e as Error).message}`); }
      }
      if (ext === ".js" || ext === ".mjs") { res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" }); return void res.end(readFileSync(file)); }
      res.writeHead(403); return void res.end("Forbidden"); // only modules are served from the package
    }
    if (path.startsWith("/__shipvo/")) { res.writeHead(404); return void res.end("Not found"); }
    // The build. Its files are asked for under /app/ (and, for an absolute asset path, at /).
    const rel0 = path.startsWith("/app/") ? path.slice(4) : path;
    const rel = rel0.endsWith("/") ? rel0 + "index.html" : rel0;
    const file = rel.includes("\0") || rel.includes("\\") ? undefined : normalize(join(root, rel));
    if (!file || (file !== root && !file.startsWith(root + sep))) { res.writeHead(403); return void res.end("Forbidden"); }
    let target = file;
    if (!existsSync(target) || !statSync(target).isFile()) {
      // A client-side route inside the frame (a reload on /app/settings): serve the app shell.
      const spa = path.startsWith("/app/") && !extname(path) ? join(root, "index.html") : "";
      if (!spa || !existsSync(spa)) { res.writeHead(404); return void res.end("Not found"); }
      target = spa;
    }
    res.writeHead(200, { "content-type": TYPES[extname(target).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(target));
  });

  const agent: Partial<Record<AgentRole, Peer>> = {};
  const main: Partial<Record<MainRole, Peer>> = {};
  const queues: Record<MainRole, string[]> = { main: [], page: [] };
  const sockets = new Set<import("node:stream").Duplex>(); // upgraded sockets are not tracked by the http server
  server.on("upgrade", (req, socket) => {
    const refuse = (line: string) => socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    const url = new URL(req.url ?? "/", "http://localhost");
    const isAgent = url.pathname === AGENT_PATH, isMain = url.pathname === MAIN_PATH;
    if (!isAgent && !isMain) return refuse("404 Not Found");
    if (!isLoopback(req.socket.remoteAddress)) return refuse("403 Forbidden");
    if (!hostAllowed(req.headers.host, boundPort) || !originAllowed(req.headers.origin, boundPort)) return refuse("403 Forbidden");
    sockets.add(socket); socket.once("close", () => sockets.delete(socket));
    const given = url.searchParams.get("token");
    const role = url.searchParams.get("role");
    if (isAgent) {
      const ok = tokenMatches(given, token) || (role === "screen" && tokenMatches(given, pageToken));
      if (!ok) return refuse("401 Unauthorized");
      if (!isAgentRole(role)) return refuse("400 Bad Request");
      const other: AgentRole = role === "screen" ? "driver" : "screen";
      const peer = acceptWebSocket(req, socket, (text) => {
        try { JSON.parse(text); } catch { return; }
        agent[other]?.send(text);
      }, () => { if (agent[role] === peer) delete agent[role]; });
      if (!peer) return;
      const old = agent[role];
      agent[role] = peer;
      old?.close();
      return;
    }
    // The main-process relay: `main` is the Node host, `page` is the frame page.
    const ok = tokenMatches(given, token) || (role === "main" && tokenMatches(given, mainToken)) || (role === "page" && tokenMatches(given, pageToken));
    if (!ok) return refuse("401 Unauthorized");
    if (!isMainRole(role)) return refuse("400 Bad Request");
    const other: MainRole = role === "main" ? "page" : "main";
    const peer = acceptWebSocket(req, socket, (text) => {
      try { JSON.parse(text); } catch { return; }
      const to = main[other];
      if (to) to.send(text);
      else { const q = queues[other]; q.push(text); if (q.length > QUEUE_MAX) q.shift(); } // the other side is not there yet (or reloading)
    }, () => { if (main[role] === peer) delete main[role]; });
    if (!peer) return;
    const old = main[role];
    main[role] = peer;
    old?.close();
    // Messages that were waiting for this side go out now, in order.
    const waiting = queues[role].splice(0);
    for (const t of waiting) peer.send(t);
  });

  const infoPath = opts.projectDir ? join(resolve(opts.projectDir), ".shipvo", "run.json") : undefined;
  const cleanup = () => { if (infoPath) rmSync(infoPath, { force: true }); };
  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port ?? 0, "127.0.0.1", () => {
      const port = (server.address() as { port: number }).port;
      boundPort = port;
      if (infoPath) {
        const info: RunInfo = { port, platform: opts.os, app: opts.appId ?? opts.name, token, pid: process.pid };
        mkdirSync(join(infoPath, ".."), { recursive: true });
        writeFileSync(infoPath, JSON.stringify(info, null, 2) + "\n", { mode: 0o600 });
      }
      ok({
        server, port, token, mainToken, notify,
        connected: () => ({ agent: Object.keys(agent) as AgentRole[], main: Object.keys(main) as MainRole[] }),
        close: () => new Promise<void>((r) => { cleanup(); for (const w of watchers) w.end(); for (const p of [...Object.values(agent), ...Object.values(main)]) p?.close(); server.close(() => r()); for (const k of sockets) k.destroy(); server.closeAllConnections?.(); }),
      });
    });
  });
}
