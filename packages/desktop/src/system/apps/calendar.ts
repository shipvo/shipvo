// Calendar: a month view on the real date, with simple events kept in sessionStorage.
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clear, dayKey, ensureStyles, h, pad2, storageGet, storageSet } from "./kit.ts";

export type CalEvent = { id: string; date: string; time: string; title: string };
export const CAL_KEY = "shipvo.desktop.calendar";

/** The 6x7 grid of dates for a month, starting on `weekStart` (0 Sunday, 1 Monday). */
export function monthGrid(year: number, month: number, weekStart: number): Date[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const out: Date[] = [];
  for (let i = 0; i < 42; i++) out.push(new Date(year, month, 1 - lead + i));
  return out;
}

function mount(el: HTMLElement, ctx: SystemAppContext): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "calendar");
  const os = () => ctx.os();
  const weekStart = os() === "windows" || os() === "mac" ? 0 : 1; // real locales vary; the simulated skins follow common defaults
  const today = new Date();
  let year = today.getFullYear(); let month = today.getMonth();
  let selected = dayKey(today);
  let events: CalEvent[] = storageGet<CalEvent[]>(CAL_KEY, []);
  const save = () => storageSet(CAL_KEY, events);
  const locale = (() => { try { return ctx.host.locale || undefined; } catch { return undefined; } })();

  const head = h("div", { class: "sa-bar sa-cal-bar", "data-part": "toolbar", role: "toolbar", "aria-label": "Calendar toolbar" });
  const grid = h("div", { class: "sa-cal-grid", "data-part": "month", role: "grid", "aria-label": "Month", tabindex: "0" });
  const side = h("aside", { class: "sa-cal-side", "data-part": "day-panel", "aria-label": "Selected day" });
  b.root.append(head, h("div", { class: "sa-cal-body" }, grid, side));

  const monthTitle = () => new Date(year, month, 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
  const parse = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  function shift(delta: number) { const d = new Date(year, month + delta, 1); year = d.getFullYear(); month = d.getMonth(); paint(); }
  function goto(d: Date) { year = d.getFullYear(); month = d.getMonth(); selected = dayKey(d); paint(); }

  function paintHead() {
    clear(head);
    const nav = h("div", { class: "sa-group" },
      btn({ icon: "back", label: "Previous month", part: "prev-month", onclick: () => shift(-1) }),
      btn({ icon: "forward", label: "Next month", part: "next-month", onclick: () => shift(1) }));
    const todayBtn = btn({ text: "Today", label: "Go to today", part: "today", onclick: () => goto(new Date()) });
    const title = h("div", { class: "sa-cal-title", "data-part": "month-title", role: "heading", "aria-level": "2", text: monthTitle() });
    if (os() === "mac") head.append(title, h("div", { class: "sa-grow" }), nav, todayBtn); else head.append(nav, title, h("div", { class: "sa-grow" }), todayBtn);
  }
  function paintGrid() {
    clear(grid);
    const dows = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + ((i + weekStart) % 7)).toLocaleDateString(locale, { weekday: "short" }));
    const hdr = h("div", { class: "sa-cal-dows", role: "row" }, ...dows.map((d) => h("div", { class: "sa-cal-dow", role: "columnheader", text: d })));
    const cells = h("div", { class: "sa-cal-cells" });
    const cnt = new Map<string, number>(); for (const e of events) cnt.set(e.date, (cnt.get(e.date) ?? 0) + 1);
    for (const d of monthGrid(year, month, weekStart)) {
      const k = dayKey(d); const inMonth = d.getMonth() === month; const n = cnt.get(k) ?? 0;
      const c = h("button", { type: "button", class: "sa-cal-cell", role: "gridcell", "data-part": "day", "data-date": k, "data-today": String(k === dayKey(new Date())), "data-out": String(!inMonth), "aria-selected": String(k === selected), "aria-label": `${d.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${n ? `, ${n} ${n === 1 ? "event" : "events"}` : ""}`, tabindex: k === selected ? "0" : "-1", onclick: () => { selected = k; if (!inMonth) { year = d.getFullYear(); month = d.getMonth(); } paint(); } },
        h("span", { class: "sa-cal-num", text: String(d.getDate()) }), n ? h("span", { class: "sa-cal-dots", "aria-hidden": "true" }, ...Array.from({ length: Math.min(3, n) }, () => h("i"))) : null);
      cells.appendChild(c);
    }
    grid.append(hdr, cells);
  }
  function paintSide() {
    clear(side);
    const d = parse(selected);
    side.appendChild(h("h3", { class: "sa-cal-day", text: d.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" }) }));
    const list = events.filter((e) => e.date === selected).sort((a, z) => a.time.localeCompare(z.time));
    if (!list.length) side.appendChild(h("div", { class: "sa-empty sa-empty-sm", "data-part": "empty-state" }, h("span", { class: "sa-dim", text: "No events this day." })));
    const ul = h("ul", { class: "sa-cal-events", "data-part": "events" });
    for (const e of list) ul.appendChild(h("li", { class: "sa-cal-event", "data-part": "event" }, h("span", { class: "sa-cal-time", text: e.time || "All day" }), h("span", { class: "sa-grow sa-cal-evtitle", text: e.title }), btn({ icon: "close", label: `Delete ${e.title}`, part: "delete-event", cls: "sa-btn-small", size: 14, onclick: () => { events = events.filter((x) => x.id !== e.id); save(); ctx.record("system.calendar.delete", { id: e.id }); paint(); } })));
    side.appendChild(ul);
    const title = h("input", { class: "sa-input", "data-part": "event-title", "aria-label": "Event title", placeholder: "New event", maxlength: "80" }) as HTMLInputElement;
    const time = h("input", { class: "sa-input sa-cal-timein", type: "time", "data-part": "event-time", "aria-label": "Event time" }) as HTMLInputElement;
    const add = () => {
      const t = title.value.trim(); if (!t) { title.focus(); return; }
      events.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, date: selected, time: time.value, title: t }); save();
      ctx.record("system.calendar.add", { date: selected, title: t }); paint();
      requestAnimationFrame(() => (side.querySelector('[data-part="event-title"]') as HTMLInputElement | null)?.focus());
    };
    title.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
    side.appendChild(h("form", { class: "sa-cal-add", onsubmit: (e: Event) => { e.preventDefault(); add(); } }, title, time, btn({ icon: "plus", text: "Add", label: "Add event", part: "add-event", cls: "sa-btn-primary", onclick: (e) => { e.preventDefault(); add(); } })));
  }
  function paint() { paintHead(); paintGrid(); paintSide(); ctx.setTitle("Calendar"); }

  grid.addEventListener("keydown", (e) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in step) { e.preventDefault(); const d = parse(selected); d.setDate(d.getDate() + step[e.key]); goto(d); requestAnimationFrame(() => (grid.querySelector(`[data-date="${selected}"]`) as HTMLElement | null)?.focus()); }
    else if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); const d = parse(selected); d.setMonth(d.getMonth() + (e.key === "PageUp" ? -1 : 1)); goto(d); requestAnimationFrame(() => (grid.querySelector(`[data-date="${selected}"]`) as HTMLElement | null)?.focus()); }
    else if (e.key === "Home") { e.preventDefault(); goto(new Date()); }
  });
  // roll over at midnight
  b.every(() => { const n = dayKey(new Date()); if (grid.querySelector(`[data-today="true"]`)?.getAttribute("data-date") !== n) paintGrid(); }, 60_000);
  paint();
  void pad2;
  return () => b.dispose();
}

export const calendarApp: SystemApp = {
  id: "calendar", name: "Calendar", icon: appIcon("calendar", "#d64a4a"), width: 860, height: 560, minWidth: 520, minHeight: 380, pinned: false, mount,
};
