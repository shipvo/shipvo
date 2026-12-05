// Vite plugin for Shipvo desktop simulator builds (`SHIPVO_DESKTOP=1`). Without that variable it does nothing.
// When active it points `electron` and Tauri's JavaScript packages at the simulated ones, makes `process.platform`
// follow the simulated OS in the app's own files, runs the app's Electron preload file and Tauri mocks file before the
// app starts, and keeps `vite-plugin-electron` style projects from building their main and preload files.
//
//   import shipvoDesktop from "@shipvo/desktop/vite";
//   export default defineConfig({ plugins: [react(), shipvoDesktop()] });
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ELECTRON_STANDIN = path.join(HERE, "src", "electron", "index.ts");
const TAURI_DIR = path.join(HERE, "src", "tauri");

const PRELOAD_CANDIDATES = [
  "electron/preload.ts", "electron/preload.js", "electron/preload.mjs",
  "src/preload.ts", "src/preload.js", "preload.ts", "preload.js",
];
const MOCKS_CANDIDATES = ["shipvo.desktop.mocks.ts", "shipvo.desktop.mocks.js", "src/shipvo.desktop.mocks.ts", "src/shipvo.desktop.mocks.js"];
const NATIVE_DIR = path.join(HERE, "src", "native-sdk");
const NATIVE_ENTRY = "virtual:shipvo-native-entry";
const NATIVE_ENTRY_ID = "\0shipvo-native-entry";
const NATIVE_BRIDGE = "virtual:shipvo-native-bridge";
const NATIVE_BRIDGE_ID = "\0shipvo-native-bridge";

/**
 * A Native SDK project (https://native-sdk.dev), or null. Its `app.json` names the SDK's schema, or the project depends on
 * `@native-sdk/core`. Shape "core": a TypeScript core (`src/core.ts`) with Native markup (`src/app.native`), run by the
 * simulator's Native SDK runtime. Shape "web": a web frontend (`index.html`) that talks to the native side through the
 * bridge, which the simulator answers.
 */
export function readNativeSdkProject(root) {
  const file = path.join(root, "app.json");
  if (!fs.existsSync(file)) return null;
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
  if (!manifest || typeof manifest !== "object") return null;
  let dep = false;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    dep = !!({ ...pkg.devDependencies, ...pkg.dependencies })["@native-sdk/core"];
  } catch { /* no package.json */ }
  const schema = typeof manifest.$schema === "string" && /native-sdk\.dev/.test(manifest.$schema);
  if (!schema && !dep) return null;
  const core = fs.existsSync(path.join(root, "src", "core.ts")) && fs.existsSync(path.join(root, "src", "app.native"));
  return { shape: core ? "core" : "web", manifest };
}

const jsonForScript = (v) => JSON.stringify(v ?? null).replace(/</g, "\\u003c");

/** The page module that runs a TypeScript-core app in the simulator's Native SDK runtime. */
function nativeEntrySource(manifest) {
  const rt = normalize(path.join(NATIVE_DIR, "runtime.ts"));
  return [
    `import { mountNativeApp } from ${JSON.stringify(rt)};`,
    `import * as core from "/src/core.ts";`,
    `import markup from "/src/app.native?raw";`,
    `import coreSource from "/src/core.ts?raw";`,
    `const files = Object.fromEntries(Object.entries(import.meta.glob("/src/**/*.native", { query: "?raw", import: "default", eager: true })).map(([k, v]) => [k.slice(1), v]));`,
    `const el = document.getElementById("app") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "app" }));`,
    `const app = mountNativeApp(el, { core, markup: { source: markup, files, entry: "src/app.native" }, coreSource, manifest: ${jsonForScript(manifest)} });`,
    `globalThis.__SHIPVO_NATIVE_APP__ = app;`,
    `if (import.meta.hot) import.meta.hot.accept("/src/app.native?raw", (m) => m && app.reload({ source: m.default, files, entry: "src/app.native" }));`,
  ].join("\n");
}

/** The page module that answers the Native SDK bridge for a web-frontend app, before the app's own code runs. */
function nativeBridgeSource(manifest) {
  const bridge = normalize(path.join(NATIVE_DIR, "bridge.ts"));
  const client = normalize(path.join(HERE, "src", "client", "index.ts"));
  return [
    `import { installNativeSdkBridge } from ${JSON.stringify(bridge)};`,
    `import { hostOf, windowIdOf } from ${JSON.stringify(client)};`,
    `try { installNativeSdkBridge(window, { host: hostOf(), windowId: () => windowIdOf(), manifest: ${jsonForScript(manifest)} }); }`,
    `catch (e) { console.warn("[shipvo] Native SDK bridge not installed:", e && e.message); }`,
  ].join("\n");
}

const nativeHtml = (title, src) => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n<title>${String(title || "App").replace(/[<&]/g, "")}</title>\n</head>\n<body>\n<div id="app"></div>\n<script type="module" src="${src}"></script>\n</body>\n</html>\n`;

/** What `process.platform` becomes in the browser: the simulated OS, read when the code runs. */
export const PLATFORM_EXPR = '(globalThis.top?.__SHIPVO_DESKTOP_HOST__?.platform ?? "linux")';

// ---- rewriting `process.platform` ----

const KEYWORDS_BEFORE_REGEX = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
const isIdStart = (c) => /[A-Za-z_$]/.test(c);
const isIdPart = (c) => /[A-Za-z0-9_$]/.test(c);

/**
 * Replaces `process.platform` with `expr` in JavaScript or TypeScript source, leaving strings, template text, comments and
 * regular expressions alone. Returns the new source, or null when nothing changed. A small scanner, not a parser.
 */
export function rewriteProcessPlatform(code, expr = PLATFORM_EXPR) {
  if (!code.includes("platform")) return null;
  const n = code.length;
  const edits = [];
  const tpl = []; // brace depth at each open `${`
  let depth = 0;
  let regexOk = true; // whether a `/` here starts a regular expression
  let i = 0;

  const skipString = (q) => {
    i++;
    while (i < n && code[i] !== q) { if (code[i] === "\\") i++; else if (code[i] === "\n") break; i++; }
    i++;
  };
  // Reads template text from i (just after the backtick or the closing `}` of `${`). Stops after the closing backtick or after `${`.
  const readTemplate = () => {
    while (i < n) {
      const c = code[i];
      if (c === "\\") { i += 2; continue; }
      if (c === "`") { i++; regexOk = false; return; }
      if (c === "$" && code[i + 1] === "{") { i += 2; tpl.push(depth); depth++; regexOk = true; return; }
      i++;
    }
  };

  while (i < n) {
    const c = code[i];
    if (c === "/" && code[i + 1] === "/") { while (i < n && code[i] !== "\n") i++; continue; }
    if (c === "/" && code[i + 1] === "*") { const end = code.indexOf("*/", i + 2); i = end < 0 ? n : end + 2; continue; }
    if (c === '"' || c === "'") { skipString(c); regexOk = false; continue; }
    if (c === "`") { i++; readTemplate(); continue; }
    if (c === "/") {
      if (regexOk) {
        i++;
        let inClass = false;
        while (i < n && code[i] !== "\n") {
          const d = code[i];
          if (d === "\\") { i += 2; continue; }
          if (d === "[") inClass = true; else if (d === "]") inClass = false; else if (d === "/" && !inClass) break;
          i++;
        }
        i++;
        while (i < n && isIdPart(code[i])) i++;
        regexOk = false;
      } else { i++; regexOk = true; }
      continue;
    }
    if (c === "{") { depth++; i++; regexOk = true; continue; }
    if (c === "}") {
      if (tpl.length && tpl[tpl.length - 1] === depth - 1) { tpl.pop(); depth--; i++; readTemplate(); continue; }
      depth--; i++; regexOk = true; continue;
    }
    if (isIdStart(c)) {
      const start = i;
      while (i < n && isIdPart(code[i])) i++;
      const word = code.slice(start, i);
      const prev = start > 0 ? code[start - 1] : "";
      if (word === "process" && prev !== "." && !isIdPart(prev)) {
        const m = /^\s*\.\s*platform(?![A-Za-z0-9_$])/.exec(code.slice(i, i + 64));
        if (m) {
          const end = i + m[0].length;
          const after = /^\s*(=(?!=)|\+=|-=)/.exec(code.slice(end, end + 8));
          if (!after) edits.push([start, end]);
          i = end; regexOk = false; continue;
        }
      }
      regexOk = KEYWORDS_BEFORE_REGEX.has(word);
      continue;
    }
    if (/[0-9]/.test(c)) { while (i < n && /[0-9A-Za-z_.]/.test(code[i])) i++; regexOk = false; continue; }
    if (c === ")" || c === "]") { i++; regexOk = false; continue; }
    if (/\s/.test(c)) { i++; continue; }
    i++; regexOk = true;
  }
  if (!edits.length) return null;
  let out = "", at = 0;
  for (const [s, e] of edits) { out += code.slice(at, s) + expr; at = e; }
  return out + code.slice(at);
}

/** In a preload written for Node (`const { ipcRenderer } = require("electron")`), turns that line into an import the browser build can use. */
export function electronRequireToImport(code) {
  return code.replace(/\b(?:const|let|var)\s+(\{[^}]*\}|[A-Za-z_$][\w$]*)\s*=\s*require\(\s*(['"])electron\2\s*\)\s*;?/g, (_all, target) => {
    if (target.startsWith("{")) return `import ${target.replace(/(\w+)\s*:\s*(\w+)/g, "$1 as $2")} from "electron";`;
    return `import * as ${target} from "electron";`;
  });
}

// ---- the plugin ----

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;
const NEUTRALISED = ["config", "configResolved", "configureServer", "buildStart", "buildEnd", "closeBundle", "writeBundle", "generateBundle", "transform", "resolveId", "load", "handleHotUpdate"];
// Plugins that build an Electron app's main and preload files with Vite. Their output is not used in the simulator.
const ELECTRON_BUILDER = /^vite-plugin-electron(?!-renderer)|^electron-(?:main|preload)|^vite-electron|:electron-(?:main|preload)/;
/**
 * The permissions in `src-tauri/capabilities/*.json`, or null when the project has none. A plain permission stays a string;
 * an object permission (`{ identifier, allow, deny }`, an fs scope) is passed through unchanged. Duplicates are dropped:
 * a string by value, an object when the same identifier and scope were already seen.
 */
export function readTauriCapabilities(root) {
  const dir = path.join(root, "src-tauri", "capabilities");
  if (!fs.existsSync(dir)) return null;
  const out = [];
  const seen = new Set();
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith(".json")) continue;
    let json;
    try { json = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); } catch { continue; }
    for (const doc of Array.isArray(json) ? json : [json]) {
      for (const p of doc?.permissions ?? []) {
        const key = typeof p === "string" ? "s:" + p : p && typeof p.identifier === "string" ? "o:" + JSON.stringify(p) : null;
        if (key === null || seen.has(key)) continue;
        seen.add(key);
        out.push(p);
      }
    }
  }
  return out;
}

/** What the app can read from `src-tauri/tauri.conf.json` (and the version of `@tauri-apps/api` in package.json), or null. */
export function readTauriConfig(root) {
  const file = path.join(root, "src-tauri", "tauri.conf.json");
  if (!fs.existsSync(file)) return null;
  let conf;
  try { conf = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
  const cfg = {};
  const str = (v) => (typeof v === "string" && v ? v : undefined);
  const identifier = str(conf.identifier) ?? str(conf.tauri?.bundle?.identifier);
  const productName = str(conf.productName) ?? str(conf.package?.productName);
  const version = str(conf.version) ?? str(conf.package?.version);
  if (identifier) cfg.identifier = identifier;
  if (productName) cfg.productName = productName;
  if (version) cfg.version = version;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    const v = str({ ...pkg.devDependencies, ...pkg.dependencies }["@tauri-apps/api"]);
    const m = v && /(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/.exec(v);
    if (m) cfg.tauriVersion = m[1];
  } catch { /* no package.json */ }
  return cfg;
}
const normalize = (p) => p.replace(/\\/g, "/");

function firstExisting(root, candidates) {
  for (const rel of candidates) {
    const file = path.resolve(root, rel);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  return null;
}

/**
 * @param {{ preload?: string, mocks?: string, tauriDir?: string, electronFile?: string }} [options]
 *   `preload` and `mocks` are paths relative to the project root (or absolute). `tauriDir` and `electronFile` replace the
 *   stand-in locations (for tests).
 */
export function shipvoDesktop(options = {}) {
  if (process.env.SHIPVO_DESKTOP !== "1") return [{ name: "shipvo-desktop" }];
  const tauriDir = options.tauriDir ?? TAURI_DIR;
  const electronFile = options.electronFile ?? ELECTRON_STANDIN;
  let root = process.cwd();
  let preloadFile = null;
  let mocksFile = null;
  let capabilities = null;
  let tauriConf = null;
  let nativeSdk = null;

  const tauriFile = (name) => {
    const alias = name === "tauri" ? "core" : name;
    const file = path.join(tauriDir, `${alias}.ts`);
    return fs.existsSync(file) ? file : null;
  };

  const main = {
    name: "shipvo-desktop",
    enforce: "pre",
    config(userConfig) {
      // An app that aliases "electron" itself (vite-plugin-electron-renderer does) would be resolved before this plugin sees it.
      const aliases = userConfig?.resolve?.alias;
      if (Array.isArray(aliases)) userConfig.resolve.alias = aliases.filter((a) => a?.find !== "electron");
      else if (aliases && typeof aliases === "object") delete aliases.electron;
      const out = { base: "./", define: { "process.env.SHIPVO_DESKTOP": '"1"' } };
      // A Native SDK core app has no index.html: the build starts from the runtime entry, and the page is emitted below.
      const ns = readNativeSdkProject(path.resolve(userConfig?.root ?? process.cwd()));
      if (ns?.shape === "core") out.build = { rollupOptions: { input: NATIVE_ENTRY } };
      return out;
    },
    configResolved(config) {
      root = config.root ?? root;
      preloadFile = options.preload ? path.resolve(root, options.preload) : firstExisting(root, PRELOAD_CANDIDATES);
      mocksFile = options.mocks ? path.resolve(root, options.mocks) : firstExisting(root, MOCKS_CANDIDATES);
      capabilities = readTauriCapabilities(root);
      tauriConf = readTauriConfig(root);
      nativeSdk = readNativeSdkProject(root);
      // vite-plugin-electron style projects: leave their main/preload builds out.
      for (const plugin of config.plugins ?? []) {
        if (plugin === main || !plugin || typeof plugin.name !== "string" || !ELECTRON_BUILDER.test(plugin.name)) continue;
        for (const hook of NEUTRALISED) if (hook in plugin) plugin[hook] = undefined;
      }
    },
    resolveId(source) {
      if (source === "electron" || source === "electron/renderer" || source === "electron/common") return electronFile;
      if (source === "@tauri-apps/api") return tauriFile("core");
      let m = /^@tauri-apps\/api\/([\w-]+)$/.exec(source);
      if (m) return tauriFile(m[1]);
      m = /^@tauri-apps\/(plugin-[\w-]+)$/.exec(source);
      if (m) return tauriFile(m[1]);
      // The Native SDK's core library is not on npm: the simulator's stand-in answers it.
      if (source === "@native-sdk/core" || /^@native-sdk\/core\/(text|events)$/.test(source)) return path.join(NATIVE_DIR, "core-shim.ts");
      if (source === NATIVE_ENTRY) return NATIVE_ENTRY_ID;
      if (source === NATIVE_BRIDGE) return NATIVE_BRIDGE_ID;
      return null;
    },
    load(id) {
      if (id === NATIVE_ENTRY_ID) return nativeEntrySource(nativeSdk?.manifest);
      if (id === NATIVE_BRIDGE_ID) return nativeBridgeSource(nativeSdk?.manifest);
      return null;
    },
    // Core app, build: the page that loads the entry chunk.
    generateBundle(_opts, bundle) {
      if (nativeSdk?.shape !== "core") return;
      const entry = Object.values(bundle).find((c) => c.type === "chunk" && c.isEntry && c.facadeModuleId === NATIVE_ENTRY_ID);
      if (!entry || bundle["index.html"]) return;
      const title = nativeSdk.manifest?.display_name ?? nativeSdk.manifest?.name;
      this.emitFile({ type: "asset", fileName: "index.html", source: nativeHtml(title, `./${entry.fileName}`) });
    },
    // Core app, dev server: the same page at "/".
    configureServer(server) {
      if (nativeSdk?.shape !== "core") return;
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? "/").split("?")[0];
        if (url !== "/" && url !== "/index.html") return next();
        const title = nativeSdk.manifest?.display_name ?? nativeSdk.manifest?.name;
        const html = await server.transformIndexHtml(url, nativeHtml(title, `/@id/${NATIVE_ENTRY}`));
        res.setHeader("Content-Type", "text/html"); res.end(html);
      });
    },
    transformIndexHtml: {
      order: "pre",
      handler() {
        const tags = [];
        // Tauri apps: the permissions the app declared, for the simulator's capability checks.
        if (capabilities) tags.push({ tag: "script", children: `globalThis.__SHIPVO_TAURI_CAPABILITIES__=${JSON.stringify(capabilities).replace(/</g, "\u003c")};`, injectTo: "head-prepend" });
        if (tauriConf) tags.push({ tag: "script", children: `globalThis.__SHIPVO_TAURI_CONFIG__=${JSON.stringify(tauriConf).replace(/</g, "\u003c")};`, injectTo: "head-prepend" });
        // Native SDK web-frontend apps: the bridge first, so the app's own code finds it when it starts.
        if (nativeSdk?.shape === "web") tags.push({ tag: "script", attrs: { type: "module", src: `/@id/${NATIVE_BRIDGE}` }, injectTo: "head-prepend" });
        for (const file of [preloadFile, mocksFile]) {
          if (!file) continue;
          const rel = normalize(path.relative(root, file));
          tags.push({ tag: "script", attrs: { type: "module", src: rel.startsWith("..") ? `/@fs/${normalize(file)}` : `/${rel}` }, injectTo: "head-prepend" });
        }
        return tags;
      },
    },
    // The preload file may be written for Node's `require`.
    transform(code, id) {
      if (!preloadFile || normalize(id.split("?")[0]) !== normalize(preloadFile)) return null;
      const out = electronRequireToImport(code);
      return out === code ? null : { code: out, map: null };
    },
  };

  const platform = {
    name: "shipvo-desktop:platform",
    transform(code, id) {
      const file = id.split("?")[0];
      if (file.includes("\0") || /[\\/]node_modules[\\/]/.test(file) || !SOURCE_FILE.test(file)) return null;
      if (file.startsWith(HERE) && !file.startsWith(path.join(HERE, "test"))) return null; // this package's own stand-ins
      const out = rewriteProcessPlatform(code);
      return out === null ? null : { code: out, map: null };
    },
  };
  return [main, platform];
}

export default shipvoDesktop;
