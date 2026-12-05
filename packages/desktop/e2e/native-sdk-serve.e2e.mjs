// A small server for the Native SDK real-browser tests. Like serve.mjs: the desktop frame at `/`, the @shipvo/desktop sources
// with their types removed under `/__shipvo/desktop/`, and test apps under `/nsapp/`. A core's `@native-sdk/core` import is
// pointed at the simulator's core-shim.ts, which is what the Vite plugin's alias does in a real run.
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, normalize, sep, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { COUNTER_APP_JSON, COUNTER_CORE, COUNTER_MARKUP, TODO_CORE, TODO_MARKUP } from "../src/native-sdk/fixtures/counter.ts";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "..", "src");
const FRAME = join(here, "..", "..", "sim", "desktop-frame.mjs");
const SHIM = "/__shipvo/desktop/native-sdk/core-shim.ts";

const desktopPage = (os, dark, app) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Native SDK e2e</title>
<style>html,body{margin:0}</style><style id="frame-css"></style></head><body>
<div id="mount"></div>
<script type="module">
import { renderDesktop, desktopChrome } from "/__shipvo/desktop-frame.mjs";
import { createDesktopHost } from "/__shipvo/desktop/host/index.ts";
const os = ${JSON.stringify(os)}, dark = ${JSON.stringify(dark)};
globalThis.__SHIPVO_DESKTOP__ = { os, dark, app: "Lab Starter" };
const f = renderDesktop({ os, dark, app: "Lab Starter" });
document.getElementById("frame-css").textContent = f.css;
document.getElementById("mount").innerHTML = f.html;
const root = document.querySelector('[data-part="desktop"]');
const host = createDesktopHost({ root, os, dark, app: "Lab Starter", chrome: desktopChrome, appUrl: ${JSON.stringify(`/nsapp/${app}`)} });
globalThis.__SHIPVO_DESKTOP_HOST__ = host;
host.windows.create({ id: "main", title: "App", width: 560, height: 420, x: 120, y: 60 });
globalThis.__ready = true;
</script></body></html>`;

const appPage = (name) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body,#root{margin:0;height:100%}</style></head><body><div id="root"></div>
<script type="module">
import { mountNativeApp } from "/__shipvo/desktop/native-sdk/runtime.ts";
import * as core from "/nsapp/${name}.core.ts";
const markup = await (await fetch("/nsapp/${name}.native")).text();
const coreSource = await (await fetch("/nsapp/${name}.core.src")).text();
const manifest = ${name === "counter" ? COUNTER_APP_JSON : "undefined"};
window.__app = mountNativeApp(document.getElementById("root"), { core, markup, coreSource, manifest });
window.__mounted = true;
</script></body></html>`;

const bridgePage = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<button id="ask">Ask</button> <button id="open">Open</button> <button id="copy">Copy</button> <button id="paste">Paste</button> <button id="ping">Ping</button>
<pre id="status"></pre>
<script type="module">
import { installNativeSdkBridge } from "/__shipvo/desktop/native-sdk/bridge.ts";
const host = window.top.__SHIPVO_DESKTOP_HOST__;
const names = ["dialog.openFile", "dialog.showMessage", "clipboard.readText", "clipboard.writeText"].map((n) => ({ name: "native-sdk." + n, origins: ["zero://app"] }));
installNativeSdkBridge(window, { host, manifest: { permissions: ["dialog", "clipboard"], builtin_bridge: { enabled: true, commands: names } } });
const status = (v) => { document.getElementById("status").textContent = typeof v === "string" ? v : JSON.stringify(v); };
const run = (fn) => async () => { try { status(await fn()); } catch (e) { status("Error " + e.code + ": " + e.message); } };
document.getElementById("ask").onclick = run(() => window.zero.invoke("native-sdk.dialog.showMessage", { style: "warning", title: "Confirm", message: "Delete this item?", informativeText: "This action cannot be undone.", primaryButton: "Delete", secondaryButton: "Cancel" }));
document.getElementById("open").onclick = run(() => window.zero.invoke("native-sdk.dialog.openFile", { title: "Select a file", defaultPath: host.paths.get("documents") }));
document.getElementById("copy").onclick = run(async () => { await window.zero.clipboard.writeText("Copied from Native SDK"); return "copied"; });
document.getElementById("paste").onclick = run(() => window.zero.clipboard.readText());
document.getElementById("ping").onclick = run(() => window.zero.invoke("native.ping", {}));
window.__bridgeReady = true;
</script></body></html>`;

function inside(base, rel) {
  const p = normalize(join(base, rel));
  return p === base || p.startsWith(base + sep) ? p : null;
}
const coreJs = (src) => stripTypeScriptTypes(src.replace(/from\s+"@native-sdk\/core(?:\/text|\/events)?"/g, `from "${SHIM}"`));
const APPS = { counter: { core: COUNTER_CORE, markup: COUNTER_MARKUP }, todo: { core: TODO_CORE, markup: TODO_MARKUP } };

export function startNativeServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    try {
      const p = url.pathname;
      if (p === "/") return send(200, "text/html; charset=utf-8", desktopPage(url.searchParams.get("os") || "windows", url.searchParams.get("dark") === "1", url.searchParams.get("app") || "counter.html"));
      if (p === "/__shipvo/desktop-frame.mjs") return send(200, "text/javascript", readFileSync(FRAME));
      if (p.startsWith("/__shipvo/desktop/")) {
        const file = inside(SRC, decodeURIComponent(p.slice("/__shipvo/desktop/".length)));
        if (!file || !existsSync(file)) return send(404, "text/plain", "not found");
        return send(200, "text/javascript", stripTypeScriptTypes(readFileSync(file, "utf8")));
      }
      let m = /^\/nsapp\/(counter|todo)\.(html|core\.ts|native|core\.src)$/.exec(p);
      if (m) {
        const a = APPS[m[1]];
        if (m[2] === "html") return send(200, "text/html; charset=utf-8", appPage(m[1]));
        if (m[2] === "core.ts") return send(200, "text/javascript", coreJs(a.core));
        if (m[2] === "native") return send(200, "text/plain; charset=utf-8", a.markup);
        return send(200, "text/plain; charset=utf-8", a.core);
      }
      m = /^\/nsapp\/bridge\.html$/.exec(p);
      if (m) return send(200, "text/html; charset=utf-8", bridgePage);
      send(404, "text/plain", "not found");
    } catch (e) { send(500, "text/plain", String((e && e.stack) || e)); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}
