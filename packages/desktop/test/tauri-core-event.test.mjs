import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./tauri-helpers/setup.mjs";
import { install, asWindow } from "./tauri-helpers/fake-host.mjs";

const core = await load("core.ts");
const mocks = await load("mocks.ts");
const ev = await load("event.ts");

const UNMOCKED = (n) => `Command "${n}" has no simulator mock. Add it to shipvo.desktop.mocks.ts.`;

test("invoke calls a sync mock and logs invoke.call", async () => {
  const h = install("linux");
  mocks.clearCommands();
  mocks.registerCommands({ greet: ({ name }) => `Hello ${name}` });
  assert.equal(mocks.hasCommand("greet"), true);
  assert.equal(await core.invoke("greet", { name: "Ada" }), "Hello Ada");
  const entry = h.log().find((e) => e.kind === "invoke.call");
  assert.equal(entry.detail.command, "greet");
  assert.equal(entry.simulated, true);
});

test("invoke awaits an async mock", async () => {
  install("linux");
  mocks.clearCommands();
  mocks.registerCommands({ slow: async () => { await null; return 42; } });
  assert.equal(await core.invoke("slow"), 42);
});

test("a throwing mock rejects with the thrown value", async () => {
  install("linux");
  mocks.clearCommands();
  mocks.registerCommands({ boom: () => { throw "nope"; }, boom2: async () => { throw new Error("bad"); } });
  await assert.rejects(core.invoke("boom"), (e) => e === "nope");
  // an Error becomes its message string, as a Rust Err would
  await assert.rejects(core.invoke("boom2"), (e) => e === "bad");
});

test("an unmocked command rejects with the exact message and logs invoke.unmocked", async () => {
  const h = install("linux");
  mocks.clearCommands();
  await assert.rejects(core.invoke("missing_cmd", {}), (e) => e === UNMOCKED("missing_cmd"));
  const entry = h.log().find((e) => e.kind === "invoke.unmocked");
  assert.equal(entry.detail.command, "missing_cmd");
  assert.equal(h.log().some((e) => e.kind === "invoke.call"), false);
  mocks.registerCommands({ x: () => 1 });
  mocks.clearCommands();
  assert.equal(mocks.hasCommand("x"), false);
});

test("mockIPC answers every command", async () => {
  install("linux");
  mocks.clearCommands();
  mocks.mockIPC((cmd, args) => `${cmd}:${args.v}`);
  assert.equal(await core.invoke("any", { v: 1 }), "any:1");
  mocks.clearMocks();
});

test("convertFileSrc follows the OS; Channel serialises and delivers", () => {
  install("windows");
  assert.equal(core.convertFileSrc("C:\\a b.png"), "http://asset.localhost/C%3A%5Ca%20b.png");
  install("mac");
  assert.equal(core.convertFileSrc("/a/b.png"), "asset://localhost/%2Fa%2Fb.png");
  const got = [];
  const ch = new core.Channel((m) => got.push(m));
  ch.onmessage("hi");
  assert.deepEqual(got, ["hi"]);
  assert.equal(JSON.parse(JSON.stringify({ ch })).ch, `__CHANNEL__:${ch.id}`);
  assert.equal(core.isTauri(), true);
});

test("event: listen, emit, unlisten", async () => {
  install("linux");
  const got = [];
  const un = await ev.listen("ping", (e) => got.push(e.payload));
  await ev.emit("ping", 1);
  await ev.emit("ping", 2);
  un();
  await ev.emit("ping", 3);
  assert.deepEqual(got, [1, 2]);
});

test("event: once fires one time", async () => {
  install("linux");
  let n = 0;
  await ev.once("e", () => n++);
  await ev.emit("e");
  await ev.emit("e");
  assert.equal(n, 1);
});

test("event: the bus is shared by two windows, emitTo targets one", async () => {
  install("linux");
  const a = [];
  const b = [];
  asWindow("main");
  await ev.listen("msg", (e) => a.push(e.payload));
  asWindow("second");
  await ev.listen("msg", (e) => b.push(e.payload));
  asWindow("main");
  await ev.emit("msg", "all");
  await ev.emitTo("second", "msg", "just-second");
  await ev.emitTo({ kind: "WebviewWindow", label: "main" }, "msg", "just-main");
  assert.deepEqual(a, ["all", "just-main"]);
  assert.deepEqual(b, ["all", "just-second"]);
  asWindow("main");
});

test("event: handler receives event name, id and payload", async () => {
  install("linux");
  let seen;
  await ev.listen("shape", (e) => (seen = e));
  await ev.emit("shape", { a: 1 });
  assert.equal(seen.event, "shape");
  assert.equal(typeof seen.id, "number");
  assert.deepEqual(seen.payload, { a: 1 });
  assert.equal(ev.TauriEvent.WINDOW_RESIZED, "tauri://resize");
});
