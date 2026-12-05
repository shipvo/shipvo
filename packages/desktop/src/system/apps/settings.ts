// Settings: System, Personalisation, Network, Sound, Display, Privacy, Date & time, Battery. Everything writes to the shared system state.
import type { SystemApp, SystemAppContext, SystemState } from "../types.ts";
import { ACCENTS, WALLPAPERS } from "../wallpapers.ts";
import { OS_LABEL, appIcon, boot, clear, ensureStyles, h, ico, pad2, segmented, toggle } from "./kit.ts";
import { SCENES, type Scene, drawScene } from "../device/scenes.ts";

export const CITIES: { label: string; lat: number; lon: number }[] = [
  { label: "London, United Kingdom", lat: 51.5074, lon: -0.1278 }, { label: "New York, United States", lat: 40.7128, lon: -74.006 },
  { label: "Lagos, Nigeria", lat: 6.5244, lon: 3.3792 }, { label: "Paris, France", lat: 48.8566, lon: 2.3522 },
  { label: "Mumbai, India", lat: 19.076, lon: 72.8777 }, { label: "Tokyo, Japan", lat: 35.6762, lon: 139.6503 },
  { label: "Sydney, Australia", lat: -33.8688, lon: 151.2093 }, { label: "Sao Paulo, Brazil", lat: -23.5505, lon: -46.6333 },
];
export const WALL_SWATCH: Record<string, string> = {
  default: "linear-gradient(135deg,#3b82f6,#1e3a8a)", aurora: "linear-gradient(160deg,#0b1d3a,#1f9d8a 55%,#8a5cf0)", dunes: "linear-gradient(180deg,#f3c58a,#c98a4b 70%,#a96a3a)",
  midnight: "radial-gradient(1.5px 1.5px at 20% 30%,#fff,transparent),radial-gradient(1.5px 1.5px at 70% 55%,#cfe3ff,transparent),linear-gradient(180deg,#0a0f24,#1c2447)", meadow: "linear-gradient(180deg,#9fd3f5,#cbeaff 45%,#3f9a4a 46%,#2f7d3a)",
  peaks: "linear-gradient(180deg,#f2b27a,#ffeed3 55%,#7e6f9a 56%,#3c3f6e)", bloom: "linear-gradient(135deg,#ff6ea5,#ffbe5a 55%,#aa78ff)", paper: "linear-gradient(180deg,#f6f4ef,#e7e3d9)",
};

type PageId = "system" | "personalization" | "network" | "sound" | "display" | "privacy" | "datetime" | "battery";
const PAGES: { id: PageId; label: string; glyph: string }[] = [
  { id: "system", label: "System", glyph: "info" }, { id: "personalization", label: "Personalisation", glyph: "palette" }, { id: "network", label: "Network", glyph: "wifi" },
  { id: "sound", label: "Sound", glyph: "volume" }, { id: "display", label: "Display", glyph: "display" }, { id: "privacy", label: "Privacy", glyph: "shield" },
  { id: "datetime", label: "Date & time", glyph: "clock" }, { id: "battery", label: "Battery", glyph: "battery" },
];
const ALIAS: Record<string, PageId> = { about: "system", system: "system", personalization: "personalization", personalisation: "personalization", network: "network", sound: "sound", display: "display", camera: "privacy", location: "privacy", privacy: "privacy", datetime: "datetime", battery: "battery" };

function mount(el: HTMLElement, ctx: SystemAppContext, args?: Record<string, unknown>): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "settings");
  const S = ctx.settings; const host = ctx.host;
  let page: PageId = ALIAS[String(args?.page ?? "")] ?? "system";
  let focusSection = typeof args?.page === "string" && (args.page === "camera" || args.page === "location") ? args.page : "";
  let stopPreview: (() => void) | null = null;
  const nav = h("nav", { class: "sa-side sa-set-side", "data-part": "sidebar", "aria-label": "Settings pages" });
  const content = h("main", { class: "sa-set-content", "data-part": "page", tabindex: "-1" });
  b.root.append(nav, content);

  // ---- small builders ----
  const row = (label: string, desc: string | null, control: Node | null, part?: string) =>
    h("div", { class: "sa-set-row", "data-part": part ?? "setting" }, h("div", { class: "sa-set-label" }, h("span", { class: "sa-set-name", text: label }), desc ? h("span", { class: "sa-dim", text: desc }) : null), control ? h("div", { class: "sa-set-ctl" }, control) : null);
  const group = (title: string | null, ...rows: Node[]) => h("section", { class: "sa-set-group", "aria-label": title ?? undefined }, title ? h("h3", { class: "sa-set-h3", text: title }) : null, h("div", { class: "sa-set-card" }, ...rows));
  const slider = (label: string, part: string, value: number, min: number, max: number, on: (v: number) => void) => {
    const inp = h("input", { type: "range", class: "sa-range", "data-part": part, "aria-label": label, min: String(min), max: String(max), step: "1", value: String(value) }) as HTMLInputElement;
    inp.value = String(value);
    const val = h("span", { class: "sa-range-val", text: `${value}%` });
    const paintV = () => { inp.style.setProperty("--val", `${((Number(inp.value) - min) / (max - min)) * 100}%`); val.textContent = `${inp.value}%`; };
    inp.addEventListener("input", () => { paintV(); on(Number(inp.value)); });
    paintV();
    return h("div", { class: "sa-range-wrap" }, inp, val);
  };
  const text = (label: string, part: string, value: string, on: (v: string) => void, max = 40) => {
    const inp = h("input", { class: "sa-input", "data-part": part, "aria-label": label, maxlength: String(max), value, spellcheck: "false" }) as HTMLInputElement;
    inp.value = value;
    inp.addEventListener("change", () => { if (inp.value.trim()) on(inp.value.trim()); else inp.value = value; });
    return inp;
  };
  const sw = (label: string, part: string, value: boolean, on: (v: boolean) => void) => toggle({ label, part, value, onchange: on });
  const title = (t: string) => h("h2", { class: "sa-set-title", "data-part": "page-title", text: t });

  // ---- pages ----
  function pSystem(): Node[] {
    const os = ctx.os();
    return [title("System"),
      h("div", { class: "sa-set-hero" }, h("span", { class: "sa-avatar", "aria-hidden": "true", text: (S.get("userName")[0] ?? "A").toUpperCase() }), h("div", {}, h("strong", { text: S.get("userName") }), h("div", { class: "sa-dim", text: S.get("deviceName") }))),
      group("Device", row("Device name", "Shown in the terminal and the About page.", text("Device name", "device-name", S.get("deviceName"), (v) => S.set("deviceName", v))),
        row("User name", null, text("User name", "user-name", S.get("userName"), (v) => { S.set("userName", v); paint(); }))),
      group("About", h("div", { class: "sa-set-about", "data-part": "about" },
        h("p", { class: "sa-set-sim", "data-part": "simulated-note" }, ico("info", 16), h("span", { text: `This is a simulated ${OS_LABEL[os]} desktop drawn by Shipvo. It is not a real computer: the file system, the camera, the location and the battery are all stand-ins, and every action is logged.` })),
        dl([["Skin", OS_LABEL[os]], ["Theme", host.dark ? "Dark" : "Light"], ["Display", `${(el.ownerDocument.defaultView as Window | null)?.innerWidth ?? "?"} x ${(el.ownerDocument.defaultView as Window | null)?.innerHeight ?? "?"} browser window`],
          ["Locale", host.locale], ["Online", host.online ? "Yes" : "No"], ["App", host.app || "(none)"]]))),
    ];
  }
  function dl(items: [string, string][]) { const d = h("dl", { class: "sa-dl" }); for (const [k, v] of items) d.append(h("dt", { text: k }), h("dd", { text: v })); return d; }

  function pPersonal(): Node[] {
    const dark = host.dark;
    const themeSeg = segmented<"light" | "dark">({ label: "Theme", part: "theme", value: dark ? "dark" : "light", options: [{ value: "light", label: "Light", icon: "sun" }, { value: "dark", label: "Dark", icon: "moon" }], onchange: (v) => { host.theme.set(v); ctx.record("system.settings.theme", { theme: v }); } });
    const acc = S.get("accent");
    const accents = h("div", { class: "sa-swatches", role: "radiogroup", "aria-label": "Accent colour", "data-part": "accent" },
      ...ACCENTS.map((a) => h("button", { type: "button", role: "radio", class: "sa-swatch", "data-part": "accent-swatch", "data-accent": a.id, "aria-label": a.label, title: a.label, "aria-checked": String((a.color || "") === acc), style: a.color ? `--sw:${a.color}` : "--sw:var(--sd-accent,#2f6fe4)", onclick: () => { S.set("accent", a.color); ctx.record("system.settings.accent", { accent: a.id }); paint(); } }, a.color ? null : h("span", { class: "sa-swatch-auto", text: "A" }))));
    const cur = S.get("wallpaper");
    const walls = h("div", { class: "sa-walls", role: "radiogroup", "aria-label": "Wallpaper", "data-part": "wallpaper" },
      ...WALLPAPERS.map((w) => h("button", { type: "button", role: "radio", class: "sa-wall", "data-part": "wallpaper-tile", "data-wallpaper": w.id, "aria-label": w.label, "aria-checked": String(w.id === cur), onclick: () => { S.set("wallpaper", w.id); ctx.record("system.settings.wallpaper", { wallpaper: w.id }); paint(); } },
        h("span", { class: "sa-wall-img", style: `background:${WALL_SWATCH[w.id] ?? WALL_SWATCH.default}` }), h("span", { class: "sa-wall-name", text: w.label }))));
    return [title("Personalisation"), group("Appearance", row("Theme", "Light or dark. Apps that follow the system theme change with it.", themeSeg), row("Accent colour", null, accents)), group("Wallpaper", h("div", { class: "sa-set-pad" }, walls))];
  }

  function pNetwork(): Node[] {
    const online = S.get("wifi") && !S.get("airplane");
    return [title("Network"),
      h("p", { class: `sa-set-status ${online ? "sa-ok" : "sa-bad"}`, "data-part": "network-status", role: "status" }, ico(online ? "wifi" : "airplane", 16), h("span", { text: online ? "Connected. navigator.onLine is true in the app." : "Offline. navigator.onLine is false in the app and it received an offline event." })),
      group(null,
        row("Wi-Fi", S.get("airplane") ? "Off while Airplane mode is on." : "A simulated network. There is no real connection change.", sw("Wi-Fi", "wifi", S.get("wifi"), (v) => { S.set("wifi", v); paint(); })),
        row("Airplane mode", "Turns every radio off.", sw("Airplane mode", "airplane", S.get("airplane"), (v) => { S.set("airplane", v); paint(); })),
        row("Bluetooth", null, sw("Bluetooth", "bluetooth", S.get("bluetooth") && !S.get("airplane"), (v) => { S.set("bluetooth", v); })))];
  }
  function pSound(): Node[] {
    return [title("Sound"), group(null,
      row("Output volume", "A setting only: the simulator plays no sound.", slider("Volume", "volume", S.get("volume"), 0, 100, (v) => { S.set("volume", v); if (S.get("muted") && v > 0) { S.set("muted", false); } })),
      row("Mute", null, sw("Mute", "mute", S.get("muted"), (v) => S.set("muted", v))))];
  }
  function pDisplay(): Node[] {
    return [title("Display"), group(null,
      row("Brightness", "Dims the whole desktop.", slider("Brightness", "brightness", S.get("brightness"), 5, 100, (v) => S.set("brightness", v))),
      row("Night light", "Warms the screen colours.", sw("Night light", "night-light", S.get("nightLight"), (v) => S.set("nightLight", v))),
      row("Focus (do not disturb)", null, sw("Focus", "focus", S.get("focus"), (v) => S.set("focus", v))))];
  }
  function pPrivacy(): Node[] {
    const cam = S.get("camera"); const loc = S.get("location");
    const sceneSeg = segmented<Scene>({ label: "Camera scene", part: "camera-scene", value: cam.scene, options: SCENES.map((s) => ({ value: s.id, label: s.label })), onchange: (v) => S.set("camera", { ...S.get("camera"), scene: v }) });
    const prev = h("canvas", { class: "sa-set-preview", width: "320", height: "180", "data-part": "camera-preview", role: "img", "aria-label": "Preview of the simulated camera scene" }) as HTMLCanvasElement;
    const g = prev.getContext("2d"); const t0 = performance.now(); let raf = 0;
    const loop = (n: number) => { if (g && S.get("camera").allowed) drawScene(g, S.get("camera").scene, n - t0, 320, 180); else if (g) { g.fillStyle = "#222"; g.fillRect(0, 0, 320, 180); } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop); stopPreview = () => cancelAnimationFrame(raf);
    const setLoc = (patch: Partial<SystemState["location"]>) => { S.set("location", { ...S.get("location"), ...patch }); };
    const presets = h("select", { class: "sa-select", "data-part": "location-preset", "aria-label": "City preset", onchange: (e: Event) => { const c = CITIES[Number((e.target as HTMLSelectElement).value)]; if (c) { setLoc({ lat: c.lat, lon: c.lon, label: `${c.label} (simulated)` }); paint(); } } },
      h("option", { value: "", text: "Choose a city..." }), ...CITIES.map((c, i) => h("option", { value: String(i), text: c.label }))) as HTMLSelectElement;
    const num = (label: string, part: string, v: number, lo: number, hi: number, key: "lat" | "lon") => {
      const i = h("input", { class: "sa-input sa-num", type: "number", step: "0.0001", min: String(lo), max: String(hi), "data-part": part, "aria-label": label, value: String(v) }) as HTMLInputElement; i.value = String(v);
      i.addEventListener("change", () => { const n = Number(i.value); if (Number.isFinite(n)) setLoc({ [key]: Math.min(hi, Math.max(lo, n)) } as never); paint(); }); return i;
    };
    const out = [title("Privacy"),
      h("div", { "data-section": "camera" }, group("Camera",
        row("Allow camera access", "Apps asking for the camera get the simulated feed. Off gives NotAllowedError.", sw("Allow camera access", "camera-allowed", cam.allowed, (v) => S.set("camera", { ...S.get("camera"), allowed: v }))),
        row("Scene", "Which mocked picture the camera shows.", sceneSeg), h("div", { class: "sa-set-pad sa-center" }, prev, h("div", { class: "sa-note-line sa-dim", text: "Simulated camera" })))),
      h("div", { "data-section": "location" }, group("Location",
        row("Allow location access", "Apps asking for the position get the coordinates below. Off gives PERMISSION_DENIED.", sw("Allow location access", "location-allowed", loc.allowed, (v) => setLoc({ allowed: v }))),
        row("Place", "A preset city fills in the fields below.", presets),
        row("Label", "The name shown in Maps.", text("Location label", "location-label", loc.label, (v) => setLoc({ label: v }), 80)),
        row("Latitude", null, num("Latitude", "location-lat", loc.lat, -90, 90, "lat")), row("Longitude", null, num("Longitude", "location-lon", loc.lon, -180, 180, "lon")),
        h("div", { class: "sa-set-pad sa-note-line sa-dim", text: "Simulated location. It never reads your real position." })))];
    return out;
  }
  function pDate(): Node[] {
    const big = h("div", { class: "sa-set-bigtime", "data-part": "real-time" });
    const sub = h("div", { class: "sa-dim", "data-part": "real-date" });
    const info = h("div", {});
    const paintT = () => {
      const d = new Date(); const loc = host.locale || undefined;
      big.textContent = d.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit", second: "2-digit" }); sub.textContent = d.toLocaleDateString(loc, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
      clear(info);
      let tz = "UTC"; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* keep UTC */ }
      const off = -d.getTimezoneOffset(); const sign = off >= 0 ? "+" : "-"; const a = Math.abs(off);
      info.appendChild(dl([["Time zone", tz], ["UTC offset", `UTC${sign}${pad2(Math.floor(a / 60))}:${pad2(a % 60)}`], ["Locale", host.locale]]));
    };
    paintT(); b.every(paintT, 1000);
    return [title("Date & time"), h("div", { class: "sa-set-card sa-set-pad" }, big, sub), group("Details", h("div", { class: "sa-set-pad" }, info)), h("p", { class: "sa-dim sa-set-pad", text: "The clock uses your browser's real time and time zone. It cannot be changed here." })];
  }
  function pBattery(): Node[] {
    const lvl = S.get("battery");
    const bar = h("div", { class: "sa-battery", "data-part": "battery-bar", role: "img", "aria-label": `Battery ${lvl} percent` }, h("span", { style: `width:${lvl}%`, "data-low": String(lvl <= 20) }));
    return [title("Battery"), h("div", { class: "sa-set-card sa-set-pad" }, h("div", { class: "sa-set-bigtime", "data-part": "battery-level", text: `${lvl}%` }), bar, h("div", { class: "sa-dim", text: S.get("charging") ? "Charging" : "On battery. Drains about 1% a minute while this page of the simulator is open." })),
      group(null, row("Charging", "Plug the simulated charger in or out.", sw("Charging", "charging", S.get("charging"), (v) => { S.set("charging", v); paint(); })),
        row("Level", "Set the simulated battery level to test low-battery behaviour.", slider("Battery level", "battery-slider", lvl, 1, 100, (v) => { S.set("battery", v); })))];
  }

  const builders: Record<PageId, () => Node[]> = { system: pSystem, personalization: pPersonal, network: pNetwork, sound: pSound, display: pDisplay, privacy: pPrivacy, datetime: pDate, battery: pBattery };

  function paintNav() {
    clear(nav);
    nav.appendChild(h("div", { class: "sa-side-title", text: ctx.os() === "mac" ? "Settings" : "Settings" }));
    for (const p of PAGES) nav.appendChild(h("button", { type: "button", class: "sa-side-item", "data-part": "page-link", "data-page": p.id, "aria-label": p.label, "aria-current": p.id === page ? "page" : null, onclick: () => { page = p.id; focusSection = ""; paint(); ctx.record("system.settings.page", { page: p.id }); } }, ico(p.glyph, 16), h("span", { text: p.label })));
  }
  let tickers = 0;
  function paint() {
    stopPreview?.(); stopPreview = null; tickers++;
    const scroll = content.scrollTop;
    const act = el.ownerDocument.activeElement as HTMLElement | null;
    const keep = act && b.root.contains(act) ? { part: act.getAttribute("data-part"), label: act.getAttribute("aria-label"), page: act.getAttribute("data-page") } : null;
    clear(content); paintNav();
    content.append(...builders[page]());
    content.setAttribute("aria-label", PAGES.find((p) => p.id === page)?.label ?? "Settings");
    ctx.setTitle(`${PAGES.find((p) => p.id === page)?.label ?? "Settings"} - Settings`);
    content.scrollTop = scroll;
    if (keep?.part) { const again = Array.from(b.root.querySelectorAll(`[data-part="${keep.part}"]`)).find((n) => n.getAttribute("aria-label") === keep.label && n.getAttribute("data-page") === keep.page) as HTMLElement | undefined; again?.focus({ preventScroll: true }); }
    if (focusSection) { const s = content.querySelector(`[data-section="${focusSection}"]`) as HTMLElement | null; s?.scrollIntoView({ block: "start" }); focusSection = ""; }
  }
  nav.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return; e.preventDefault();
    const i = PAGES.findIndex((p) => p.id === page); const n = PAGES[(i + (e.key === "ArrowDown" ? 1 : -1) + PAGES.length) % PAGES.length]; page = n.id; paint();
    (nav.querySelector(`[data-page="${n.id}"]`) as HTMLElement | null)?.focus();
  });
  // state changed elsewhere (quick settings): refresh values without losing a field being typed in
  b.own(S.on(() => { if (!b.root.contains(el.ownerDocument.activeElement) || (el.ownerDocument.activeElement as HTMLElement | null)?.tagName !== "INPUT") queueMicrotask(() => { if (b.root.isConnected) paint(); }); }));
  b.own(host.on("change", () => { if (b.root.isConnected) paint(); }));
  b.own(() => stopPreview?.());
  paint();
  void tickers;
  return () => b.dispose();
}

export const settingsApp: SystemApp = {
  id: "settings", name: "Settings", icon: appIcon("sliders", "#6b7a99"), width: 860, height: 600, minWidth: 520, minHeight: 360, pinned: true, mount,
};
