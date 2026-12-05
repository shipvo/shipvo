// Pure helpers for the shell: clock text, the month grid, app search, small formatters. No DOM, so node can test them.
import type { DesktopOS } from "../../types.ts";

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const D3 = DAYS.map((d) => d.slice(0, 3)), M3 = MONTHS.map((m) => m.slice(0, 3));
const two = (n: number) => String(n).padStart(2, "0");

/** The clock for an OS from a Date: windows "9:41 AM" over "12/5/2026", mac "Sat Dec 5 9:41 AM", linux "Dec 5  09:41". */
export function clockParts(os: DesktopOS, d: Date): { time: string; date: string; text: string } {
  const h = d.getHours(), h12 = h % 12 || 12, ap = h < 12 ? "AM" : "PM", mm = two(d.getMinutes());
  if (os === "mac") { const time = `${h12}:${mm} ${ap}`, date = `${D3[d.getDay()]} ${M3[d.getMonth()]} ${d.getDate()}`; return { time, date, text: `${date} ${time}` }; }
  if (os === "linux") { const time = `${two(h)}:${mm}`, date = `${M3[d.getMonth()]} ${d.getDate()}`; return { time, date, text: `${date}  ${time}` }; }
  const time = `${h12}:${mm} ${ap}`, date = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
  return { time, date, text: `${time} ${date}` };
}

/** "Saturday, December 5" and "December 2026". */
export const longDate = (d: Date) => `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
export const monthTitle = (year: number, month: number) => `${MONTHS[((month % 12) + 12) % 12]} ${year + Math.floor(month / 12)}`;

export type DayCell = { year: number; month: number; day: number; inMonth: boolean; today: boolean; iso: string };

/** Six weeks of days for a month (Sunday first), so the grid never changes height. `month` is 0..11 and may overflow. */
export function monthGrid(year: number, month: number, today: Date): DayCell[][] {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  const rows: DayCell[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: DayCell[] = [];
    for (let c = 0; c < 7; c++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + r * 7 + c);
      row.push({
        year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), inMonth: d.getMonth() === first.getMonth(),
        today: d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate(),
        iso: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`,
      });
    }
    rows.push(row);
  }
  return rows;
}

/** Apps whose name matches the query, best first: a name that starts with it, then a word that starts with it, then any substring. */
export function matchApps<T extends { id: string; name: string }>(apps: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return apps.slice();
  const score = (a: T) => {
    const n = a.name.toLowerCase();
    if (n.startsWith(q)) return 0;
    if (n.split(/[\s-]+/).some((w) => w.startsWith(q))) return 1;
    if (n.includes(q) || a.id.includes(q)) return 2;
    return -1;
  };
  return apps.map((a) => ({ a, s: score(a) })).filter((x) => x.s >= 0).sort((x, y) => x.s - y.s || x.a.name.localeCompare(y.a.name)).map((x) => x.a);
}

/** "2 min ago", "Just now", "3 h ago", else the date. */
export function ago(t: number, now: number): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "Just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = new Date(t);
  return `${M3[d.getMonth()]} ${d.getDate()}`;
}

/** The index to move to when an arrow key is pressed in a grid of `cols` columns holding `count` cells. Stays put at an edge. */
export function gridMove(index: number, key: string, cols: number, count: number): number {
  if (count <= 0) return -1;
  let i = index < 0 ? 0 : index;
  if (index < 0) return 0;
  if (key === "ArrowRight") i = Math.min(count - 1, i + 1);
  else if (key === "ArrowLeft") i = Math.max(0, i - 1);
  else if (key === "ArrowDown") i = i + cols < count ? i + cols : Math.floor(i / cols) < Math.floor((count - 1) / cols) ? count - 1 : i;
  else if (key === "ArrowUp") i = i - cols >= 0 ? i - cols : i;
  else if (key === "Home") i = 0;
  else if (key === "End") i = count - 1;
  return i;
}

/** What a battery level reads as: "87%", with "charging" or "on battery" for the label. */
export const batteryText = (level: number, charging: boolean) => `${Math.round(level)}%${charging ? ", charging" : ""}`;

/** The sound icon for a level: 0 or muted is "mute", under a third "low", else "high". */
export const volumeKind = (volume: number, muted: boolean): "mute" | "low" | "high" => (muted || volume <= 0 ? "mute" : volume < 34 ? "low" : "high");
