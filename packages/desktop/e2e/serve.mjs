// A small server for the real-browser tests: the desktop frame page at `/`, the frame module, the
// @shipvo/desktop sources with their types removed (the same thing `shipvo run windows|mac|linux`
// serves), and a fixture app under `/app/`.
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, normalize, sep, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "..", "src");
const FRAME = join(here, "..", "..", "sim", "desktop-frame.mjs");
const APP = join(here, "fixture-app");

const page = (os, dark, app) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Desktop e2e</title>
<style>html,body{margin:0}</style><style id="frame-css"></style></head><body>
<div id="mount"></div>
<script type="module">
import { renderDesktop, desktopChrome } from "/__shipvo/desktop-frame.mjs";
import { createDesktopHost } from "/__shipvo/desktop/host/index.ts";
const os = ${JSON.stringify(os)}, dark = ${JSON.stringify(dark)};
globalThis.__SHIPVO_DESKTOP__ = { os, dark, app: "Notes" };
const f = renderDesktop({ os, dark, app: "Notes" });
document.getElementById("frame-css").textContent = f.css;
document.getElementById("mount").innerHTML = f.html;
const root = document.querySelector('[data-part="desktop"]');
const host = createDesktopHost({ root, os, dark, app: "Notes", chrome: desktopChrome, appUrl: ${JSON.stringify("/app/" + app)} });
globalThis.__SHIPVO_DESKTOP_HOST__ = host;
host.windows.create({ id: "main", title: "Notes", width: 720, height: 480, x: 120, y: 80 });
globalThis.__ready = true;
</script></body></html>`;

function inside(base, rel) {
  const p = normalize(join(base, rel));
  return p === base || p.startsWith(base + sep) ? p : null;
}

export function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = (code, type, body) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(body); };
    try {
      if (url.pathname === "/") return send(200, "text/html; charset=utf-8", page(url.searchParams.get("os") || "windows", url.searchParams.get("dark") === "1", /^[a-z0-9-]+.html$/.test(url.searchParams.get("app") || "") ? url.searchParams.get("app") : ""));
      if (url.pathname === "/__shipvo/desktop-frame.mjs") return send(200, "text/javascript", readFileSync(FRAME));
      if (url.pathname.startsWith("/__shipvo/desktop/")) {
        const file = inside(SRC, decodeURIComponent(url.pathname.slice("/__shipvo/desktop/".length)));
        if (!file || !existsSync(file)) return send(404, "text/plain", "not found");
        return send(200, "text/javascript", stripTypeScriptTypes(readFileSync(file, "utf8")));
      }
      if (url.pathname.startsWith("/app/")) {
        const rel = decodeURIComponent(url.pathname.slice("/app/".length)) || "index.html";
        const file = inside(APP, rel);
        if (!file || !existsSync(file)) return send(404, "text/plain", "not found");
        return send(200, file.endsWith(".html") ? "text/html; charset=utf-8" : "text/javascript", readFileSync(file));
      }
      send(404, "text/plain", "not found");
    } catch (e) { send(500, "text/plain", String(e && e.stack || e)); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}
