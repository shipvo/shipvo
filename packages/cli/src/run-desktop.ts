// `shipvo run windows|mac|linux`: build the app's web export for a simulated desktop, serve it inside a desktop frame
// (window chrome, menu bar, taskbar or dock, tray) in a browser tab, and let an agent drive it over the agent channel.
// The phone twin is run.ts. No Electron binary, no Rust toolchain.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, watch, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.js";
import { DESKTOP_OSES, NODE_TOO_OLD, OS_LABEL, loadStripTypes, locateDesktopPackages, startDesktopServer, type DesktopServer } from "./run-desktop-server.js";
import type { DesktopOS } from "./run-desktop-bridge.js";
import { ensureShipvoIgnored, openBrowser } from "./run.js";
import { portFree, watchAndRebuild } from "./sim.js";

export type DesktopRunOptions = { os: DesktopOS; open: boolean; port?: number; dir?: string; build?: string; main?: string; noMain: boolean };

export const DEFAULT_DESKTOP_BUILD = "npx vite build --outDir .shipvo/desktop-dist --base ./";
export const DESKTOP_DIST = join(".shipvo", "desktop-dist");

export const RUN_DESKTOP_USAGE = `Usage: shipvo run windows|mac|linux [options]

Runs the app's web build on a simulated Windows, macOS or Linux desktop in your browser.

Options:
  --no-open        do not open the browser
  --port <n>       serve on this port (default: a free port)
  --dir <folder>   serve this built web folder and skip the build
  --build "<cmd>"  build with this command (default: ${DEFAULT_DESKTOP_BUILD}), run with SHIPVO_DESKTOP=1
  --main <file>    run this Electron main file (default: "main" in package.json when electron is a dependency)
  --no-main        do not run a main process

Example: shipvo run windows`;

/** True when `shipvo run` was asked for a desktop: a word that is not a flag's value names a desktop OS. */
export function isDesktopRun(argv: string[]): boolean {
  for (let i = 0; i < argv.length; i++) {
    if (["--port", "--dir", "--build", "--main"].includes(argv[i])) { i++; continue; }
    if ((DESKTOP_OSES as readonly string[]).includes(argv[i])) return true;
  }
  return false;
}

/** Parses `run windows|mac|linux` arguments. Throws a plain message for anything it does not know. */
export function parseDesktopArgs(argv: string[]): DesktopRunOptions {
  let os: DesktopOS | undefined; let open = true; let port: number | undefined; let dir: string | undefined; let build: string | undefined; let main: string | undefined; let noMain = false;
  const value = (i: number, flag: string, what: string) => {
    const v = argv[i];
    if (!v || v.startsWith("--")) throw new Error(`${flag} needs ${what}.`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "windows" || a === "mac" || a === "linux") { if (os && os !== a) throw new Error(`Say one desktop: got ${os} and ${a}.`); os = a; }
    else if (a === "--no-open") open = false;
    else if (a === "--no-main") noMain = true;
    else if (a === "--port") {
      const v = argv[++i];
      if (!v || !/^\d+$/.test(v) || Number(v) > 65535) throw new Error(`--port needs a number from 0 to 65535, got "${v ?? ""}".`);
      port = Number(v);
    } else if (a === "--dir") dir = value(++i, "--dir", "the folder of a built web app");
    else if (a === "--build") build = value(++i, "--build", 'a build command, for example --build "npm run build:web"');
    else if (a === "--main") main = value(++i, "--main", "the path of an Electron main file");
    else throw new Error(`Unknown argument "${a}". Usage: shipvo run windows|mac|linux [--no-open] [--port <n>] [--dir <folder>] [--build "<cmd>"] [--main <file>] [--no-main]`);
  }
  if (!os) throw new Error("Say which desktop: shipvo run windows, shipvo run mac or shipvo run linux. Try: shipvo run windows");
  if (dir && build) throw new Error("--dir serves a folder that is already built; it cannot be combined with --build.");
  if (main && noMain) throw new Error("--main and --no-main contradict each other. Use one.");
  return { os, open, port, dir, build, main, noMain };
}

/** The Electron main file to run: `--main`, else `package.json`'s `main` when `electron` is a dependency. Undefined for none. Throws when `--main` names a missing file. */
export function resolveMainFile(projectDir: string, o: { main?: string; noMain?: boolean }): string | undefined {
  if (o.noMain) return undefined;
  if (o.main) {
    const f = resolve(projectDir, o.main);
    if (!existsSync(f) || !statSync(f).isFile()) throw new Error(`--main ${o.main}: no such file in ${projectDir}.`);
    return f;
  }
  try {
    const p = JSON.parse(readFileSync(join(projectDir, "package.json"), "utf8"));
    const deps = { ...p.dependencies, ...p.devDependencies };
    if (!deps.electron || typeof p.main !== "string") return undefined;
    const f = resolve(projectDir, p.main);
    return existsSync(f) && statSync(f).isFile() ? f : undefined;
  } catch { return undefined; }
}

/** Names the module or file a desktop web build failed on, from the build's output. */
export function describeDesktopBuildFailure(output: string): string {
  const eng = /Invalid semver version "([^"]+)" does not match "v?([^"]+)" for "runtime"/.exec(output);
  if (eng) return `The app needs Node ${eng[1]} and this machine runs Node ${eng[2]}. Switch to that Node version, then start again.`;
  if (/vite(?:\.cmd)?'? is not recognized|vite: (?:command )?not found|Cannot find (?:module|package) ['"]vite['"]|could not determine executable to run/i.test(output)) {
    return 'The desktop build runs Vite and it is not installed in this app. Run `npm i -D vite`, or pass your own build with --build "<command>".';
  }
  const m = /Could not resolve ["']([^"']+)["'](?: from ["']([^"']+)["'])?/.exec(output)
    ?? /Failed to resolve import ["']([^"']+)["'](?: from ["']([^"']+)["'])?/.exec(output)
    ?? /Cannot find module ['"]([^'"]+)['"]/.exec(output);
  if (m) return `The app cannot build for the desktop simulator: ${m[1]} fails to resolve${m[2] ? ` (from ${m[2]})` : ""}. Install it, or alias it for SHIPVO_DESKTOP builds.`;
  if (/\.node['"]?\b/.test(output) && /(native|addon|dlopen|Unexpected character)/i.test(output)) return "The app cannot build for the desktop simulator: a native addon (.node module) has no simulator build.";
  const err = /^\s*(?:\[?\w*\]? )?(\w*Error): (?:(\S+\.(?:tsx?|jsx?|json|vue|svelte)): )?(.+)$/m.exec(output);
  if (err?.[2]) return `The app cannot build for the desktop simulator (in ${err[2]}): ${err[3].trim().slice(0, 240)}`;
  const last = output.trim().split("\n").filter((l) => !/A complete log of this run can be found in/.test(l)).slice(-1)[0] ?? "";
  return `The app cannot build for the desktop simulator: ${last || "see the build output above"}.`;
}

/**
 * Builds the web export for the simulated desktop into `<root>/.shipvo/desktop-dist` with `SHIPVO_DESKTOP=1`.
 * The command is a shell command. A failed build restores the last good build and rejects with a plain message
 * (the build's own output is in `output`).
 */
export function buildDesktop(root: string, command: string = DEFAULT_DESKTOP_BUILD, echo = true): Promise<void> {
  const dist = join(root, DESKTOP_DIST), prev = join(root, ".shipvo", "desktop-prev");
  rmSync(prev, { recursive: true, force: true });
  const hadBuild = existsSync(dist);
  if (hadBuild) cpSync(dist, prev, { recursive: true });
  const restore = () => { if (hadBuild) { rmSync(dist, { recursive: true, force: true }); try { cpSync(prev, dist, { recursive: true }); } catch { /* keep going */ } } rmSync(prev, { recursive: true, force: true }); };
  return new Promise((ok, fail) => {
    const p = spawn(command, { cwd: root, shell: true, env: { ...process.env, SHIPVO_DESKTOP: "1" }, stdio: ["ignore", "pipe", "pipe"] });
    let head = "", tail = "";
    for (const [stream, out] of [[p.stdout!, process.stdout], [p.stderr!, process.stderr]] as const) {
      stream.on("data", (d) => { if (echo) out.write(d); if (head.length < 4000) head = (head + d).slice(0, 4000); else tail = (tail + d).slice(-4000); });
    }
    p.on("error", (e) => { restore(); fail(e); });
    p.on("close", (code) => {
      if (code !== 0) {
        restore();
        const output = head + (tail ? `\n${tail}` : "");
        return fail(Object.assign(new Error(describeDesktopBuildFailure(output || `build exited with code ${code}`)), { output }));
      }
      if (!existsSync(join(dist, "index.html"))) { restore(); return fail(new Error(`The build finished but ${DESKTOP_DIST}/index.html does not exist. Make your build command write to ${DESKTOP_DIST}.`)); }
      rmSync(prev, { recursive: true, force: true });
      ok();
    });
  });
}

// ---- the main process ----

/** What `@shipvo/desktop/main-host` exports that the run command uses. */
export type MainHostHandle = { readonly pid: number | undefined; stop(): Promise<void>; onExit(cb: (code: number | null, signal: string | null) => void): void };
export type MainHostModule = {
  startMainHost(o: { main: string; projectDir: string; port: number; token: string; os: DesktopOS; onOutput?: (line: string, stream: "stdout" | "stderr") => void }): MainHostHandle;
  mainPageScript(o?: { url?: string; token?: string; appUrl?: string; expectMain?: boolean; waitMs?: number }): string;
};

/** Stops what `startMainHost` returned: a function, an object with `stop` or `close` or `kill`, or a promise of one. */
export async function stopMainHandle(h: unknown): Promise<void> {
  const v = await h;
  if (typeof v === "function") { await v(); return; }
  const o = v as { stop?: () => unknown; close?: () => unknown; kill?: () => unknown } | undefined | null;
  if (!o) return;
  if (typeof o.stop === "function") await o.stop();
  else if (typeof o.close === "function") await o.close();
  else if (typeof o.kill === "function") o.kill();
}

/**
 * Imports a TypeScript module that only imports Node modules and files next to it, with its types removed. Node does not strip
 * types of files under node_modules, so a published CLI cannot import `@shipvo/desktop`'s `.ts` directly. The stripped code is
 * written to a temporary `.mjs` file; relative imports and `import.meta.url` are pointed back at the original folder.
 */
export async function importStripped(file: string, strip: (code: string) => string, tmpRoot: string = tmpdir()): Promise<unknown> {
  const orig = pathToFileURL(resolve(file)).href;
  const dir = pathToFileURL(dirname(resolve(file)) + sep).href;
  let code = strip(readFileSync(file, "utf8"));
  // `from "./x.mjs"` and `import("./x.mjs")` keep working from the temporary folder.
  code = code.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']+)\2/g, (_m, pre: string, q: string, spec: string) => pre + q + new URL(spec, dir).href + q);
  code = code.replace(/\bimport\.meta\.url\b/g, JSON.stringify(orig));
  const out = mkdtempSync(join(tmpRoot, "shipvo-main-host-"));
  const target = join(out, basename(file).replace(/\.[mc]?ts$/, "") + ".mjs");
  writeFileSync(target, code);
  try { return await import(pathToFileURL(target).href); }
  finally { rmSync(out, { recursive: true, force: true }); }
}

/** Loads `@shipvo/desktop/main-host`. Returns the reason when it cannot be loaded. */
export async function loadMainHost(desktopPkg: string, strip: (code: string) => string): Promise<{ mod: MainHostModule } | { error: string }> {
  try {
    const file = join(dirname(desktopPkg), "src", "main-host", "index.ts");
    if (!existsSync(file)) return { error: "this version of @shipvo/desktop has no main-process host" };
    const mod = (await importStripped(file, strip)) as Partial<MainHostModule>;
    if (typeof mod.startMainHost !== "function" || typeof mod.mainPageScript !== "function") return { error: "@shipvo/desktop/main-host has no startMainHost or mainPageScript" };
    return { mod: mod as MainHostModule };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Runs the main host and restarts it on demand. Always stops the old one first. */
export function createMainRunner(opts: { start: () => unknown; log?: (line: string) => void }) {
  const log = opts.log ?? ((l) => console.error(l));
  let handle: unknown; let running = false; let chain: Promise<void> = Promise.resolve();
  const startNow = async () => {
    try { handle = opts.start(); await handle; running = true; }
    catch (e) { running = false; handle = undefined; log(`The main process did not start: ${(e as Error).message}`); }
  };
  const stopNow = async () => {
    const h = handle; handle = undefined; running = false;
    if (h !== undefined) { try { await stopMainHandle(h); } catch (e) { log(`The main process did not stop cleanly: ${(e as Error).message}`); } }
  };
  const queue = (fn: () => Promise<void>) => (chain = chain.then(fn, fn));
  return { start: () => queue(startNow), stop: () => queue(stopNow), restart: () => queue(async () => { await stopNow(); await startNow(); }), isRunning: () => running };
}

/** True when a saved file is part of the main process: the main file itself, or a script next to it. */
export function isMainSource(mainFile: string, changed: string): boolean {
  const f = resolve(changed);
  if (f === resolve(mainFile)) return true;
  return dirname(f) === dirname(resolve(mainFile)) && /\.(?:[cm]?[jt]s)$/.test(f);
}

/** Watches the project for saves to the main-process files and calls `onChange` (debounced). Returns a stop function. */
export function watchMain(projectDir: string, mainFile: string, onChange: () => void, debounceMs = 300): () => void {
  let timer: NodeJS.Timeout | undefined; let closed = false;
  const w = watch(projectDir, { recursive: true }, (_ev, file) => {
    if (closed || !file) return;
    const rel = String(file);
    if (rel.split(/[\\/]/).some((s) => s === "node_modules" || s === ".shipvo" || s === ".git")) return;
    if (!isMainSource(mainFile, join(projectDir, rel))) return;
    clearTimeout(timer); timer = setTimeout(onChange, debounceMs);
  });
  w.on("error", () => { /* the build watcher reports watcher trouble */ });
  return () => { closed = true; clearTimeout(timer); w.close(); };
}

const readName = (dir: string): { name: string; appId: string } => {
  try { const c = loadConfig(dir); return { name: c.name, appId: c.appId }; } catch { /* no shipvo.json: a desktop app may not have one */ }
  try { const p = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")); if (typeof p.productName === "string" || typeof p.name === "string") { const n = String(p.productName ?? p.name); return { name: n, appId: String(p.name ?? n) }; } } catch { /* use the folder name */ }
  const n = basename(resolve(dir)); return { name: n, appId: n };
};

export type DesktopRun = { url: string; port: number; token: string; mainFile: string | undefined; close(): Promise<void>; server: DesktopServer; restartMain(): Promise<void> };

/**
 * Starts a desktop run in `projectDir` and returns once it is serving. Does not wait for Ctrl+C: `runDesktop` does that.
 * Throws an Error with a plain message (and `exitCode`) for anything that stops the start.
 */
export async function startDesktopRun(o: DesktopRunOptions, projectDir: string = process.cwd()): Promise<DesktopRun> {
  const fail = (m: string, exitCode = 1): never => { throw Object.assign(new Error(m), { exitCode }); };
  const strip = await loadStripTypes();
  if (!strip) return fail(NODE_TOO_OLD);
  let pkgs: ReturnType<typeof locateDesktopPackages>;
  try { pkgs = locateDesktopPackages([join(resolve(projectDir), "package.json"), import.meta.url]); } catch (e) { return fail((e as Error).message); }
  const { name, appId } = readName(projectDir);
  let mainFile: string | undefined;
  try { mainFile = resolveMainFile(projectDir, o); } catch (e) { return fail((e as Error).message, 2); }
  if (o.port !== undefined && o.port !== 0 && !(await portFree(o.port))) return fail(`Port ${o.port} is in use. Pass another --port <n>.`);

  let dir: string;
  if (o.dir) {
    dir = resolve(projectDir, o.dir);
    if (!existsSync(join(dir, "index.html"))) return fail(`--dir ${o.dir}: there is no index.html in that folder. Pass the folder of a built web app.`);
  } else {
    dir = join(projectDir, DESKTOP_DIST);
    console.error(`Building ${name} for the simulated ${OS_LABEL[o.os]} desktop…`);
    try { await buildDesktop(projectDir, o.build); } catch (e) { return fail((e as Error).message); }
  }
  try { ensureShipvoIgnored(projectDir); } catch { /* read-only project: the session still works */ }

  let mainMod: MainHostModule | undefined;
  if (mainFile) {
    const loaded = await loadMainHost(pkgs.desktopPkg, (code) => strip(code, "main-host/index.ts"));
    if ("error" in loaded) console.error(`Found a main file (${mainFile}) but the main-process host could not be loaded (${loaded.error}). Continuing without a main process.`);
    else mainMod = loaded.mod;
  }

  const s: DesktopServer = await startDesktopServer({ dir, os: o.os, name, appId, port: o.port, projectDir, frameFile: pkgs.frameFile, desktopSrc: pkgs.desktopSrc, stripTypes: strip, mainScript: mainMod ? (token) => mainMod!.mainPageScript({ token, expectMain: true }) : undefined });
  const url = `http://127.0.0.1:${s.port}/`;
  const runner = mainMod && mainFile
    ? createMainRunner({ start: () => {
        const h = mainMod!.startMainHost({ main: mainFile!, projectDir, port: s.port, token: s.mainToken, os: o.os });
        h.onExit((code, signal) => { if (code !== 0 && code !== null) console.error(`The main process exited (code ${code}${signal ? `, ${signal}` : ""}). Save a main-process file to restart it.`); });
        return h;
      } })
    : undefined;
  if (runner) { await runner.start(); console.error(`Main process: ${mainFile}`); }
  console.error(`Simulated ${OS_LABEL[o.os]} desktop at ${url}  (Ctrl+C to stop)`);
  if (o.open) openBrowser(url);

  const stops: Array<() => void> = [];
  if (!o.dir) {
    stops.push(watchAndRebuild({
      dir: projectDir,
      build: () => buildDesktop(projectDir, o.build, false),
      onStart: () => s.notify({ type: "building" }),
      onResult: (r) => s.notify(r.ok ? { type: "reload" } : { type: "error", message: r.message }),
    }));
    console.error("Watching for changes: the desktop reloads when you save.");
  } else {
    let t: NodeJS.Timeout | undefined;
    const w = watch(dir, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => s.notify({ type: "reload" }), 200); });
    w.on("error", () => w.close());
    stops.push(() => { clearTimeout(t); w.close(); });
  }
  if (runner && mainFile) stops.push(watchMain(projectDir, mainFile, () => { console.error("Main process changed, restarting it…"); void runner.restart(); }));
  return {
    url, port: s.port, token: s.token, mainFile, server: s,
    restartMain: async () => { await runner?.restart(); },
    close: async () => { for (const stop of stops) stop(); await runner?.stop(); await s.close(); },
  };
}

/** Returns the exit code. */
export async function runDesktop(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) { console.log(RUN_DESKTOP_USAGE); return 0; }
  let o: DesktopRunOptions;
  try { o = parseDesktopArgs(argv); } catch (e) { console.error((e as Error).message); return 2; }
  let run: DesktopRun;
  try { run = await startDesktopRun(o); } catch (e) { console.error((e as Error).message); return (e as { exitCode?: number }).exitCode ?? 1; }
  await new Promise<void>((done) => { for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, done); });
  await run.close();
  return 0;
}
