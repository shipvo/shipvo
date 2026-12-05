import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { installFsConfinement, isWriteFlag } from "../src/main-host/confine.mjs";
import { createHooks, moduleNameOf, nativeAddonError, PLATFORM_EXPR } from "../src/main-host/hooks.mjs";

// A fake `fs` that records what would have been written.
function fakeFs() {
  const calls = [];
  const rec = (n) => (...a) => { calls.push(n); return n; };
  const f = { promises: {} };
  for (const n of ["writeFile", "appendFile", "mkdir", "rm", "rmdir", "unlink", "truncate", "mkdtemp", "chmod", "utimes", "symlink", "link", "rename", "copyFile", "cp", "open"]) {
    f[n] = rec(n); f[n + "Sync"] = rec(n + "Sync"); f.promises[n] = async (...a) => { calls.push("p." + n); return n; };
  }
  f.openSync = rec("openSync"); f.createWriteStream = rec("createWriteStream"); f.readFileSync = rec("readFileSync");
  return { f, calls };
}
const root = path.join(os.tmpdir(), "proj", ".shipvo", "userData");
const inside = path.join(root, "a", "b.txt");
const outside = path.join(os.tmpdir(), "proj", "other.txt");

test("writes inside the root pass through; outside they throw EACCES with the path", () => {
  const { f, calls } = fakeFs();
  installFsConfinement(f, root);
  f.writeFileSync(inside, "x");
  f.mkdirSync(path.join(root, "d"), { recursive: true });
  f.rmSync(root + path.sep + "d");
  f.renameSync(inside, path.join(root, "c.txt"));
  assert.deepEqual(calls, ["writeFileSync", "mkdirSync", "rmSync", "renameSync"]);
  for (const call of [() => f.writeFileSync(outside, "x"), () => f.mkdirSync(outside), () => f.unlinkSync(outside), () => f.renameSync(inside, outside), () => f.renameSync(outside, inside), () => f.copyFileSync(inside, outside), () => f.symlinkSync(inside, outside), () => f.createWriteStream(outside), () => f.writeFileSync(path.join(root, "..", "x"), "x"), () => f.writeFileSync(new URL(pathToFileURL(outside)), "x")]) {
    assert.throws(call, (e) => e.code === "EACCES" && /refused to write/.test(e.message) && e.message.includes(root));
  }
  assert.equal(calls.length, 4, "nothing outside reached the real function");
});

test("reads are never blocked", () => {
  const { f, calls } = fakeFs();
  installFsConfinement(f, root);
  f.readFileSync(outside);
  f.openSync(outside, "r");
  f.openSync(outside);
  assert.deepEqual(calls, ["readFileSync", "openSync", "openSync"]);
  assert.throws(() => f.openSync(outside, "w"), { code: "EACCES" });
  assert.throws(() => f.openSync(outside, "a+"), { code: "EACCES" });
  assert.throws(() => f.openSync(outside, 1 | 64), { code: "EACCES" });
});

test("callback functions get the error in the callback; promise functions reject; file descriptors pass", async () => {
  const { f, calls } = fakeFs();
  installFsConfinement(f, root);
  const err = await new Promise((resolve) => f.writeFile(outside, "x", (e) => resolve(e)));
  assert.equal(err.code, "EACCES");
  await assert.rejects(f.promises.writeFile(outside, "x"), { code: "EACCES" });
  await f.promises.writeFile(inside, "x");
  f.writeFileSync(7, "x");
  assert.deepEqual(calls, ["p.writeFile", "writeFileSync"]);
  const lastErr = await new Promise((resolve) => f.open(outside, "w", (e) => resolve(e)));
  assert.equal(lastErr.code, "EACCES");
});

test("isWriteFlag", () => {
  for (const flag of ["w", "a", "r+", "wx", 65, 2, 1024]) assert.equal(isWriteFlag(flag), true, String(flag));
  for (const flag of ["r", 0, undefined, null]) assert.equal(isWriteFlag(flag), false, String(flag));
});

test("a native addon error names the package", () => {
  assert.equal(moduleNameOf("/p/node_modules/better-sqlite3/build/Release/x.node"), "better-sqlite3");
  assert.equal(moduleNameOf("C:\\p\\node_modules\\@scope\\pkg\\a.node"), "@scope/pkg");
  assert.equal(moduleNameOf("/p/native/thing.node"), "thing.node");
  const e = nativeAddonError("/p/node_modules/serialport/build/a.node");
  assert.equal(e.code, "SHIPVO_NATIVE_ADDON");
  assert.match(e.message, /"serialport"/);
  assert.match(e.message, /no simulator build/);
});

test("hooks: electron resolves to the stand-in; .node throws; other specifiers go on", () => {
  const hooks = createHooks({ standinUrl: "file:///x/electron/main.ts", desktopSrc: path.join(os.tmpdir(), "desktop-src") });
  const next = (s) => ({ url: "next:" + s });
  for (const s of ["electron", "electron/main", "electron/common"]) assert.deepEqual(hooks.resolve(s, {}, next), { url: "file:///x/electron/main.ts", format: "module", shortCircuit: true });
  assert.equal(hooks.resolve("fs", {}, next).url, "next:fs");
  assert.equal(hooks.resolve("electron-store", {}, next).url, "next:electron-store");
  const parent = pathToFileURL(path.join(os.tmpdir(), "p", "node_modules", "addon-pkg", "index.js")).href;
  assert.throws(() => hooks.resolve("./build/a.node", { parentURL: parent }, next), /"addon-pkg"/);
});

test("hooks: the app's own files get process.platform rewritten; node_modules and the stand-ins do not; stand-in TypeScript is stripped", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shipvo-hooks-"));
  const src = path.join(dir, "desktop-src");
  fs.mkdirSync(path.join(src, "electron"), { recursive: true });
  fs.mkdirSync(path.join(dir, "node_modules", "lib"), { recursive: true });
  const app = path.join(dir, "main.js"), lib = path.join(dir, "node_modules", "lib", "index.js"), standin = path.join(src, "electron", "main.ts");
  fs.writeFileSync(app, "export const p = process.platform; // process.platform\n");
  fs.writeFileSync(lib, "export const p = process.platform;\n");
  fs.writeFileSync(standin, "export const n: number = 1;\n");
  const hooks = createHooks({ standinUrl: pathToFileURL(standin).href, desktopSrc: src });
  const next = (url) => ({ format: "module", source: fs.readFileSync(new URL(url), "utf8") });

  const own = hooks.load(pathToFileURL(app).href, {}, next);
  assert.ok(own.source.includes(PLATFORM_EXPR));
  assert.equal(own.source.split(PLATFORM_EXPR).length, 2, "the comment was left alone");
  assert.equal(hooks.load(pathToFileURL(lib).href, {}, next).source.includes(PLATFORM_EXPR), false);
  const stripped = hooks.load(pathToFileURL(standin).href, {}, next);
  assert.equal(stripped.format, "module");
  assert.equal(stripped.source.includes(": number"), false);
  assert.ok(stripped.source.includes("export const n"));
  const commonjsNull = hooks.load(pathToFileURL(app).href, {}, () => ({ format: "commonjs", source: null }));
  assert.ok(String(commonjsNull.source).includes(PLATFORM_EXPR), "a CommonJS file with no source is read here");
  assert.equal(hooks.load("node:fs", {}, () => ({ format: "builtin" })).format, "builtin");
  assert.throws(() => hooks.load(pathToFileURL(path.join(dir, "x.node")).href, {}, next), /native addon/);
  fs.rmSync(dir, { recursive: true, force: true });
});
