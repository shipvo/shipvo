// Clock: world clocks, a timer, a stopwatch and alarms. Alarms and the timer keep running (and notify through the host) after the window closes.
import type { SystemApp, SystemAppContext } from "../types.ts";
import type { DesktopHost } from "../../types.ts";
import { appIcon, boot, btn, clear, dayKey, ensureStyles, h, ico, pad2, segmented, storageGet, storageSet, toggle } from "./kit.ts";

export type Alarm = { id: string; time: string; label: string; on: boolean; fired: string };
const KEY = "shipvo.desktop.clock";
const ZONES: { tz: string; label: string }[] = [
  { tz: "UTC", label: "UTC" }, { tz: "America/Los_Angeles", label: "Los Angeles" }, { tz: "America/New_York", label: "New York" }, { tz: "America/Sao_Paulo", label: "Sao Paulo" },
  { tz: "Europe/London", label: "London" }, { tz: "Europe/Paris", label: "Paris" }, { tz: "Africa/Lagos", label: "Lagos" }, { tz: "Asia/Dubai", label: "Dubai" },
  { tz: "Asia/Kolkata", label: "Mumbai" }, { tz: "Asia/Shanghai", label: "Shanghai" }, { tz: "Asia/Tokyo", label: "Tokyo" }, { tz: "Australia/Sydney", label: "Sydney" },
];
type Persist = { cities: string[]; alarms: Alarm[] };

export function fmtDuration(ms: number, hundredths = false): string {
  const t = Math.max(0, Math.floor(ms));
  const h_ = Math.floor(t / 3_600_000); const m = Math.floor(t / 60_000) % 60; const s = Math.floor(t / 1000) % 60; const c = Math.floor((t % 1000) / 10);
  return `${h_ ? pad2(h_) + ":" : ""}${pad2(m)}:${pad2(s)}${hundredths ? "." + pad2(c) : ""}`;
}

// ---- the background engine: one per host, shared by every Clock window ----
type Engine = {
  persist: Persist;
  timer: { total: number; endsAt: number | null; left: number; done: boolean };
  watch: { startedAt: number | null; elapsed: number; laps: number[] };
  subs: Set<() => void>; handle: ReturnType<typeof setInterval> | null;
};
const engines = new WeakMap<DesktopHost, Engine>();
function engineFor(host: DesktopHost): Engine {
  let e = engines.get(host);
  if (e) return e;
  const saved = storageGet<Partial<Persist>>(KEY, {});
  e = {
    persist: { cities: Array.isArray(saved.cities) ? saved.cities : ["America/New_York", "Europe/London", "Asia/Tokyo"], alarms: Array.isArray(saved.alarms) ? saved.alarms : [] },
    timer: { total: 5 * 60_000, endsAt: null, left: 5 * 60_000, done: false }, watch: { startedAt: null, elapsed: 0, laps: [] }, subs: new Set(), handle: null,
  };
  engines.set(host, e);
  return e;
}
function runEngine(host: DesktopHost, e: Engine) {
  const need = () => e.timer.endsAt !== null || e.persist.alarms.some((a) => a.on) || e.watch.startedAt !== null || e.subs.size > 0;
  if (e.handle || !need()) return;
  e.handle = setInterval(() => {
    const now = Date.now();
    if (e.timer.endsAt !== null && now >= e.timer.endsAt) {
      e.timer.endsAt = null; e.timer.left = 0; e.timer.done = true;
      try { host.notifications.show({ title: "Timer finished", body: `${fmtDuration(e!.timer.total)} timer is up.` }); host.record("system.app.clock.timer-done", { total: e.timer.total }); } catch { /* no notifications */ }
    }
    const d = new Date(); const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; const key = `${dayKey(d)} ${hm}`;
    for (const a of e.persist.alarms) if (a.on && a.time === hm && a.fired !== key) {
      a.fired = key;
      try { host.notifications.show({ title: a.label || "Alarm", body: `It is ${hm}.` }); host.record("system.app.clock.alarm", { time: a.time, label: a.label }); } catch { /* ignore */ }
      persist(e);
    }
    for (const s of Array.from(e.subs)) { try { s(); } catch { /* ignore */ } }
    if (!need()) { clearInterval(e.handle!); e.handle = null; }
  }, 200);
}
function persist(e: Engine) { storageSet(KEY, e.persist); }

function mount(el: HTMLElement, ctx: SystemAppContext): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "clock");
  const host = ctx.host;
  const e = engineFor(host);
  type Tab = "world" | "alarm" | "timer" | "stopwatch";
  let tab: Tab = "world";
  const locale = (() => { try { return host.locale || undefined; } catch { return undefined; } })();
  const tabs = h("div", { class: "sa-clock-tabs" });
  const view = h("div", { class: "sa-clock-view", "data-part": "clock-view" });
  b.root.append(tabs, view);
  let tick: (() => void) | null = null;

  const tzNow = (tz: string) => { try { return new Date().toLocaleTimeString(locale, { timeZone: tz, hour: "numeric", minute: "2-digit" }); } catch { return "--:--"; } };
  const tzDay = (tz: string) => {
    try {
      const a = new Date().toLocaleDateString("en-CA", { timeZone: tz }); const z = new Date().toLocaleDateString("en-CA");
      const diff = Math.round((Date.parse(a) - Date.parse(z)) / 86_400_000);
      return diff === 0 ? "Today" : diff > 0 ? "Tomorrow" : "Yesterday";
    } catch { return ""; }
  };
  const offsetLabel = (tz: string) => {
    try {
      const f = (t?: string) => new Date(new Date().toLocaleString("en-US", { timeZone: t })).getTime();
      const diff = Math.round((f(tz) - f(undefined)) / 60_000); if (diff === 0) return "Same time as you";
      const a = Math.abs(diff); return `${Math.floor(a / 60)}${a % 60 ? ":" + pad2(a % 60) : ""} h ${diff > 0 ? "ahead" : "behind"}`;
    } catch { return ""; }
  };

  function paintTabs() {
    clear(tabs);
    tabs.appendChild(segmented<Tab>({ label: "Clock sections", part: "clock-tabs", value: tab, options: [
      { value: "world", label: "World clock", icon: "globe" }, { value: "alarm", label: "Alarm", icon: "alarm" }, { value: "timer", label: "Timer", icon: "timer" }, { value: "stopwatch", label: "Stopwatch", icon: "stopwatch" }],
      onchange: (v) => { tab = v; paint(); } }));
  }

  function world() {
    const local = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return "UTC"; } })();
    const big = h("div", { class: "sa-clock-big", "data-part": "local-time" });
    const sub = h("div", { class: "sa-dim", text: `${local} (this device, real time)` });
    view.appendChild(h("div", { class: "sa-clock-hero" }, big, sub));
    const list = h("ul", { class: "sa-clock-list", "data-part": "world-clocks" });
    const rows: [string, HTMLElement][] = [];
    for (const tz of e.persist.cities) {
      const z = ZONES.find((x) => x.tz === tz); const t = h("span", { class: "sa-clock-t" });
      rows.push([tz, t]);
      list.appendChild(h("li", { class: "sa-clock-row", "data-part": "world-clock", "data-tz": tz }, h("span", { class: "sa-grow" }, h("strong", { text: z?.label ?? tz }), h("span", { class: "sa-dim sa-clock-off", text: `${tzDay(tz)}, ${offsetLabel(tz)}` })), t,
        btn({ icon: "close", label: `Remove ${z?.label ?? tz}`, part: "remove-city", size: 14, onclick: () => { e.persist.cities = e.persist.cities.filter((x) => x !== tz); persist(e); paint(); } })));
    }
    if (!e.persist.cities.length) list.appendChild(h("li", { class: "sa-empty sa-empty-sm", "data-part": "empty-state" }, h("span", { class: "sa-dim", text: "No cities yet. Add one below." })));
    view.appendChild(list);
    const avail = ZONES.filter((z) => !e.persist.cities.includes(z.tz));
    if (avail.length) {
      const sel = h("select", { class: "sa-select", "data-part": "city-select", "aria-label": "City to add" }, ...avail.map((z) => h("option", { value: z.tz, text: z.label }))) as HTMLSelectElement;
      view.appendChild(h("div", { class: "sa-clock-add" }, sel, btn({ icon: "plus", text: "Add city", label: "Add city", part: "add-city", onclick: () => { e.persist.cities.push(sel.value); persist(e); paint(); } })));
    }
    tick = () => { big.textContent = new Date().toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", second: "2-digit" }); for (const [tz, t] of rows) t.textContent = tzNow(tz); };
  }

  function alarms() {
    const time = h("input", { class: "sa-input", type: "time", "data-part": "alarm-time", "aria-label": "Alarm time", value: "07:00" }) as HTMLInputElement; time.value = "07:00";
    const label = h("input", { class: "sa-input sa-grow", "data-part": "alarm-label", "aria-label": "Alarm label", placeholder: "Label (optional)", maxlength: "40" }) as HTMLInputElement;
    const add = () => { if (!time.value) return; e.persist.alarms.push({ id: `${Date.now()}`, time: time.value, label: label.value.trim(), on: true, fired: "" }); persist(e); ctx.record("system.clock.alarm-set", { time: time.value }); runEngine(host, e); paint(); };
    view.appendChild(h("div", { class: "sa-clock-add" }, time, label, btn({ icon: "plus", text: "Add alarm", label: "Add alarm", part: "add-alarm", cls: "sa-btn-primary", onclick: add })));
    const list = h("ul", { class: "sa-clock-list", "data-part": "alarms" });
    const sorted = [...e.persist.alarms].sort((a, z) => a.time.localeCompare(z.time));
    for (const a of sorted) list.appendChild(h("li", { class: "sa-clock-row", "data-part": "alarm", "data-time": a.time }, h("span", { class: "sa-grow" }, h("strong", { class: "sa-clock-t", text: a.time }), h("span", { class: "sa-dim sa-clock-off", text: a.label || "Alarm" })),
      toggle({ label: `Alarm ${a.time} ${a.label}`.trim(), part: "alarm-toggle", value: a.on, onchange: (v) => { a.on = v; a.fired = ""; persist(e); if (v) runEngine(host, e); } }),
      btn({ icon: "trash", label: `Delete alarm ${a.time}`, part: "delete-alarm", size: 14, onclick: () => { e.persist.alarms = e.persist.alarms.filter((x) => x.id !== a.id); persist(e); paint(); } })));
    if (!sorted.length) list.appendChild(h("li", { class: "sa-empty sa-empty-sm", "data-part": "empty-state" }, h("span", { class: "sa-dim", text: "No alarms. An alarm sends a notification at its time, even after this window is closed." })));
    view.appendChild(list);
  }

  function timer() {
    const t = e.timer;
    const face = h("div", { class: "sa-clock-big", "data-part": "timer-face", role: "timer", "aria-live": "off" });
    const mins = h("input", { class: "sa-input sa-clock-num", type: "number", min: "0", max: "999", "data-part": "timer-minutes", "aria-label": "Minutes", value: String(Math.floor(t.total / 60_000)) }) as HTMLInputElement;
    const secs = h("input", { class: "sa-input sa-clock-num", type: "number", min: "0", max: "59", "data-part": "timer-seconds", "aria-label": "Seconds", value: String(Math.floor(t.total / 1000) % 60) }) as HTMLInputElement;
    mins.value = String(Math.floor(t.total / 60_000)); secs.value = String(Math.floor(t.total / 1000) % 60);
    const running = t.endsAt !== null;
    const apply = () => { if (running) return; const ms = (Math.max(0, Number(mins.value) || 0) * 60 + Math.min(59, Math.max(0, Number(secs.value) || 0))) * 1000; t.total = ms; t.left = ms; t.done = false; tick?.(); };
    mins.addEventListener("input", apply); secs.addEventListener("input", apply);
    const startStop = btn({ icon: running ? "pause" : "play", text: running ? "Pause" : t.left < t.total && t.left > 0 ? "Resume" : "Start", label: running ? "Pause timer" : "Start timer", part: "timer-start", cls: "sa-btn-primary", disabled: !running && t.total <= 0,
      onclick: () => {
        if (running) { t.left = Math.max(0, (t.endsAt ?? Date.now()) - Date.now()); t.endsAt = null; }
        else { apply(); if (t.left <= 0) t.left = t.total; t.done = false; t.endsAt = Date.now() + t.left; runEngine(host, e); ctx.record("system.clock.timer-start", { ms: t.left }); }
        paint();
      } });
    const reset = btn({ icon: "rotate", text: "Reset", label: "Reset timer", part: "timer-reset", onclick: () => { t.endsAt = null; t.left = t.total; t.done = false; paint(); } });
    view.append(h("div", { class: "sa-clock-hero" }, face, h("div", { class: "sa-dim", "data-part": "timer-state", text: t.done ? "Time is up" : running ? "Running" : "Set the time, then start" })),
      h("div", { class: "sa-clock-add sa-center" }, h("label", { class: "sa-dim" }, "Min "), mins, h("label", { class: "sa-dim" }, "Sec "), secs), h("div", { class: "sa-clock-add sa-center" }, startStop, reset));
    tick = () => { const left = t.endsAt !== null ? Math.max(0, t.endsAt - Date.now()) : t.left; face.textContent = fmtDuration(Math.ceil(left / 1000) * 1000); if (running && t.endsAt === null) paint(); };
  }

  function stopwatch() {
    const w = e.watch;
    const face = h("div", { class: "sa-clock-big sa-clock-mono", "data-part": "stopwatch-face", role: "timer", "aria-live": "off" });
    const running = w.startedAt !== null;
    const now = () => w.elapsed + (w.startedAt !== null ? Date.now() - w.startedAt : 0);
    view.append(h("div", { class: "sa-clock-hero" }, face),
      h("div", { class: "sa-clock-add sa-center" },
        btn({ icon: running ? "pause" : "play", text: running ? "Stop" : "Start", label: running ? "Stop stopwatch" : "Start stopwatch", part: "stopwatch-start", cls: "sa-btn-primary", onclick: () => { if (running) { w.elapsed = now(); w.startedAt = null; } else { w.startedAt = Date.now(); runEngine(host, e); } paint(); } }),
        btn({ icon: "flag", text: "Lap", label: "Record lap", part: "stopwatch-lap", disabled: !running, onclick: () => { w.laps.unshift(now()); paint(); } }),
        btn({ icon: "rotate", text: "Reset", label: "Reset stopwatch", part: "stopwatch-reset", disabled: !running && w.elapsed === 0 && !w.laps.length, onclick: () => { w.startedAt = null; w.elapsed = 0; w.laps = []; paint(); } })));
    const list = h("ul", { class: "sa-clock-list", "data-part": "laps" });
    w.laps.forEach((l, i) => list.appendChild(h("li", { class: "sa-clock-row", "data-part": "lap" }, h("span", { class: "sa-dim", text: `Lap ${w.laps.length - i}` }), h("span", { class: "sa-grow" }), h("span", { class: "sa-clock-t sa-clock-mono", text: fmtDuration(l, true) }))));
    view.appendChild(list);
    tick = () => { face.textContent = fmtDuration(now(), true); };
  }

  function paint() {
    clear(view); tick = null; paintTabs();
    if (tab === "world") world(); else if (tab === "alarm") alarms(); else if (tab === "timer") timer(); else stopwatch();
    (tick as (() => void) | null)?.();
    ctx.setTitle("Clock");
  }
  const sub = () => { tick?.(); };
  e.subs.add(sub);
  runEngine(host, e);
  paint();
  b.own(() => { e.subs.delete(sub); });
  return () => b.dispose();
}

export const clockApp: SystemApp = {
  id: "clock", name: "Clock", icon: appIcon("clock", "#3b6fd4"), width: 440, height: 560, minWidth: 340, minHeight: 360, pinned: false, mount,
};
void ico;
