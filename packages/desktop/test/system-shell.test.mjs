// The system layer without a browser: the settings store, the shell's pure helpers, the built-in wallpapers and the host's
// system windows (a window whose content is a DOM element) on the small fake DOM. The drawn shell is tested in e2e/system.e2e.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { makeHost } from "./core-helpers/make-host.mjs";
import { memoryStorage } from "./core-helpers/fake-dom.mjs";
import { SETTINGS_KEY, batteryStep, createSettingsStore, defaultState, sanitize } from "../src/system/settings-store.ts";
import { ACCENTS, WALLPAPERS } from "../src/system/wallpapers.ts";
import { ago, batteryText, clockParts, gridMove, longDate, matchApps, monthGrid, monthTitle, volumeKind } from "../src/system/shell/pure.ts";

// ---- settings ----

test("the settings store starts with sensible defaults and no `dark` (the host owns the theme)", () => {
  const s = createSettingsStore();
  const d = defaultState();
  assert.equal(s.get("wifi"), true); assert.equal(s.get("airplane"), false); assert.equal(s.get("muted"), false);
  assert.ok(s.get("volume") > 0 && s.get("brightness") > 0);
  assert.equal(s.get("wallpaper"), "default"); assert.equal(s.get("accent"), "");
  assert.ok(s.get("battery") > 0 && s.get("battery") <= 100);
  assert.equal(s.online(), true);
  assert.ok(!("dark" in d));
  for (const k of ["wifi", "bluetooth", "airplane", "volume", "muted", "brightness", "nightLight", "focus", "battery", "charging", "accent", "wallpaper", "location", "camera", "userName", "deviceName"]) assert.ok(k in d, k);
});

test("set notifies listeners once per real change, clamps, and persists to the storage", () => {
  const storage = memoryStorage();
  const s = createSettingsStore({ storage });
  const seen = [];
  const off = s.on((k) => seen.push(k));
  s.set("volume", 140); assert.equal(s.get("volume"), 100);
  s.set("volume", 100); // no change
  s.set("brightness", 0); assert.equal(s.get("brightness"), 5);
  s.set("wallpaper", ""); assert.equal(s.get("wallpaper"), "default");
  s.set("wifi", false);
  assert.deepEqual(seen, ["volume", "brightness", "wifi"]);
  assert.equal(s.online(), false);
  s.set("airplane", true); s.set("wifi", true); assert.equal(s.online(), false, "airplane mode keeps the machine offline");
  off(); s.set("muted", true); assert.equal(seen.length, 5, "an unsubscribed listener hears nothing");
  const again = createSettingsStore({ storage });
  assert.equal(again.get("volume"), 100); assert.equal(again.get("muted"), true); assert.equal(again.get("wifi"), true);
  assert.ok(storage.getItem(SETTINGS_KEY).includes('"volume":100'));
});

test("nested values and bad stored data are handled", () => {
  const s = createSettingsStore();
  const seen = [];
  s.on((k) => seen.push(k));
  s.set("location", { lat: 48.85, lon: 2.35, label: "Paris", allowed: true });
  s.set("location", { lat: 48.85, lon: 2.35, label: "Paris", allowed: true }); // equal: no event
  s.set("camera", { allowed: false, scene: "testcard" });
  s.set("camera", { allowed: true, scene: "nonsense" });
  assert.deepEqual(seen, ["location", "camera", "camera"]);
  assert.equal(s.get("camera").scene, "room");
  const broken = memoryStorage(); broken.setItem(SETTINGS_KEY, "{not json");
  assert.equal(createSettingsStore({ storage: broken }).get("volume"), defaultState().volume);
  assert.deepEqual(sanitize(null), defaultState());
  assert.equal(sanitize({ volume: "loud", wifi: "yes", camera: { scene: "person" } }).camera.scene, "person");
  assert.equal(sanitize({ volume: "loud" }).volume, defaultState().volume);
  s.reset(); assert.equal(s.get("camera").allowed, true);
});

test("the battery drains slowly on battery, charges on the charger, and never reaches 0", () => {
  assert.equal(batteryStep(50, false), 49);
  assert.equal(batteryStep(50, true), 52);
  assert.equal(batteryStep(99, true), 100); assert.equal(batteryStep(100, true), 100);
  assert.equal(batteryStep(1, false), 1);
  let n = 87; for (let i = 0; i < 30; i++) n = batteryStep(n, false);
  assert.equal(n, 57);
});

// ---- pure helpers ----

test("the clock follows each OS's own format", () => {
  const d = new Date(2026, 11, 5, 9, 41, 7);
  assert.deepEqual(clockParts("windows", d), { time: "9:41 AM", date: "12/5/2026", text: "9:41 AM 12/5/2026" });
  assert.deepEqual(clockParts("mac", d), { time: "9:41 AM", date: "Sat Dec 5", text: "Sat Dec 5 9:41 AM" });
  assert.deepEqual(clockParts("linux", d), { time: "09:41", date: "Dec 5", text: "Dec 5  09:41" });
  assert.equal(clockParts("windows", new Date(2026, 0, 1, 0, 5)).time, "12:05 AM");
  assert.equal(clockParts("windows", new Date(2026, 0, 1, 13, 5)).time, "1:05 PM");
  assert.equal(clockParts("linux", new Date(2026, 0, 1, 13, 5)).time, "13:05");
  assert.equal(longDate(d), "Saturday, December 5");
  assert.equal(monthTitle(2026, 11), "December 2026"); assert.equal(monthTitle(2026, 12), "January 2027"); assert.equal(monthTitle(2026, -1), "December 2025");
});

test("the month grid is six full weeks, Sunday first, with today marked once", () => {
  const today = new Date(2026, 11, 5);
  const g = monthGrid(2026, 11, today);
  assert.equal(g.length, 6); assert.ok(g.every((r) => r.length === 7));
  assert.equal(g[0][0].day, 29); assert.equal(g[0][0].inMonth, false); // Nov 29 is the Sunday before Dec 1 (a Tuesday)
  assert.equal(g[0][2].day, 1); assert.equal(g[0][2].inMonth, true);
  const flat = g.flat();
  assert.equal(flat.filter((c) => c.today).length, 1);
  assert.equal(flat.find((c) => c.today).iso, "2026-12-05");
  assert.equal(flat.filter((c) => c.inMonth).length, 31);
  assert.equal(monthGrid(2026, 7, today).flat().filter((c) => c.today).length, 0, "another month has no today");
  assert.equal(monthGrid(2024, 1, today).flat().filter((c) => c.inMonth).length, 29, "leap February");
  assert.equal(monthGrid(2026, 12, today)[0].find((c) => c.inMonth).year, 2027);
});

test("app search ranks name prefixes first and finds words and substrings", () => {
  const apps = [{ id: "calculator", name: "Calculator" }, { id: "calendar", name: "Calendar" }, { id: "camera", name: "Camera" }, { id: "maps", name: "Maps" }, { id: "photos", name: "Photos" }, { id: "photo-booth", name: "Photo Booth" }, { id: "notes", name: "Notes" }];
  assert.deepEqual(matchApps(apps, "cal").map((a) => a.id), ["calculator", "calendar"]);
  assert.deepEqual(matchApps(apps, "booth").map((a) => a.id), ["photo-booth"]);
  assert.deepEqual(matchApps(apps, "ote").map((a) => a.id), ["notes"]);
  assert.deepEqual(matchApps(apps, "  MAP ").map((a) => a.id), ["maps"]);
  assert.deepEqual(matchApps(apps, "zzz"), []);
  assert.equal(matchApps(apps, "").length, apps.length);
});

test("grid keys move by one or a row, and stay put at the edges", () => {
  assert.equal(gridMove(0, "ArrowRight", 6, 11), 1);
  assert.equal(gridMove(5, "ArrowDown", 6, 11), 10);
  assert.equal(gridMove(6, "ArrowDown", 6, 11), 6, "no cell below");
  assert.equal(gridMove(7, "ArrowUp", 6, 11), 1);
  assert.equal(gridMove(0, "ArrowLeft", 6, 11), 0);
  assert.equal(gridMove(10, "ArrowRight", 6, 11), 10);
  assert.equal(gridMove(-1, "ArrowRight", 6, 11), 0);
  assert.equal(gridMove(3, "End", 6, 11), 10); assert.equal(gridMove(3, "Home", 6, 11), 0);
  assert.equal(gridMove(0, "ArrowRight", 6, 0), -1);
});

test("small formatters", () => {
  const now = Date.now();
  assert.equal(ago(now - 5000, now), "Just now"); assert.equal(ago(now - 120000, now), "2 min ago"); assert.equal(ago(now - 3 * 3600000, now), "3 h ago");
  assert.equal(batteryText(87.4, false), "87%"); assert.equal(batteryText(40, true), "40%, charging");
  assert.equal(volumeKind(0, false), "mute"); assert.equal(volumeKind(50, true), "mute"); assert.equal(volumeKind(20, false), "low"); assert.equal(volumeKind(80, false), "high");
});

test("the wallpaper list matches the frame's artwork and the accents are valid colours", async () => {
  const frame = await import(new URL("../../sim/desktop-frame.mjs", import.meta.url).href);
  assert.deepEqual(WALLPAPERS.map((w) => w.id), frame.WALLPAPER_IDS);
  assert.equal(WALLPAPERS[0].id, "default");
  const css = frame.renderDesktop({ os: "windows" }).css;
  for (const w of WALLPAPERS.filter((x) => x.id !== "default")) assert.ok(css.includes(`[data-wallpaper="${w.id}"] .sd-wallpaper{background:`), `${w.id} has artwork`);
  for (const a of ACCENTS) assert.ok(a.color === "" || /^#[0-9a-f]{6}$/i.test(a.color), a.id);
  assert.ok(WALLPAPERS.length >= 6);
});

// ---- system windows on the host ----

test("a system window holds a plain element, is listed apart from the app's windows, and cleans up when it closes", async () => {
  const t = makeHost({ os: "windows" });
  assert.equal(t.host.system, null, "the fake DOM cannot draw the layer, so there is none");
  t.host.windows.create({ title: "Notes" });
  let mounted = null, unmounted = 0;
  const info = t.host.windows.createSystem({ id: "sys-files", title: "Files", appId: "files", icon: '<svg viewBox="0 0 24 24"></svg>', width: 500, height: 300, mount(el) { mounted = el; el.setAttribute("data-mounted", "yes"); return () => { unmounted++; }; } });
  assert.equal(info.id, "sys-files"); assert.equal(info.system, true); assert.equal(info.appId, "files");
  assert.equal(mounted.getAttribute("data-mounted"), "yes"); assert.equal(mounted.localName, "div");
  assert.notEqual(mounted.localName, "iframe");
  assert.deepEqual(t.host.windows.list().map((w) => w.id), ["main"], "the app's windows only");
  assert.deepEqual(t.host.windows.list({ system: true }).map((w) => w.id), ["main", "sys-files"]);
  assert.equal(t.host.windows.get("sys-files").system, true);
  assert.equal(t.host.windows.get("main").system, undefined);
  assert.equal(t.host.windows.frameOf("sys-files"), null);
  assert.match(t.host.describe(), /sys-files "Files" \(system app\)/);
  // same chrome and controls as any window
  const el = t.parts("window").find((w) => w.getAttribute("data-window-id") === "sys-files");
  assert.ok(el && t.part("window-title-bar", el));
  assert.equal(el.getAttribute("data-focused"), "true");
  t.host.windows.setBounds("sys-files", { x: 50, y: 60 });
  assert.equal(t.host.windows.get("sys-files").x, 50);
  t.host.windows.minimize("sys-files"); assert.equal(t.host.windows.get("sys-files").minimized, true);
  t.host.windows.restore("sys-files");
  await t.host.windows.close("sys-files");
  assert.equal(t.host.windows.get("sys-files"), null); assert.equal(unmounted, 1);
});

test("system windows do not count as the app's windows: window-all-closed, quit and the first window's id", async () => {
  const t = makeHost({ os: "linux" });
  let allClosed = 0;
  t.host.on("window-all-closed", () => allClosed++);
  const sys = t.host.windows.createSystem({ id: "sys-notes", title: "Notes", appId: "notes", mount() {} });
  assert.equal(sys.id, "sys-notes");
  const first = t.host.windows.create({ title: "App" });
  assert.equal(first.id, "main", "a system window opened first does not take the id main");
  await t.host.windows.close("sys-notes");
  assert.equal(allClosed, 0, "closing a system window is not the app's last window");
  const again = t.host.windows.createSystem({ id: "sys-notes", title: "Notes", appId: "notes", mount() {} });
  assert.ok(again);
  await t.host.windows.close("main");
  assert.equal(allClosed, 1, "the app's last window closed while a system window is open");
  const ok = await t.host.windows.closeAll();
  assert.equal(ok, true);
  assert.ok(t.host.windows.get("sys-notes"), "closeAll asks the app's windows only");
});

test("a mount that throws is logged, and the window stays", () => {
  const t = makeHost();
  t.host.windows.createSystem({ id: "sys-bad", title: "Bad", appId: "bad", mount() { throw new Error("boom"); } });
  assert.ok(t.host.windows.get("sys-bad"));
  assert.ok(t.host.log().some((e) => e.kind === "window.error" && e.detail.message === "boom"));
});

test("the system files exist where the seam says", () => {
  for (const f of ["types.ts", "index.ts", "settings-store.ts"]) assert.ok(existsSync(new URL(`../src/system/${f}`, import.meta.url)), f);
});
