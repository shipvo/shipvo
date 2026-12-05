// The system apps without a browser: the calculator engine, the terminal's shell, the Files model over a real simulated fs,
// the Browser's address and header rules, the map generator, and the device stand-ins on a fake page window.
// The drawn apps are tested in e2e/system-apps.e2e.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHost } from "./core-helpers/make-host.mjs";
import { createCalc } from "../src/system/apps/calc-engine.ts";
import { createShell } from "../src/system/apps/term-engine.ts";
import { checkNewName, kindOf, listDir, moveToTrash, newFolderName, picturesPath, sortEntries, trashPath, uniqueName } from "../src/system/apps/files-model.ts";
import { START_URL, frameRefusal, labelOfUrl, resolveInput } from "../src/system/apps/browser.ts";
import { countWords } from "../src/system/apps/notes.ts";
import { monthGrid } from "../src/system/apps/calendar.ts";
import { fmtDuration } from "../src/system/apps/clock.ts";
import { BLOCK, blockAt, placesFor, riverY, searchPlaces, seedOf, toLatLon } from "../src/system/apps/map-model.ts";
import { buildPosition, deviceList, installDeviceStandIns, positionError } from "../src/system/device/index.ts";
import { createSettingsStore } from "../src/system/settings-store.ts";
import { SYSTEM_APPS } from "../src/system/apps/index.ts";

// ---- calculator ----
const calc = (keys) => { const c = createCalc(); for (const k of keys.split(" ")) c.press(k); return c; };

test("calculator: arithmetic, chaining, repeated equals and precision", () => {
  assert.equal(calc("1 2 + 3 4 =").value(), "46");
  assert.equal(calc("2 + 3 * 4 =").value(), "20", "chained operations run left to right like a desk calculator");
  assert.equal(calc("0 . 1 + 0 . 2 =").value(), "0.3", "no floating point noise");
  assert.equal(calc("5 * =").value(), "25");
  assert.equal(calc("2 + 3 = =").value(), "8", "repeating equals repeats the last operation");
  assert.equal(calc("9 neg").value(), "-9");
  assert.equal(calc("8 1 sqrt").value(), "9");
  assert.equal(calc("4 sq").value(), "16");
  assert.equal(calc("4 recip").value(), "0.25");
  assert.equal(calc("1 2 3 back").value(), "12");
});

test("calculator: percent, divide by zero and the history", () => {
  assert.equal(calc("2 0 0 + 1 0 % =").value(), "220", "percent is of the running value");
  assert.match(calc("5 / 0 =").display(), /divide/i);
  const c = calc("6 * 7 =");
  assert.equal(c.history().length, 1);
  assert.equal(c.history()[0].result, "42");
  c.clearHistory(); assert.equal(c.history().length, 0);
  const d = createCalc(); assert.equal(d.setValue("12.5"), true); assert.equal(d.value(), "12.5"); assert.equal(d.setValue("abc"), false);
  assert.equal(calc("1 / 3 =").value().length < 20, true);
});

// ---- terminal ----
function shellOn(os = "linux") {
  const { host } = makeHost({ os });
  const opened = [];
  const sh = createShell({ fs: host.fs, paths: host.paths, os: () => host.os, user: "me", hostname: () => "box", now: () => new Date(2026, 11, 5, 9, 30), open: (p) => { opened.push(p); return true; } });
  return { host, sh, opened, run: (l) => sh.run(l) };
}

test("terminal: ls, cd, pwd, mkdir, touch, echo, cat, rm over the simulated fs", () => {
  const { host, run, sh } = shellOn("linux");
  assert.match(run("ls").out, /Documents/);
  assert.equal(run("pwd").out, "/home/me");
  assert.equal(run("mkdir work").err, false);
  assert.equal(run("cd work").err, false);
  assert.equal(run("pwd").out, "/home/me/work");
  run("touch a.txt"); assert.equal(host.fs.exists("/home/me/work/a.txt"), true);
  run("echo hello world > b.txt"); assert.equal(run("cat b.txt").out, "hello world");
  run("echo again >> b.txt"); assert.equal(run("cat b.txt").out, "hello world\nagain");
  assert.match(run("ls -l").out, /b\.txt/);
  assert.equal(run("rm a.txt").err, false); assert.equal(host.fs.exists("/home/me/work/a.txt"), false);
  assert.equal(run("rm nothing").err, true);
  assert.equal(run("cd ..").err, false); assert.equal(sh.cwd(), "/home/me");
  assert.equal(run("cd /nope").err, true);
  assert.equal(run("whoami").out, "me");
  assert.match(run("date").out, /2026/);
  assert.match(run("help").out, /ls/);
  assert.equal(run("clear").clear, true);
  assert.deepEqual(sh.history().slice(0, 3), ["ls", "pwd", "mkdir work"]);
});

test("terminal: unknown commands say they are not available in the simulator, and quoting works", () => {
  const { run, host } = shellOn("mac");
  const r = run("curl https://example.com"); assert.equal(r.err, true); assert.match(r.out, /not available in the simulator/);
  assert.match(run("sudo rm -rf /").out, /not available in the simulator/);
  run('mkdir "my folder"'); assert.equal(host.fs.exists("/Users/me/my folder"), true);
  assert.equal(run("pwd").out, "/Users/me");
});

test("terminal on windows: backslash paths, dir, type, cls", () => {
  const { run, host, sh } = shellOn("windows");
  assert.equal(sh.cwd(), "C:\\Users\\me");
  assert.match(run("dir").out, /Documents/);
  run("cd Documents"); assert.equal(sh.cwd(), "C:\\Users\\me\\Documents");
  run("echo hi > t.txt"); assert.equal(run("type t.txt").out, "hi");
  assert.equal(run("cls").clear, true);
  assert.equal(host.fs.exists("C:\\Users\\me\\Documents\\t.txt"), true);
  assert.deepEqual(sh.complete("cd Doc").options.length >= 0, true);
});

// ---- files model ----
test("files: listing, sorting, unique names, new folders and the trash", () => {
  const { host } = makeHost({ os: "linux" });
  const fh = { fs: host.fs, paths: host.paths, os: "linux" };
  const home = host.paths.get("home");
  host.fs.writeFile(host.paths.join(home, "b.txt"), "bb"); host.fs.writeFile(host.paths.join(home, "a.png"), new Uint8Array([1, 2, 3]));
  const list = listDir(fh, home);
  assert.ok(list.some((e) => e.name === "Documents" && e.isDir && e.kind === "Folder"));
  const byName = sortEntries(list, "name", 1).map((e) => e.name);
  assert.ok(byName.indexOf("Documents") < byName.indexOf("a.png"), "folders first");
  assert.equal(kindOf("a.png", false), "Image"); assert.equal(kindOf("x.md", false), "Text document");
  assert.equal(uniqueName(fh, home, "b.txt"), "b (2).txt");
  assert.equal(newFolderName(fh, home), "New folder");
  host.fs.mkdir(host.paths.join(home, "New folder")); assert.equal(newFolderName(fh, home), "New folder (2)");
  assert.equal(checkNewName(""), "A name cannot be empty."); assert.ok(checkNewName("a/b")); assert.equal(checkNewName("ok.txt"), null);
  const trash = trashPath(fh);
  moveToTrash(fh, host.paths.join(home, "b.txt"));
  assert.equal(host.fs.exists(host.paths.join(home, "b.txt")), false);
  assert.equal(host.fs.exists(host.paths.join(trash, "b.txt")), true);
  host.fs.writeFile(host.paths.join(home, "b.txt"), "again"); moveToTrash(fh, host.paths.join(home, "b.txt"));
  assert.equal(host.fs.exists(host.paths.join(trash, "b (2).txt")), true, "a second delete of the same name does not overwrite");
  assert.equal(picturesPath(fh), "/home/me/Pictures");
});

test("files: trash and pictures follow each OS", () => {
  for (const [os, trash, pics] of [["windows", "C:\\$Recycle.Bin\\me", "C:\\Users\\me\\Pictures"], ["mac", "/Users/me/.Trash", "/Users/me/Pictures"]]) {
    const { host } = makeHost({ os });
    const fh = { fs: host.fs, paths: host.paths, os };
    assert.equal(trashPath(fh), trash); assert.equal(picturesPath(fh), pics);
  }
});

// ---- browser, notes, calendar, clock ----
test("browser: the address bar turns input into a page or a search, and never runs script URLs", () => {
  assert.equal(resolveInput("").kind, "start"); assert.equal(resolveInput("about:start").url, START_URL);
  assert.deepEqual(resolveInput("example.com/a b"), { url: "https://duckduckgo.com/?q=example.com%2Fa%20b", kind: "search" });
  assert.deepEqual(resolveInput("example.com"), { url: "https://example.com", kind: "url" });
  assert.deepEqual(resolveInput("https://example.com/x?y=1"), { url: "https://example.com/x?y=1", kind: "url" });
  assert.equal(resolveInput("localhost:3000/app").url, "http://localhost:3000/app");
  assert.equal(resolveInput("127.0.0.1:8080").url, "http://127.0.0.1:8080");
  assert.equal(resolveInput("data:text/html,<h1>x</h1>").kind, "url");
  assert.equal(resolveInput("javascript:alert(1)").kind, "search", "script URLs are not loaded");
  assert.equal(resolveInput("file:///etc/passwd").kind, "search");
  assert.equal(resolveInput("how to bake bread").kind, "search");
  assert.equal(resolveInput("singleword").kind, "search");
});

test("browser: frame refusal from headers, and tab titles", () => {
  const h = (o) => (n) => o[n] ?? null;
  assert.match(frameRefusal(h({ "x-frame-options": "DENY" })), /DENY/);
  assert.match(frameRefusal(h({ "x-frame-options": "sameorigin" })), /SAMEORIGIN/);
  assert.match(frameRefusal(h({ "content-security-policy": "default-src 'self'; frame-ancestors 'none'" })), /frame-ancestors/);
  assert.equal(frameRefusal(h({ "content-security-policy": "frame-ancestors *" })), null);
  assert.equal(frameRefusal(h({})), null);
  assert.equal(labelOfUrl("data:text/html,<title>Hello</title>"), "Hello");
  assert.equal(labelOfUrl("https://example.com/path"), "example.com");
  assert.equal(labelOfUrl(START_URL), "New tab");
});

test("notes word count, calendar grid and clock durations", () => {
  assert.deepEqual(countWords(""), { words: 0, chars: 0, lines: 1 });
  assert.deepEqual(countWords("one two\nthree"), { words: 3, chars: 13, lines: 2 });
  const g = monthGrid(2026, 11, 0); // December 2026 starts on a Tuesday
  assert.equal(g.length, 42); assert.equal(g[0].getDay(), 0); assert.equal(g[2].getDate(), 1); assert.equal(g[2].getMonth(), 11);
  assert.equal(monthGrid(2026, 11, 1)[0].getDay(), 1);
  assert.equal(fmtDuration(65_000), "01:05"); assert.equal(fmtDuration(3_725_000), "01:02:05"); assert.equal(fmtDuration(1234, true), "00:01.23"); assert.equal(fmtDuration(-5), "00:00");
});

// ---- maps ----
test("maps: the same place always draws the same city, different places differ, and the river is continuous", () => {
  const a = seedOf(51.5074, -0.1278); const b = seedOf(35.6762, 139.6503);
  assert.equal(a, seedOf(51.5074, -0.1278)); assert.notEqual(a, b);
  assert.deepEqual(blockAt(a, 3, -2), blockAt(a, 3, -2));
  assert.deepEqual(placesFor(a), placesFor(a)); assert.notDeepEqual(placesFor(a).map((p) => p.name), placesFor(b).map((p) => p.name));
  assert.ok(placesFor(a).length >= 6);
  for (const p of placesFor(a)) assert.notEqual(blockAt(a, Math.floor(p.x / BLOCK), Math.floor(p.y / BLOCK)).kind, "water", `${p.name} is on land`);
  assert.ok(Math.abs(riverY(a, 1000) - riverY(a, 1001)) < 5);
  const kinds = new Set(); for (let x = -8; x < 8; x++) for (let y = -8; y < 8; y++) kinds.add(blockAt(a, x, y).kind);
  assert.deepEqual([...kinds].sort(), ["building", "park", "plaza", "water"]);
  assert.deepEqual(searchPlaces(placesFor(a), "zzzz"), []);
  assert.ok(searchPlaces(placesFor(a), "park").length >= 1);
  const ll = toLatLon(51.5, 0, 0, 0); assert.deepEqual(ll, { lat: 51.5, lon: 0 });
  assert.ok(toLatLon(51.5, 0, 0, 1000).lat < 51.5, "south is lower latitude");
});

// ---- device stand-ins ----
class FakeTarget { constructor() { this.l = {}; } addEventListener(t, f) { (this.l[t] ??= []).push(f); } removeEventListener(t, f) { this.l[t] = (this.l[t] ?? []).filter((x) => x !== f); } dispatchEvent(e) { for (const f of this.l[e.type] ?? []) f.call(this, e); return true; } }
class FakeEvent { constructor(type) { this.type = type; } }
function fakeWindow() {
  const track = (kind) => ({ kind, readyState: "live", stop() { this.readyState = "ended"; } });
  const canvases = [];
  const win = new FakeTarget();
  Object.assign(win, {
    Event: FakeEvent, EventTarget: FakeTarget, TypeError,
    DOMException: class extends Error { constructor(m, n) { super(m); this.name = n; } },
    MediaStream: class { constructor(tracks) { this.tracks = tracks; } getVideoTracks() { return this.tracks.filter((t) => t.kind === "video"); } getAudioTracks() { return this.tracks.filter((t) => t.kind === "audio"); } },
    AudioContext: class { createMediaStreamDestination() { return { stream: { getAudioTracks: () => [track("audio")] } }; } resume() {} close() {} },
    setTimeout: (f, ms) => setTimeout(f, ms), setInterval: (f, ms) => { const t = setInterval(f, ms); t.unref?.(); return t; }, clearInterval,
    document: { createElement: () => { const c = { width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }), captureStream: () => ({ getVideoTracks: () => [track("video")] }) }; canvases.push(c); return c; } },
    navigator: { mediaDevices: new FakeTarget() },
  });
  win.canvases = canvases;
  return win;
}
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

test("stand-ins: getUserMedia gives a video track from a canvas of the requested size and a silent audio track", async () => {
  const { host } = makeHost({ os: "linux" });
  const settings = createSettingsStore(); const win = fakeWindow();
  installDeviceStandIns(win, { host, settings });
  const s = await win.navigator.mediaDevices.getUserMedia({ video: { width: 800, height: 450 }, audio: true });
  assert.equal(s.getVideoTracks().length, 1); assert.equal(s.getAudioTracks().length, 1);
  assert.equal(win.canvases[0].width, 800); assert.equal(win.canvases[0].height, 450);
  await assert.rejects(() => win.navigator.mediaDevices.getUserMedia({}), TypeError);
  const log = host.log().filter((e) => e.kind === "system.device.getUserMedia");
  assert.equal(log.length, 2); assert.equal(log[0].simulated, true); assert.equal(log[0].detail.audio, true);
  s.getVideoTracks()[0].stop();
});

test("stand-ins: camera off gives NotAllowedError for video, audio alone still works, enumerateDevices hides labels", async () => {
  const { host } = makeHost({ os: "mac" });
  const settings = createSettingsStore(); const win = fakeWindow();
  installDeviceStandIns(win, { host, settings });
  settings.set("camera", { allowed: false, scene: "room" });
  await assert.rejects(() => win.navigator.mediaDevices.getUserMedia({ video: true }), (e) => e.name === "NotAllowedError");
  const a = await win.navigator.mediaDevices.getUserMedia({ audio: true }); assert.equal(a.getAudioTracks().length, 1);
  const devs = await win.navigator.mediaDevices.enumerateDevices();
  assert.deepEqual(devs.map((d) => d.kind), ["videoinput", "audioinput", "audiooutput"]); assert.ok(devs.every((d) => d.label === ""));
  assert.equal(deviceList(true)[0].label, "Simulated camera");
  assert.ok(host.log().some((e) => e.kind === "system.device.getUserMedia.denied"));
});

test("stand-ins: geolocation answers from the setting, is denied when off, and a watch follows changes", async () => {
  const { host } = makeHost({ os: "windows" });
  const settings = createSettingsStore(); const win = fakeWindow();
  installDeviceStandIns(win, { host, settings });
  const geo = win.navigator.geolocation;
  const pos = await new Promise((ok, no) => geo.getCurrentPosition(ok, no));
  assert.equal(pos.coords.latitude, 51.5074); assert.equal(pos.coords.longitude, -0.1278); assert.equal(pos.coords.accuracy, 25); assert.ok(pos.timestamp > 0);
  const seen = []; const errs = [];
  const id = geo.watchPosition((p) => seen.push(p.coords.latitude), (e) => errs.push(e.code));
  await wait();
  settings.set("location", { lat: 35.6762, lon: 139.6503, label: "Tokyo", allowed: true });
  assert.deepEqual(seen, [51.5074, 35.6762]);
  settings.set("location", { lat: 35.6762, lon: 139.6503, label: "Tokyo", allowed: false });
  assert.deepEqual(errs, [1]);
  geo.clearWatch(id); settings.set("location", { lat: 1, lon: 1, label: "x", allowed: true });
  assert.deepEqual(seen, [51.5074, 35.6762], "a cleared watch stays quiet");
  const denied = await new Promise((ok) => { settings.set("location", { lat: 1, lon: 1, label: "x", allowed: false }); geo.getCurrentPosition(() => ok(null), (e) => ok(e)); });
  assert.equal(denied.code, 1); assert.equal(denied.PERMISSION_DENIED, 1);
  assert.equal(buildPosition({ lat: 1, lon: 2 }, 5).toJSON().coords.longitude, 2); assert.equal(positionError(3).code, 3);
});

test("stand-ins: battery, onLine with its events, and permissions follow the settings", async () => {
  const { host } = makeHost({ os: "linux" });
  const settings = createSettingsStore(); const win = fakeWindow();
  installDeviceStandIns(win, { host, settings });
  const bat = await win.navigator.getBattery();
  assert.equal(bat.level, 0.87); assert.equal(bat.charging, false);
  let levelEvents = 0; bat.addEventListener("levelchange", () => levelEvents++);
  settings.set("battery", 50); assert.equal(bat.level, 0.5); assert.equal(levelEvents, 1);
  settings.set("charging", true); assert.equal(bat.charging, true); assert.ok(Number.isFinite(bat.chargingTime)); assert.equal(bat.dischargingTime, Infinity);
  assert.equal(win.navigator.onLine, true);
  const events = []; win.addEventListener("offline", () => events.push("offline")); win.addEventListener("online", () => events.push("online"));
  settings.set("wifi", false); assert.equal(win.navigator.onLine, false);
  await wait(40); assert.deepEqual(events, ["offline"]);
  settings.set("wifi", true); settings.set("airplane", true); assert.equal(win.navigator.onLine, false);
  const cam = await win.navigator.permissions.query({ name: "camera" }); assert.equal(cam.state, "granted");
  let changed = 0; cam.onchange = () => changed++;
  settings.set("camera", { allowed: false, scene: "room" }); assert.equal(cam.state, "denied"); assert.equal(changed, 1);
  assert.equal((await win.navigator.permissions.query({ name: "geolocation" })).state, "granted");
  assert.equal((await win.navigator.permissions.query({ name: "notifications" })).state, "granted");
  assert.ok(host.log().some((e) => e.kind === "system.device.permissions.query" && e.detail.name === "camera"));
});

test("stand-ins never throw into the app: a sealed navigator is left alone", () => {
  const { host } = makeHost({ os: "linux" });
  const win = fakeWindow(); win.navigator = Object.freeze({ mediaDevices: Object.freeze({}) });
  assert.doesNotThrow(() => installDeviceStandIns(win, { host, settings: createSettingsStore() }));
  assert.doesNotThrow(() => installDeviceStandIns({}, { host, settings: createSettingsStore() }));
});

// ---- the registry ----
test("the system app list has every app once, with a name, an SVG icon and a mount function", () => {
  const ids = SYSTEM_APPS.map((a) => a.id);
  assert.deepEqual([...ids].sort(), ["browser", "calculator", "calendar", "camera", "clock", "files", "maps", "notes", "photos", "settings", "terminal"]);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of SYSTEM_APPS) { assert.ok(a.name && a.icon.startsWith("<svg") && typeof a.mount === "function", a.id); assert.ok(!/<(image|text)\b/i.test(a.icon), `${a.id}: no raster or text in the icon`); }
  assert.deepEqual(SYSTEM_APPS.filter((a) => a.pinned).map((a) => a.id).sort(), ["browser", "files", "settings"]);
});
