import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

delete process.env.SHIPVO_DESKTOP;
const mod = await import("../vite.mjs");
const { shipvoDesktop, rewriteProcessPlatform, electronRequireToImport, PLATFORM_EXPR } = mod;

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "shipvo-vite-"));
const touch = (root, rel, text = "export {}") => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const plugins = (opts) => { const p = shipvoDesktop(opts); return Array.isArray(p) ? p : [p]; };
const named = (list, name) => list.find((p) => p.name === name);

test("the plugin is inert without SHIPVO_DESKTOP=1", () => {
  delete process.env.SHIPVO_DESKTOP;
  const list = plugins();
  assert.equal(list.length, 1);
  const p = list[0];
  for (const hook of ["config", "configResolved", "resolveId", "transform", "transformIndexHtml"]) assert.equal(p[hook], undefined, hook);
  process.env.SHIPVO_DESKTOP = "0";
  assert.equal(plugins()[0].resolveId, undefined);
});

test("default and named export are the same function", () => {
  assert.equal(mod.default, shipvoDesktop);
});

test("config sets base ./ and defines process.env.SHIPVO_DESKTOP; drops an app's own electron alias", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const main = named(plugins(), "shipvo-desktop");
  const user = { resolve: { alias: [{ find: "electron", replacement: "x" }, { find: "@", replacement: "/src" }] } };
  const out = main.config(user, { command: "build" });
  assert.equal(out.base, "./");
  assert.equal(out.define["process.env.SHIPVO_DESKTOP"], '"1"');
  assert.deepEqual(user.resolve.alias.map((a) => a.find), ["@"]);
  const objUser = { resolve: { alias: { electron: "x", other: "y" } } };
  main.config(objUser, {});
  assert.deepEqual(Object.keys(objUser.resolve.alias), ["other"]);
});

test("resolveId maps electron and the Tauri packages to the stand-ins", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const root = tmp();
  const tauriDir = path.join(root, "tauri");
  for (const f of ["core", "event", "window", "webviewWindow", "path", "plugin-dialog", "plugin-fs", "plugin-clipboard-manager"]) touch(tauriDir, `${f}.ts`);
  const electronFile = path.join(root, "electron-index.ts");
  const main = named(plugins({ tauriDir, electronFile }), "shipvo-desktop");
  assert.equal(main.resolveId("electron"), electronFile);
  assert.equal(main.resolveId("electron/renderer"), electronFile);
  assert.equal(main.resolveId("@tauri-apps/api"), path.join(tauriDir, "core.ts"));
  assert.equal(main.resolveId("@tauri-apps/api/core"), path.join(tauriDir, "core.ts"));
  assert.equal(main.resolveId("@tauri-apps/api/tauri"), path.join(tauriDir, "core.ts"), "the Tauri v1 entry maps to core");
  assert.equal(main.resolveId("@tauri-apps/api/event"), path.join(tauriDir, "event.ts"));
  assert.equal(main.resolveId("@tauri-apps/api/webviewWindow"), path.join(tauriDir, "webviewWindow.ts"));
  assert.equal(main.resolveId("@tauri-apps/plugin-dialog"), path.join(tauriDir, "plugin-dialog.ts"));
  assert.equal(main.resolveId("@tauri-apps/plugin-clipboard-manager"), path.join(tauriDir, "plugin-clipboard-manager.ts"));
  assert.equal(main.resolveId("@tauri-apps/plugin-nothing"), null, "no stand-in: left to the normal resolver");
  assert.equal(main.resolveId("react"), null);
  assert.equal(main.resolveId("electron-store"), null);
});

test("the default stand-in locations are this package's own files", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const main = named(plugins(), "shipvo-desktop");
  assert.match(main.resolveId("electron").replace(/\\/g, "/"), /packages\/desktop\/src\/electron\/index\.ts$/);
  assert.ok(fs.existsSync(main.resolveId("electron")));
});

test("process.platform becomes a run-time read of the simulated OS", () => {
  const out = rewriteProcessPlatform("const isMac = process.platform === 'darwin';");
  assert.equal(out, `const isMac = ${PLATFORM_EXPR} === 'darwin';`);
  assert.match(PLATFORM_EXPR, /__SHIPVO_DESKTOP_HOST__\?\.platform/);
  // The expression evaluates against a host on the top window and falls back when there is none.
  const run = (g) => new Function("globalThis", `return ${PLATFORM_EXPR};`)(g);
  assert.equal(run({ top: { __SHIPVO_DESKTOP_HOST__: { platform: "darwin" } } }), "darwin");
  assert.equal(run({}), "linux");
});

test("process.platform in strings, comments, regular expressions and template text is left alone", () => {
  const src = [
    `const a = "process.platform";`,
    `const b = 'process.platform';`,
    `// process.platform`,
    `/* process.platform */`,
    "const c = `process.platform ${1}`;",
    `const d = /process.platform/.test(x);`,
    `const e = obj.process.platform;`,
    `const f = process.platformish;`,
    `process.platform = "x";`,
  ].join("\n");
  assert.equal(rewriteProcessPlatform(src), null);
});

test("process.platform inside a template expression, after a regex and with spaces is rewritten", () => {
  const out = rewriteProcessPlatform("const s = `os: ${process.platform === 'win32' ? `w ${process.platform}` : 'x'} process.platform`; const r = /a\\/b/.test(process . platform); const t = x / 2 + process.platform;");
  assert.equal(out.split(PLATFORM_EXPR).length - 1, 4);
  assert.ok(out.includes("os: ${" + PLATFORM_EXPR + " === 'win32'"));
  assert.ok(out.endsWith("`; const r = /a\\/b/.test(" + PLATFORM_EXPR + "); const t = x / 2 + " + PLATFORM_EXPR + ";"));
});

test("transform rewrites the app's own files and skips node_modules, virtual modules and other file types", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const platform = named(plugins(), "shipvo-desktop:platform");
  const code = "export const p = process.platform;";
  assert.ok(platform.transform(code, "/proj/src/app.ts").code.includes("__SHIPVO_DESKTOP_HOST__"));
  assert.ok(platform.transform(code, "C:\\proj\\src\\app.tsx?v=1").code.includes("__SHIPVO_DESKTOP_HOST__"));
  assert.equal(platform.transform(code, "/proj/node_modules/lib/index.js"), null);
  assert.equal(platform.transform(code, "C:\\proj\\node_modules\\lib\\index.js"), null);
  assert.equal(platform.transform(code, "\0virtual:thing.js"), null);
  assert.equal(platform.transform(code, "/proj/src/style.css"), null);
  assert.equal(platform.transform("export const x = 1;", "/proj/src/a.ts"), null);
});

test("preload detection: option, then the candidate list in order", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const html = (list) => named(list, "shipvo-desktop").transformIndexHtml.handler("<html></html>");
  const setup = (root, opts) => { const l = plugins(opts); named(l, "shipvo-desktop").configResolved({ root, plugins: [] }); return l; };

  const none = tmp();
  assert.deepEqual(html(setup(none)), []);

  const a = tmp(); touch(a, "preload.js"); touch(a, "src/preload.ts"); touch(a, "electron/preload.ts");
  let tags = html(setup(a));
  assert.equal(tags.length, 1);
  assert.deepEqual(tags[0], { tag: "script", attrs: { type: "module", src: "/electron/preload.ts" }, injectTo: "head-prepend" });

  const b = tmp(); touch(b, "preload.js"); touch(b, "src/preload.js");
  assert.equal(html(setup(b))[0].attrs.src, "/src/preload.js");

  const c = tmp(); touch(c, "preload.ts"); touch(c, "custom/pre.ts");
  assert.equal(html(setup(c))[0].attrs.src, "/preload.ts");
  assert.equal(html(setup(c, { preload: "custom/pre.ts" }))[0].attrs.src, "/custom/pre.ts");
});

test("the mocks file is injected after the preload when it exists", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const root = tmp(); touch(root, "electron/preload.ts"); touch(root, "shipvo.desktop.mocks.ts");
  const list = plugins(); const main = named(list, "shipvo-desktop");
  main.configResolved({ root, plugins: [] });
  assert.deepEqual(main.transformIndexHtml.handler("").map((t) => t.attrs.src), ["/electron/preload.ts", "/shipvo.desktop.mocks.ts"]);
  assert.equal(main.transformIndexHtml.order, "pre", "runs before Vite bundles the html's scripts");

  const jsOnly = tmp(); touch(jsOnly, "shipvo.desktop.mocks.js");
  const l2 = plugins(); named(l2, "shipvo-desktop").configResolved({ root: jsOnly, plugins: [] });
  assert.deepEqual(named(l2, "shipvo-desktop").transformIndexHtml.handler("").map((t) => t.attrs.src), ["/shipvo.desktop.mocks.js"]);
});

test("a preload written for require('electron') becomes an import", () => {
  assert.equal(electronRequireToImport(`const { contextBridge, ipcRenderer: ipc } = require('electron');\nx();`), `import { contextBridge, ipcRenderer as ipc } from "electron";\nx();`);
  assert.equal(electronRequireToImport(`const electron = require("electron")`), `import * as electron from "electron";`);
  assert.equal(electronRequireToImport(`const fs = require("fs");`), `const fs = require("fs");`);
  process.env.SHIPVO_DESKTOP = "1";
  const root = tmp(); const file = touch(root, "electron/preload.js", "const { ipcRenderer } = require('electron');");
  const main = named(plugins(), "shipvo-desktop");
  main.configResolved({ root, plugins: [] });
  assert.match(main.transform("const { ipcRenderer } = require('electron');", file).code, /^import \{ ipcRenderer \} from "electron";/);
  assert.equal(main.transform("const { ipcRenderer } = require('electron');", path.join(root, "other.js")), null);
});

test("vite-plugin-electron style plugins stop building main and preload files", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const electronPlugin = { name: "vite-plugin-electron", config() {}, closeBundle() {}, buildStart() {}, configureServer() {} };
  const mainBuild = { name: "vite-plugin-electron:electron-main", closeBundle() {} };
  const renderer = { name: "vite-plugin-electron-renderer", config() {} };
  const other = { name: "vite:react", transform() {} };
  const list = plugins();
  named(list, "shipvo-desktop").configResolved({ root: tmp(), plugins: [electronPlugin, mainBuild, renderer, other, ...list] });
  assert.equal(electronPlugin.closeBundle, undefined);
  assert.equal(electronPlugin.buildStart, undefined);
  assert.equal(electronPlugin.configureServer, undefined);
  assert.equal(mainBuild.closeBundle, undefined);
  assert.equal(typeof renderer.config, "function", "the renderer plugin is not a main/preload build");
  assert.equal(typeof other.transform, "function");
});

test("any @tauri-apps/plugin-<name> with a stand-in file maps to it, including plugin-process; others are left alone", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const root = tmp(); const tauriDir = path.join(root, "tauri");
  for (const f of ["plugin-process", "plugin-http", "plugin-log"]) touch(tauriDir, `${f}.ts`);
  const main = named(plugins({ tauriDir }), "shipvo-desktop");
  for (const n of ["process", "http", "log"]) assert.equal(main.resolveId(`@tauri-apps/plugin-${n}`), path.join(tauriDir, `plugin-${n}.ts`));
  assert.equal(main.resolveId("@tauri-apps/plugin-updater"), null, "no file: the real package name stays in the error");
});

test("Tauri capabilities become globalThis.__SHIPVO_TAURI_CAPABILITIES__ before the app runs", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const root = tmp();
  touch(root, "src-tauri/capabilities/default.json", JSON.stringify({ identifier: "default", windows: ["main"], permissions: ["core:default", { identifier: "fs:allow-read-file", allow: [{ path: "$HOME/*" }] }, "dialog:default"] }));
  touch(root, "src-tauri/capabilities/more.json", JSON.stringify({ permissions: ["core:default", "shell:allow-open"] }));
  touch(root, "src-tauri/capabilities/notes.txt", "ignored");
  const scoped = { identifier: "fs:allow-read-file", allow: [{ path: "$HOME/*" }] };
  assert.deepEqual(mod.readTauriCapabilities(root), ["core:default", scoped, "dialog:default", "shell:allow-open"], "object permissions keep their fs scope");
  const main = named(plugins(), "shipvo-desktop");
  main.configResolved({ root, plugins: [] });
  const tags = main.transformIndexHtml.handler("");
  assert.equal(tags[0].tag, "script");
  assert.equal(tags[0].injectTo, "head-prepend");
  const g = {}; new Function("globalThis", tags[0].children)(g);
  assert.deepEqual(g.__SHIPVO_TAURI_CAPABILITIES__, ["core:default", scoped, "dialog:default", "shell:allow-open"]);
  assert.equal(mod.readTauriCapabilities(tmp()), null);
  const none = named(plugins(), "shipvo-desktop"); none.configResolved({ root: tmp(), plugins: [] });
  assert.deepEqual(none.transformIndexHtml.handler(""), [], "a project with no capabilities gets no tag");
});

test("tauri.conf.json becomes globalThis.__SHIPVO_TAURI_CONFIG__, with the @tauri-apps/api version", () => {
  process.env.SHIPVO_DESKTOP = "1";
  const root = tmp();
  touch(root, "src-tauri/tauri.conf.json", JSON.stringify({ productName: "Tide", version: "1.2.3", identifier: "dev.tide.app" }));
  touch(root, "package.json", JSON.stringify({ dependencies: { "@tauri-apps/api": "^2.1.0" } }));
  assert.deepEqual(mod.readTauriConfig(root), { identifier: "dev.tide.app", productName: "Tide", version: "1.2.3", tauriVersion: "2.1.0" });
  const main = named(plugins(), "shipvo-desktop");
  main.configResolved({ root, plugins: [] });
  const tag = main.transformIndexHtml.handler("").find((t) => /__SHIPVO_TAURI_CONFIG__/.test(t.children || ""));
  const g = {}; new Function("globalThis", tag.children)(g);
  assert.equal(g.__SHIPVO_TAURI_CONFIG__.identifier, "dev.tide.app");
  assert.equal(mod.readTauriConfig(tmp()), null);
});
