// The desktop frame: slots, window chrome, menus, escaping, the stylesheet and the clock script. No browser needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { DESKTOP_SKINS, renderDesktop, desktopChrome, desktopStatusScript, formatClock, formatAccelerator } from "./desktop-frame.mjs";

const OSES = ["windows", "mac", "linux"];
const win = (os, extra = {}) => desktopChrome.windowHtml({ os, id: "main", title: "Notes", focused: true, maximized: false, ...extra });
const MENU = [{ label: "File", submenu: [{ label: "Save", accelerator: "CmdOrCtrl+S" }] }, { type: "separator" }, { label: "Hidden", visible: false }, { label: "Edit" }];

// Every data-part and sd- class the contract names.
const PARTS = ["desktop", "menu-bar", "windows", "window", "window-title-bar", "window-title", "window-menu", "window-content", "window-button", "taskbar", "dock", "taskbar-item", "tray", "tray-item", "overlay", "dialog", "menu", "toast"];
const CLASSES = ["sd-window", "sd-titlebar", "sd-dialog", "sd-file-list", "sd-file-row", "sd-button", "sd-button-primary", "sd-menu", "sd-menu-item", "sd-menu-sep", "sd-toast", "sd-tray-item", "sd-taskbar-item"];

for (const os of OSES) test(`${os}: the desktop has every slot and the root attributes`, () => {
  const f = renderDesktop({ os, dark: true, app: "Notes" });
  assert.equal(f.width, 1280);
  assert.equal(f.height, 800);
  assert.match(f.html, new RegExp(`data-part="desktop" data-os="${os}" data-dark="true"`));
  for (const part of ["menu-bar", "windows", "tray", "overlay", "clock", "wallpaper"]) assert.ok(f.html.includes(`data-part="${part}"`), `${part} slot`);
  const bar = DESKTOP_SKINS[os].bar === "dock" ? "dock" : "taskbar";
  assert.ok(f.html.includes(`data-part="${bar}"`), `${bar} slot`);
  assert.ok(!f.html.includes(`data-part="${bar === "dock" ? "taskbar" : "dock"}"`), "only one of taskbar and dock");
  assert.match(f.html, /data-part="clock-time">\d/);
  assert.match(renderDesktop({ os }).html, /data-dark="false"/);
});

test("the skin table describes each OS", () => {
  const { windows, mac, linux } = DESKTOP_SKINS;
  for (const s of [windows, mac, linux]) { assert.equal(s.width, 1280); assert.equal(s.height, 800); assert.ok(s.font.includes("system-ui") || s.font.includes("sans-serif")); assert.ok(s.titleBar > 0 && s.radius > 0); }
  assert.deepEqual([windows.buttons, mac.buttons, linux.buttons], ["right", "left", "right"]);
  assert.deepEqual([windows.menu, mac.menu, linux.menu], ["window", "global", "window"]);
  assert.deepEqual([windows.bar, mac.bar, linux.bar], ["taskbar", "dock", "panel"]);
  assert.deepEqual([windows.dialogButtons, mac.dialogButtons, linux.dialogButtons], ["primary-first", "primary-last", "primary-last"]);
  assert.notDeepEqual(windows.colors.light, windows.colors.dark);
});

for (const os of OSES) test(`${os}: window buttons are real buttons with names, on the right side`, () => {
  const h = win(os);
  const buttons = [...h.matchAll(/<button type="button" class="sd-window-button" data-part="window-button" data-action="(\w+)" aria-label="([^"]+)"><\/button>/g)];
  assert.equal(buttons.length, 3);
  assert.deepEqual(buttons.map((b) => b[1]).sort(), ["close", "maximize", "minimize"]);
  for (const b of buttons) assert.ok(b[2].length > 3);
  const iButtons = h.indexOf('data-part="window-buttons"'), iTitle = h.indexOf('data-part="window-title"');
  if (DESKTOP_SKINS[os].buttons === "left") assert.ok(iButtons < iTitle, "buttons before the title");
  else assert.ok(iButtons > iTitle, "buttons after the title");
  assert.equal(buttons[0][1], os === "mac" ? "close" : "minimize");
  assert.equal(buttons[2][1], os === "mac" ? "maximize" : "close");
});

test("a window carries the contract attributes and an empty content slot", () => {
  const h = win("windows", { id: "w2", focused: false, maximized: true });
  assert.match(h, /data-part="window" data-window-id="w2"/);
  assert.match(h, /data-focused="false" data-maximized="true" data-minimized="false"/);
  assert.match(h, /data-part="window-title-bar"/);
  assert.match(h, /<div class="sd-window-content" data-part="window-content"><\/div>/);
  assert.match(h, /aria-label="Restore window"/);
  assert.match(win("windows"), /aria-label="Maximize window"/);
  assert.equal([...win("mac").matchAll(/data-part="resize-edge"/g)].length, 8);
  assert.match(win("windows", { minimized: true }), /data-minimized="true"/);
});

test("mac has a global menu bar and no in-window menu; windows and linux are the reverse", () => {
  assert.ok(!win("mac", { menu: MENU }).includes('data-part="window-menu"'));
  assert.equal(desktopChrome.menuBarHtml("windows", "Notes", MENU), "");
  assert.equal(desktopChrome.menuBarHtml("linux", "Notes", MENU), "");
  const bar = desktopChrome.menuBarHtml("mac", "Notes", MENU);
  assert.match(bar, /role="menubar"/);
  assert.match(bar, /sd-menubar-app[^>]*>Notes</);
  assert.deepEqual([...bar.matchAll(/data-part="menu-bar-item" data-item-id="([^"]+)"/g)].map((m) => m[1]), ["app", "File", "Edit"]);
  for (const os of ["windows", "linux"]) {
    const h = win(os, { menu: MENU });
    assert.match(h, /data-part="window-menu" role="menubar"/);
    assert.deepEqual([...h.matchAll(/data-part="window-menu-item" data-item-id="([^"]+)"/g)].map((m) => m[1]), ["File", "Edit"], "separators and hidden items are left out");
    assert.match(win(os), /data-part="window-menu"[^>]*><\/div>/, "slot is there even with no menu");
  }
});

test("titles, labels and ids are HTML-escaped", () => {
  const evil = `<img src=x onerror="alert(1)"> & 'q'`;
  for (const os of OSES) {
    const h = win(os, { id: `a"b`, title: evil, menu: [{ label: evil }] });
    assert.ok(!h.includes("<img"));
    assert.ok(!h.includes('onerror="'));
    assert.ok(h.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;q&#39;"));
    assert.ok(h.includes('data-window-id="a&quot;b"'));
  }
  assert.ok(!desktopChrome.menuBarHtml("mac", evil, [{ label: evil }]).includes("<img"));
  assert.ok(!desktopChrome.taskbarItemHtml({ os: "mac", id: "x", title: evil, focused: false, minimized: false }).includes("<img"));
  assert.ok(!desktopChrome.trayItemHtml({ id: "t", tooltip: evil, title: evil }).includes("<img"));
  assert.ok(!renderDesktop({ os: "mac", app: evil }).html.includes("<img"));
});

test("frameless windows have no title bar, buttons or menu but keep the content slot", () => {
  const h = win("windows", { frameless: true, menu: MENU });
  assert.ok(!h.includes("window-title-bar") && !h.includes("window-button") && !h.includes("window-menu"));
  assert.match(h, /data-frameless="true"/);
  assert.match(h, /data-part="window-content"/);
});

test("taskbar items and tray items are real buttons with names and state", () => {
  const t = desktopChrome.taskbarItemHtml({ os: "windows", id: "main", title: "Notes", focused: true, minimized: false });
  assert.match(t, /^<button type="button" class="sd-taskbar-item" data-part="taskbar-item" data-window-id="main" data-focused="true" data-minimized="false" aria-label="Notes" aria-pressed="true"/);
  assert.match(desktopChrome.taskbarItemHtml({ os: "mac", id: "m", title: "Mail", focused: false, minimized: true }), /data-focused="false" data-minimized="true"[^>]*aria-pressed="false"/);
  const tray = desktopChrome.trayItemHtml({ id: "sync", tooltip: "Sync is on", title: "3" });
  assert.match(tray, /^<button type="button" class="sd-tray-item" data-part="tray-item" data-tray-id="sync" aria-label="Sync is on"/);
  assert.ok(tray.includes('class="sd-tray-title">3<'));
  assert.match(desktopChrome.trayItemHtml({ id: "only-id", tooltip: "" }), /aria-label="only-id"/);
});

test("desktopChrome has exactly the four contract functions", () => {
  assert.deepEqual(Object.keys(desktopChrome).sort(), ["menuBarHtml", "taskbarItemHtml", "trayItemHtml", "windowHtml"]);
});

test("the stylesheet mentions every contract data-part and sd- class", () => {
  const { css } = renderDesktop({ os: "windows" });
  for (const p of PARTS) assert.ok(css.includes(`[data-part="${p}"]`), `data-part ${p}`);
  for (const c of CLASSES) assert.ok(css.includes(`.${c}`), `class ${c}`);
  for (const os of OSES) { assert.ok(css.includes(`[data-os="${os}"]`)); assert.ok(css.includes(`[data-os="${os}"][data-dark="true"]`)); }
  assert.equal(renderDesktop({ os: "mac", dark: true }).css, css, "one stylesheet for every OS and mode");
});

test("the stylesheet is well formed and every variable it uses is defined", () => {
  const { css } = renderDesktop();
  assert.equal(css.split("{").length, css.split("}").length);
  assert.ok(!/undefined|NaN|\[object/.test(css));
  const defined = new Set(["--sd-hue", ...[...css.matchAll(/(--sd-[a-z-]+):/g)].map((m) => m[1])]); // --sd-hue is set inline by the markup
  for (const m of css.matchAll(/var\((--sd-[a-z-]+)\)/g)) assert.ok(defined.has(m[1]), `${m[1]} is defined`);
});

test("dark and light differ, for every OS", () => {
  const { css } = renderDesktop();
  for (const os of OSES) {
    const { light, dark } = DESKTOP_SKINS[os].colors;
    assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort());
    for (const k of ["bg", "fg", "title", "menuBg", "wallpaper"]) assert.notEqual(light[k], dark[k], `${os} ${k}`);
    const lightRule = css.match(new RegExp(`\\[data-os="${os}"\\]\\{([^}]*)\\}`))[1];
    const darkRule = css.match(new RegExp(`\\[data-os="${os}"\\]\\[data-dark="true"\\]\\{([^}]*)\\}`))[1];
    assert.ok(lightRule.includes(`--sd-bg:${light.bg}`));
    assert.ok(darkRule.includes(`--sd-bg:${dark.bg}`));
    assert.notEqual(lightRule, darkRule);
  }
});

test("dialog buttons follow each OS's order, toasts use each OS's corner", () => {
  const { css } = renderDesktop();
  const has = (s) => css.includes(s);
  assert.ok(has('[data-os="windows"] .sd-dialog-buttons .sd-button-primary{order:-1}'));
  assert.ok(has('[data-os="mac"] .sd-dialog-buttons .sd-button-primary{order:1}'));
  assert.ok(has('[data-os="linux"] .sd-dialog-buttons .sd-button-primary{order:1}'));
  assert.ok(has('[data-os="windows"] .sd-toasts{right:12px;bottom:60px'));
  assert.ok(has('[data-os="mac"] .sd-toasts{right:12px;top:34px'));
  assert.ok(has('[data-os="linux"] .sd-toasts{left:50%;top:38px'));
});

test("the stylesheet covers window states, menu states, dialog kinds, resize edges and focus rings", () => {
  const { css } = renderDesktop();
  for (const s of ['[data-focused="true"]', '[data-maximized="true"]', '[data-minimized="true"]', '[data-frameless="true"]', '[aria-disabled="true"]', '[aria-checked="true"]', '[aria-haspopup="menu"]',
    '[data-kind="message"]', '[data-kind="open"]', '[data-kind="save"]', '.sd-dialog-icon[data-type="error"]', '.sd-dialog-places', '.sd-dialog-path', '.sd-dialog-filename', '.sd-dialog-filter',
    '.sd-menu-accel', '.sd-menubar-item', '[data-edge="n"]', '[data-edge="se"]', ":focus-visible", '[data-action="close"]', ".sd-window-button"]) assert.ok(css.includes(s), s);
});

test("accelerators are shown the way each OS shows them", () => {
  assert.equal(formatAccelerator("CmdOrCtrl+S", "mac"), "⌘S");
  assert.equal(formatAccelerator("CmdOrCtrl+Shift+S", "windows"), "Ctrl+Shift+S");
  assert.equal(formatAccelerator("Alt+F4", "linux"), "Alt+F4");
  assert.equal(formatAccelerator("CmdOrCtrl+Shift+z", "mac"), "⌘⇧Z");
  assert.equal(formatAccelerator("", "mac"), "");
});

test("the clock follows each OS and the status script keeps it live", () => {
  const d = new Date(2026, 11, 5, 15, 7);
  assert.deepEqual(formatClock("windows", d), { time: "3:07 PM", date: "12/5/2026" });
  assert.deepEqual(formatClock("mac", d), { time: "3:07 PM", date: "Sat Dec 5" });
  assert.deepEqual(formatClock("linux", d), { time: "15:07", date: "Dec 5" });
  const nodes = { time: { textContent: "" }, date: { textContent: "" }, clock: { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } } };
  let os = "windows", timers = 0, observed = null;
  const root = {
    getAttribute: (k) => (k === "data-os" ? os : null),
    querySelector: (q) => (q.includes("clock-time") ? nodes.time : q.includes("clock-date") ? nodes.date : q.includes('"clock"') ? nodes.clock : null),
  };
  const ctx = { document: { querySelector: () => root }, setInterval: (fn, ms) => { timers++; assert.equal(ms, 1000); }, MutationObserver: class { constructor(cb) { observed = cb; } observe() {} }, Date };
  vm.runInNewContext(desktopStatusScript(), ctx);
  assert.equal(timers, 1);
  assert.match(nodes.time.textContent, /^\d{1,2}:\d{2} (AM|PM)$/);
  assert.match(nodes.date.textContent, /^\d{1,2}\/\d{1,2}\/\d{4}$/);
  os = "linux"; observed();
  assert.match(nodes.time.textContent, /^\d{2}:\d{2}$/, "switching OS changes the format at once");
  assert.ok(nodes.clock.attrs.title.includes(nodes.time.textContent));
  assert.ok(!/\bimport\b/.test(desktopStatusScript()));
});

test("no imports, so the browser can load the file as is", () => {
  const src = readFileSync(new URL("./desktop-frame.mjs", import.meta.url), "utf8");
  assert.ok(!/^\s*import\b/m.test(src));
  assert.ok(!/\bimport\s*\(/.test(src));
  assert.ok(!/\brequire\s*\(/.test(src));
});

test("package.json exports and packs the two files", () => {
  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  assert.deepEqual(pkg.exports["./desktop-frame.mjs"], { types: "./desktop-frame.d.mts", default: "./desktop-frame.mjs" });
  assert.ok(pkg.files.includes("desktop-frame.mjs") && pkg.files.includes("desktop-frame.d.mts"));
});

// ---- the system layer: shell slots, the shared look of the system apps, wallpapers, app icons ----

test("the desktop has the slots the system layer fills, and the clock is a button", () => {
  for (const os of OSES) {
    const f = renderDesktop({ os });
    for (const p of ["sys-icons", "sys-full", "sys-flyouts", "sys-lock", "sys-screen", "start", "panel", "bar"]) assert.ok(f.html.includes(`data-part="${p}"`), `${os} ${p}`);
    assert.match(f.html, /<button type="button" class="sd-clock" data-part="clock" aria-label="Date and time">/);
  }
});

test("the stylesheet skins every shell surface and the shared system-app look, per OS", () => {
  const { css } = renderDesktop();
  for (const c of ["sd-sys-btn", "sd-sys-input", "sd-sys-list", "sd-sys-sidebar", "sd-sys-toolbar", "sd-sys-app"]) assert.ok(css.includes(`.${c}`), `.${c}`);
  for (const c of ["sd-sys-start", "sd-sys-qs", "sd-sys-calfly", "sd-sys-cc", "sd-sys-launchpad", "sd-sys-overview", "sd-sys-sysm", "sd-sys-dicon", "sd-sys-tile", "sd-sys-slider", "sd-sys-day", "sd-sys-notif", "sd-sys-lock"]) assert.ok(css.includes(`.${c}`), `.${c}`);
  assert.match(css, /\[data-os="windows"\] \.sd-sys-start \{/);
  assert.match(css, /\[data-os="mac"\] \.sd-sys-launchpad \{/);
  assert.match(css, /\[data-os="linux"\] \.sd-sys-overview \{/);
  assert.ok(css.includes("backdrop-filter"), "translucent panels");
  assert.match(css, /@supports not \(backdrop-filter:blur\(1px\)\)/, "solid fallback");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /\.sd-sys-slider::-webkit-slider-thumb/);
  assert.ok(css.includes(".sd-sys-app {"), "the app root has its own background and colour");
  assert.ok(!/@(win|mac|lin|dark|all|root)\b/.test(css), "no unexpanded tokens");
  for (const k of ["flyout", "tile", "tileHover", "hair", "ov", "foot"]) for (const os of OSES) for (const m of ["light", "dark"]) assert.ok(DESKTOP_SKINS[os].colors[m][k], `${os} ${m} ${k}`);
});

test("every built-in wallpaper has its own artwork and dark mode dims it", async () => {
  const frame = await import("./desktop-frame.mjs");
  const { css } = renderDesktop();
  assert.equal(frame.WALLPAPER_IDS[0], "default");
  assert.ok(frame.WALLPAPER_IDS.length >= 6);
  for (const id of frame.WALLPAPER_IDS.filter((x) => x !== "default")) assert.ok(css.includes(`[data-wallpaper="${id}"] .sd-wallpaper{background:`), id);
  assert.ok(!css.includes("url("), "no image files: shapes and gradients only");
  assert.match(css, /\[data-dark="true"\]\[data-wallpaper\]:not\(\[data-wallpaper="default"\]\) \.sd-wallpaper\{filter:brightness/);
});

test("system apps get an icon tile in the taskbar item and the window title bar", () => {
  const icon = '<svg viewBox="0 0 24 24"><path d="M1 1"/></svg>';
  const t = desktopChrome.taskbarItemHtml({ os: "mac", id: "sys-files", title: "Files", focused: false, minimized: false, icon, appId: "files" });
  assert.match(t, /data-app-id="files"/);
  assert.match(t, /<span class="sd-taskbar-icon sd-sys-icon" aria-hidden="true"><svg/);
  const plain = desktopChrome.taskbarItemHtml({ os: "mac", id: "main", title: "Notes", focused: false, minimized: false });
  assert.ok(!plain.includes("data-app-id") && plain.includes("sd-taskbar-icon\" aria-hidden=\"true\" style=\"--sd-hue"));
  const w = desktopChrome.windowHtml({ os: "windows", id: "sys-files", title: "Files", focused: true, maximized: false, icon });
  assert.match(w, /class="sd-window-icon sd-sys-win-icon" aria-hidden="true"><svg/);
  assert.ok(!desktopChrome.taskbarItemHtml({ os: "mac", id: "x", title: "T", focused: false, minimized: false, icon: undefined }).includes("sd-sys-icon"));
});
