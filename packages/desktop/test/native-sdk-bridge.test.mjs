// window.zero on a real desktop host (drawn on the small fake DOM).
import test from "node:test";
import assert from "node:assert/strict";
import { makeHost } from "./core-helpers/make-host.mjs";
import { installNativeSdkBridge } from "../src/native-sdk/bridge.ts";

const POLICY = ["dialog.openFile", "dialog.saveFile", "dialog.showMessage", "clipboard.readText", "clipboard.writeText", "clipboard.read", "clipboard.write", "os.openUrl", "os.showNotification", "os.revealPath", "credentials.set", "credentials.get", "credentials.delete", "command.invoke"]
  .map((n) => ({ name: `native-sdk.${n}`, origins: ["zero://app"] }));
const MANIFEST = {
  id: "dev.example.notes", display_name: "Notes", permissions: ["window", "command", "dialog", "clipboard", "network", "notifications", "credentials", "filesystem"],
  builtin_bridge: { enabled: true, commands: POLICY },
  security: { navigation: { external_links: { action: "open_system_browser", allowed_urls: ["https://example.com/docs/*"] } } },
  shortcuts: [{ id: "command.palette", key: "p", modifiers: ["primary", "shift"] }],
  commands: [{ id: "app.refresh", title: "Refresh" }],
};

function setup(opts = {}) {
  const { host } = makeHost({ os: opts.os ?? "windows" });
  host.windows.create({ id: "main", title: "App" });
  const win = {};
  const bridge = installNativeSdkBridge(win, { host, manifest: "manifest" in opts ? opts.manifest : MANIFEST, mocks: opts.mocks });
  return { host, win, zero: win.zero, bridge };
}
const rejects = async (p, code, re) => { await assert.rejects(p, (e) => { assert.equal(e.code, code); if (re) assert.match(e.message, re); return true; }); };

test("installs window.zero with the documented namespaces", () => {
  const { zero, win, bridge } = setup();
  for (const k of ["invoke", "on", "commands", "platform", "windows", "views", "webviews", "os", "clipboard", "credentials"]) assert.ok(k in zero, k);
  assert.equal(win.__SHIPVO_NATIVE_SDK_BRIDGE__, bridge);
  assert.ok(bridge.supported().includes("native-sdk.dialog.openFile"));
});

test("dialogs: openFile, saveFile and showMessage are answered by the desktop's dialogs", async () => {
  const { host, zero } = setup();
  host.control.answerDialog({ paths: ["C:\\Users\\me\\Documents\\a.txt", "C:\\Users\\me\\Documents\\b.txt"] });
  const files = await zero.invoke("native-sdk.dialog.openFile", { title: "Select", allowMultiple: true });
  assert.deepEqual(files, { count: 2, paths: ["C:\\Users\\me\\Documents\\a.txt", "C:\\Users\\me\\Documents\\b.txt"] });
  host.control.answerDialog({ paths: null });
  assert.deepEqual(await zero.invoke("native-sdk.dialog.openFile", {}), { count: 0, paths: [] });
  host.control.answerDialog({ paths: ["C:\\Users\\me\\Documents\\untitled.txt"] });
  assert.equal(await zero.invoke("native-sdk.dialog.saveFile", { defaultName: "untitled.txt" }), "C:\\Users\\me\\Documents\\untitled.txt");
  host.control.answerDialog({ response: 1 });
  assert.equal(await zero.invoke("native-sdk.dialog.showMessage", { style: "warning", title: "Confirm", message: "Delete?", primaryButton: "Delete", secondaryButton: "Cancel" }), "secondary");
  const kinds = host.log().map((e) => e.kind);
  assert.ok(kinds.includes("native-sdk.bridge.call"));
  assert.ok(host.log().every((e) => e.simulated === true));
});

test("clipboard text and rich data", async () => {
  const { host, zero } = setup();
  await zero.clipboard.writeText("Copied from Native SDK");
  assert.equal(host.clipboard.readText(), "Copied from Native SDK");
  assert.equal(await zero.clipboard.readText(), "Copied from Native SDK");
  await zero.clipboard.write({ mimeType: "text/html", data: "<strong>Bold</strong>" });
  assert.equal(host.clipboard.readText(), "Bold");
  assert.deepEqual(await zero.clipboard.read({ mimeType: "text/html" }), { mimeType: "text/html", data: "<strong>Bold</strong>" });
  host.clipboard.writeText("changed elsewhere");
  await rejects(zero.clipboard.read({ mimeType: "text/html" }), "invalid_request", /no text\/html/);
});

test("default-deny commands need a policy entry; permissions are checked", async () => {
  const { zero } = setup({ manifest: { permissions: ["window"] } });
  await rejects(zero.invoke("native-sdk.clipboard.readText"), "permission_denied", /default-deny/);
  assert.deepEqual(await zero.commands.list(), [], "the legacy window grant is accepted for command helpers");
  const ok = await zero.windows.list();
  assert.equal(ok[0].id, "main");
  const strict = setup({ manifest: { permissions: [], builtin_bridge: { commands: [] } } });
  await rejects(strict.zero.windows.list(), "permission_denied", /"window" permission/);
});

test("no manifest: everything documented is allowed and one capability.unchecked entry says so", async () => {
  const { host, zero } = setup({ manifest: undefined });
  await zero.clipboard.writeText("x");
  await zero.clipboard.writeText("y");
  assert.equal(host.log().filter((e) => e.kind === "capability.unchecked").length, 1);
});

test("unknown and undrawable commands reject with a message that names them; mocks answer", async () => {
  const { host, zero, bridge } = setup();
  await rejects(zero.invoke("native.ping", { source: "webview" }), "unknown_command", /native\.ping is an app-defined native command and is not available in the Shipvo simulator/);
  await rejects(zero.views.create({ label: "toolbar", kind: "toolbar" }), "invalid_request", /native-sdk\.view\.create is not available in the Shipvo simulator/);
  await rejects(zero.invoke("native-sdk.nope.x"), "unknown_command", /not a built-in command/);
  bridge.registerMocks({ "native.ping": () => ({ message: "pong", count: 1 }) });
  assert.deepEqual(await zero.invoke("native.ping", {}), { message: "pong", count: 1 });
  assert.ok(host.log().some((e) => e.kind === "native-sdk.bridge.call" && e.detail.answeredBy === "user mock"));
  assert.ok(host.log().some((e) => e.kind === "native-sdk.bridge.unavailable" && e.detail.command === "native-sdk.view.create"));
});

test("request validation: names and size limits", async () => {
  const { zero } = setup();
  await rejects(zero.invoke("bad/name"), "invalid_request");
  await rejects(zero.invoke("x".repeat(129)), "invalid_request");
  await rejects(zero.invoke("native-sdk.clipboard.writeText", { text: "a".repeat(17000) }), "payload_too_large");
});

test("windows: create, list, focus and close go to the simulated desktop", async () => {
  const { host, zero } = setup();
  const w = await zero.windows.create({ label: "tools", title: "Tools", width: 420, height: 320 });
  assert.equal(w.id, "tools");
  assert.equal(host.windows.get("tools").title, "Tools");
  assert.deepEqual((await zero.windows.list()).map((x) => x.id).sort(), ["main", "tools"]);
  await zero.windows.focus("tools");
  assert.equal(host.windows.get("tools").focused, true);
  const r = await zero.windows.close(w.id);
  assert.equal(r.closed, true);
  assert.equal(host.windows.get("tools"), null);
});

test("os: openUrl follows the external-link policy; notifications and reveal reach the desktop", async () => {
  const { host, zero } = setup();
  await zero.os.openUrl("https://example.com/docs/start");
  await rejects(zero.os.openUrl("https://evil.example.net/"), "permission_denied", /external_links/);
  await zero.os.showNotification({ id: "build", title: "Build finished", subtitle: "native-sdk", body: "All checks passed." });
  assert.equal(host.notifications.list()[0].title, "Build finished");
  await zero.os.revealPath("C:\\Users\\me\\a.txt");
  assert.ok(host.log().some((e) => /shell|reveal|showItem/i.test(e.kind + JSON.stringify(e.detail))));
});

test("credentials live in memory only and are never logged", async () => {
  const { host, zero } = setup();
  await zero.credentials.set({ service: "com.example.app", account: "me", secret: "session-token" });
  assert.equal(await zero.credentials.get({ service: "com.example.app", account: "me" }), "session-token");
  await zero.credentials.delete({ service: "com.example.app", account: "me" });
  assert.equal(await zero.credentials.get({ service: "com.example.app", account: "me" }), null);
  assert.ok(!JSON.stringify(host.log()).includes("session-token"));
});

test("platform.supports, command list and invoke, and manifest shortcuts as `shortcut` events", async () => {
  const { host, zero } = setup();
  assert.equal(await zero.platform.supports("notifications"), true);
  assert.equal(await zero.platform.supports("gpuSurfaces"), false);
  assert.deepEqual(await zero.commands.list(), [{ id: "app.refresh", title: "Refresh", enabled: true, checked: false }]);
  const seen = [];
  zero.on("command", (e) => seen.push(e.command));
  await zero.commands.invoke("app.refresh");
  assert.deepEqual(seen, ["app.refresh"]);
  const shortcuts = [];
  const off = zero.on("shortcut", (e) => shortcuts.push(e));
  assert.equal(host.shortcuts.press("CmdOrCtrl+Shift+P"), true);
  assert.equal(shortcuts[0].id, "command.palette");
  assert.equal(shortcuts[0].command, "command.palette");
  assert.equal(shortcuts[0].modifiers.primary, true);
  off();
  host.shortcuts.press("CmdOrCtrl+Shift+P");
  assert.equal(shortcuts.length, 1);
});

test("uninstall removes window.zero", () => {
  const { win, bridge } = setup();
  bridge.uninstall();
  assert.equal(win.zero, undefined);
});

test("mocks registered globally (shipvo.desktop.mocks.ts) answer the bridge and Cmd.request alike", async () => {
  const { registerNativeSdkMocks, clearNativeSdkMocks } = await import("../src/native-sdk/mocks.ts");
  registerNativeSdkMocks({ "native.version": () => ({ version: "9.9.9" }) });
  const { zero } = setup();
  assert.deepEqual(await zero.invoke("native.version"), { version: "9.9.9" });
  clearNativeSdkMocks();
  await rejects(zero.invoke("native.version"), "unknown_command");
});
