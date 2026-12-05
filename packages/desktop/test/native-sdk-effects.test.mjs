import test from "node:test";
import assert from "node:assert/strict";
import { Cmd, Sub, utf8Bytes, asciiBytes, applyTextInputEvent } from "../src/native-sdk/core-shim.ts";
import { createEffects, fakeClock, makeMsg, deriveMsgFields, deriveMsgShapes } from "../src/native-sdk/effects.ts";
import { createFakeHost } from "./tauri-helpers/fake-host.mjs";
import { COUNTER_CORE } from "../src/native-sdk/fixtures/counter.ts";
import { flush } from "./native-sdk-helpers/load.mjs";

const dec = new TextDecoder();
function setup(host = null, extra = {}) {
  const clock = fakeClock(1000);
  const got = [];
  const logs = [];
  const fx = createEffects({ host, clock, dispatch: (m) => got.push(m), log: (k, d) => logs.push([k, d]), ...extra });
  return { clock, got, logs, fx };
}
const kinds = (got) => got.map((m) => m.kind);

test("Cmd and Sub are plain frozen data", () => {
  const c = Cmd.now("stamped");
  assert.deepEqual({ ...c, args: [...c.args] }, { $cmd: "now", args: ["stamped"] });
  assert.ok(Object.isFrozen(c));
  assert.equal(Cmd.none.$cmd, "none");
  assert.deepEqual(Sub.timer("tick", 1000, "tick"), { $sub: "timer", key: "tick", ms: 1000, arm: "tick" });
  assert.equal(Sub.batch([Sub.none]).$sub, "batch");
  assert.throws(() => asciiBytes("Café"), RangeError);
  assert.equal(dec.decode(utf8Bytes("Café")), "Café");
});

test("Cmd.now dispatches the arm with the clock time after commit", async () => {
  const { fx, got } = setup();
  fx.run(Cmd.now("stamped"));
  assert.equal(got.length, 0, "never inside the same turn");
  await flush();
  assert.deepEqual(kinds(got), ["stamped"]);
  assert.equal(got[0].at, 1000);
});

test("Cmd.delay is keyed: re-issuing a live key re-arms it; Cmd.cancel drops it; batch runs in order", async () => {
  const { fx, got, clock } = setup();
  fx.run(Cmd.delay("save", 500, "fired"));
  clock.advance(400);
  fx.run(Cmd.delay("save", 500, "fired"));
  clock.advance(400);
  assert.equal(got.length, 0);
  clock.advance(100);
  assert.deepEqual(kinds(got), ["fired"]);
  fx.run(Cmd.batch([Cmd.delay("a", 10, "one"), Cmd.delay("b", 20, "two"), Cmd.cancel("a")]));
  clock.advance(50);
  assert.deepEqual(kinds(got), ["fired", "two"]);
});

test("subscriptions are diffed by key: start, keep, re-tune, stop", () => {
  const { fx, got, clock, logs } = setup();
  fx.reconcile(Sub.timer("tick", 1000, "tick"));
  clock.advance(3000);
  assert.equal(got.length, 3);
  fx.reconcile(Sub.timer("tick", 1000, "tick")); // same: keeps the running timer
  clock.advance(1000);
  assert.equal(got.length, 4);
  fx.reconcile(Sub.batch([Sub.timer("tick", 250, "tick"), Sub.timer("autosave", 30000, "tick")]));
  clock.advance(1000);
  assert.equal(got.length, 8);
  assert.deepEqual(fx.active().subs.sort(), ["timer:autosave", "timer:tick"]);
  fx.reconcile(Sub.none);
  clock.advance(5000);
  assert.equal(got.length, 8);
  assert.ok(logs.some(([k, d]) => k === "native-sdk.sub" && d.op === "stop"));
});

test("file commands go to the simulated file system and route ok/err arms", async () => {
  const host = createFakeHost("linux");
  const { fx, got } = setup(host);
  fx.run(Cmd.writeFile(asciiBytes("/home/me/notes/a.txt"), utf8Bytes("hello"), { ok: "saved", err: "failed" }));
  await flush();
  fx.run(Cmd.readFile("/home/me/notes/a.txt", { ok: "loaded", err: "failed" }));
  fx.run(Cmd.statFile("/home/me/notes/a.txt", { ok: "stat", err: "failed" }));
  fx.run(Cmd.readFile("/home/me/missing.txt", { ok: "loaded", err: "failed" }));
  await flush();
  assert.deepEqual(kinds(got), ["saved", "loaded", "stat", "failed"]);
  assert.equal(dec.decode(got[1].content), "hello"); // any field name reads the payload
  assert.equal(got[2].exists, true);
  assert.equal(got[2].size, 5);
  assert.equal(dec.decode(got[3].reason), "not_found");
});

test("clipboard, notification, open URL and reveal path reach the desktop", async () => {
  const host = createFakeHost("windows");
  const { fx, got } = setup(host);
  fx.run(Cmd.clipboardWrite(utf8Bytes("copied")));
  fx.run(Cmd.clipboardRead({ ok: "pasted" }));
  fx.run(Cmd.showNotification({ title: utf8Bytes("Build finished"), body: utf8Bytes("All green") }));
  fx.run(Cmd.openExternalUrl("https://example.com"));
  fx.run(Cmd.revealPath("C:\\Users\\me\\a.txt"));
  await flush();
  assert.equal(host.clipboard.readText(), "copied");
  assert.equal(dec.decode(got[0].text), "copied");
  assert.equal(host.notifications.list()[0].title, "Build finished");
  assert.deepEqual(host._shellCalls, [["openExternal", "https://example.com"], ["showItemInFolder", "C:\\Users\\me\\a.txt"]]);
});

test("effects with no browser answer are recorded and get the err arm 'unsupported'", async () => {
  const { fx, got, logs } = setup(createFakeHost("mac"));
  fx.run(Cmd.spawn([asciiBytes("gh")], { key: "issues", line: "line", exit: "exited", err: "stream_failed" }));
  fx.run(Cmd.persist());
  await flush();
  assert.deepEqual(kinds(got), ["stream_failed"]);
  assert.equal(dec.decode(got[0].reason), "unsupported");
  const un = logs.filter(([k]) => k === "native-sdk.effect.unavailable").map(([, d]) => d.op);
  assert.deepEqual(un, ["spawn", "persist"]);
  assert.deepEqual(fx.unavailable().map((u) => u.op), ["spawn", "persist"]);
});

test("Cmd.request is answered by a user mock, or fails with not_available", async () => {
  const { fx, got } = setup(null, { mocks: { "app.version": (p) => ({ version: "1.2.3", asked: p.who }) } });
  fx.run(Cmd.request("app.version", { who: "core" }, { ok: "got", err: "failed" }));
  fx.run(Cmd.request("app.other", {}, { ok: "got", err: "failed" }));
  await flush();
  assert.deepEqual(kinds(got).sort(), ["failed", "got"]);
  const ok = got.find((m) => m.kind === "got");
  assert.equal(ok.version, "1.2.3");
  assert.equal(ok.asked, "core");
});

test("Sub.globalShortcut registers on the simulated desktop and reports registered / pressed / released", async () => {
  const host = createFakeHost("windows");
  const { fx, got } = setup(host);
  fx.reconcile(Sub.globalShortcut("talk", { key: asciiBytes("space"), option: true }, "talk"));
  await flush();
  assert.ok(host.shortcuts.isRegistered("Alt+Space"));
  host.shortcuts.press("Alt+Space");
  await flush();
  assert.deepEqual(got.map((m) => dec.decode(m.state)), ["registered", "pressed", "released"]);
  fx.reconcile(Sub.none);
  assert.equal(host.shortcuts.isRegistered("Alt+Space"), false);
});

test("makeMsg: plain without payload, named field when known, any-field read otherwise", () => {
  assert.deepEqual(makeMsg("reset"), { kind: "reset" });
  assert.deepEqual(makeMsg("toggle", 7, { toggle: "id" }), { kind: "toggle", id: 7 });
  const m = makeMsg("tick", 5);
  assert.equal(m.kind, "tick");
  assert.equal(m.at, 5);
  assert.equal(JSON.stringify(m), '{"kind":"tick","payload":5}');
  const r = makeMsg("got", { status: 200, body: 1 });
  assert.equal(r.status, 200);
  assert.equal(r.response.status, 200);
});

test("deriveMsgFields reads arm payload names and types from core source", () => {
  assert.deepEqual(deriveMsgFields(COUNTER_CORE), { stamped: "at", tick: "at" });
  const s = deriveMsgShapes(`type Msg = | { readonly kind: "draft_edit"; readonly text: Bytes } | { readonly kind: "add" };`);
  assert.deepEqual(s.fields, { draft_edit: "text" });
  assert.equal(s.types.draft_edit, "Bytes");
});

test("applyTextInputEvent covers append, backspace over UTF-8 and clear", () => {
  let t = utf8Bytes("ca");
  t = applyTextInputEvent(t, { kind: "insert_text", text: utf8Bytes("fé") });
  assert.equal(dec.decode(t), "café");
  t = applyTextInputEvent(t, { kind: "delete_backward" });
  assert.equal(dec.decode(t), "caf");
  assert.equal(applyTextInputEvent(t, { kind: "clear" }).length, 0);
});
