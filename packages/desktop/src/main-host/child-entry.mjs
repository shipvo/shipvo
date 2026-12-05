// The entry file of the Electron main host's child process (started by `startMainHost` in index.ts). It confines file
// writes, points `electron` at the main stand-in, joins the relay as role `main`, then runs the app's main file.
// Settings arrive in the environment variable SHIPVO_MAIN_HOST as JSON: { main, projectDir, userData, port, token, os }.
import fs from "node:fs";
import path from "node:path";
import Module, { registerHooks, syncBuiltinESMExports } from "node:module";
import nodeOs from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, MessageChannel, receiveMessageOnPort } from "node:worker_threads";
import { createHooks, nativeAddonError } from "./hooks.mjs";
import { installFsConfinement } from "./confine.mjs";
import { installSimFs } from "./simfs.mjs";

const cfg = JSON.parse(process.env.SHIPVO_MAIN_HOST ?? "{}");
delete process.env.SHIPVO_MAIN_HOST; // the token is not for the app
const NODE_PLATFORM = { windows: "win32", mac: "darwin", linux: "linux" };

function fail(err) {
  console.error(err && err.code === "SHIPVO_NATIVE_ADDON" ? err.message : (err && err.stack) || String(err));
  process.exit(1);
}

if (typeof registerHooks !== "function") fail(new Error(`The Electron main host needs Node 22.15 or newer (this is ${process.version}).`));

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopSrc = path.resolve(here, "..");
const standinUrl = pathToFileURL(path.join(desktopSrc, "electron", "main.ts")).href;

fs.mkdirSync(cfg.userData, { recursive: true });
installFsConfinement(fs, cfg.userData);
syncBuiltinESMExports();

// A `.node` file is a native addon: it cannot run in the simulator.
Module._extensions[".node"] = (_module, filename) => { throw nativeAddonError(filename); };
registerHooks(createHooks({ standinUrl, desktopSrc }));

globalThis.__SHIPVO_PLATFORM__ = NODE_PLATFORM[cfg.os] ?? process.platform;
process.type = "browser";
// The app asks Node which OS it is on: answer with the simulated one.
nodeOs.platform = () => globalThis.__SHIPVO_PLATFORM__;
nodeOs.type = () => ({ win32: "Windows_NT", darwin: "Darwin", linux: "Linux" })[globalThis.__SHIPVO_PLATFORM__] ?? "Linux";
process.resourcesPath = path.join(cfg.projectDir, ".shipvo", "resources");
process.env.SHIPVO_DESKTOP = "1";

let pkg = {};
try { pkg = JSON.parse(fs.readFileSync(path.join(cfg.projectDir, "package.json"), "utf8")); } catch { /* no package.json */ }

process.on("unhandledRejection", (err) => console.error("Unhandled promise rejection:", err instanceof Error ? err.stack : err));
process.on("uncaughtException", (err) => {
  if (err && err.code === "SHIPVO_NATIVE_ADDON") return fail(err);
  console.error("Uncaught exception:", err instanceof Error ? err.stack : err);
});

// Connect to the relay from a worker thread (see ws-worker.mjs), so a synchronous dialog can block this thread.
const url = `ws://127.0.0.1:${cfg.port}/__shipvo/main?role=main&token=${encodeURIComponent(cfg.token)}`;
const flag = new Int32Array(new SharedArrayBuffer(4));
const { port1: syncMain, port2: syncWorker } = new MessageChannel();
const worker = new Worker(new URL("./ws-worker.mjs", import.meta.url), { workerData: { url, sab: flag.buffer, syncPort: syncWorker }, transferList: [syncWorker] });
let handler = null;
const early = []; // messages that arrive before the stand-in is listening
worker.on("message", (m) => {
  if (m.type === "msg") { if (handler) handler(m.text); else early.push(m.text); }
  else if (m.type === "close") process.exit(0);
  else if (m.type === "error") { console.error(`Could not reach the simulator at ${url.replace(/token=[^&]*/, "token=…")}`); process.exit(1); }
});
const connection = {
  /** `send` and `onMessage` carry JSON text. */
  send(text) { worker.postMessage({ type: "send", text }); },
  onMessage(cb) { handler = cb; for (const t of early.splice(0)) cb(t); },
  /** Sends a request and blocks until its `res` arrives. Returns the JSON text, or null on timeout. */
  sendSync(id, text, timeoutMs = 600000) {
    Atomics.store(flag, 0, 0);
    worker.postMessage({ type: "sync", id, text });
    Atomics.wait(flag, 0, 0, timeoutMs);
    const got = receiveMessageOnPort(syncMain);
    return got ? got.message : null;
  },
};

// Paths of the simulated desktop (what a save dialog returns) map to real files under userData/fs/<os>, mirrored to the page.
let fsSeq = 1e9; // request ids of our own, apart from the stand-in's
installSimFs(fs, {
  os: cfg.os, userData: cfg.userData,
  mirror(op, p, data) {
    const msg = { t: "fs.sync", op, path: p };
    if (data) msg.b64 = Buffer.from(data).toString("base64");
    connection.send(JSON.stringify(msg));
  },
  fetchFromPage(p) {
    const id = fsSeq++;
    const text = connection.sendSync(id, JSON.stringify({ t: "req", id, method: "fs.read", params: { path: p } }), 2000);
    if (!text) return null;
    const res = JSON.parse(text);
    return res.ok && res.result ? Buffer.from(res.result, "base64") : null;
  },
});
syncBuiltinESMExports();

try {
  const standin = await import(standinUrl);
  standin.connectMainText(connection, {
    os: cfg.os, projectDir: cfg.projectDir, userData: cfg.userData,
    appName: pkg.productName ?? pkg.name ?? path.basename(cfg.projectDir), appVersion: pkg.version ?? "0.0.0",
  });
  await import(pathToFileURL(cfg.main).href);
  setImmediate(() => standin.startMain());
} catch (err) {
  fail(err);
}
