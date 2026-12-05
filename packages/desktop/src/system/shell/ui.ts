// Small DOM and markup helpers for the shell. The shell builds HTML strings (escaped) and wires events by delegation.
import type { DesktopHost, DesktopOS } from "../../types.ts";
import type { SettingsStore } from "../settings-store.ts";

export const esc = (s: unknown): string => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Makes one element from an HTML string. */
export function mk(doc: Document, html: string): HTMLElement {
  const box = doc.createElement("div");
  box.innerHTML = html.trim();
  const first = box.firstElementChild as HTMLElement;
  box.removeChild(first);
  return first;
}

/** An element by tag with attributes (null and false are skipped) and text. */
export function node(doc: Document, tag: string, attrs: Record<string, string | boolean | null | undefined> = {}, text?: string): HTMLElement {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; e.setAttribute(k, v === true ? "" : String(v)); }
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Sets an attribute only when it changed (keeps the DOM quiet during a 1 s tick). */
export function setAttr(e: Element, k: string, v: string | null): void {
  if (v === null) { if (e.hasAttribute(k)) e.removeAttribute(k); return; }
  if (e.getAttribute(k) !== v) e.setAttribute(k, v);
}
export function setText(e: Element | null | undefined, t: string): void { if (e && e.textContent !== t) e.textContent = t; }

export type Panel = {
  el: HTMLElement;
  /** Draws the current state again (settings changed, a notification arrived, a minute passed). */
  update?(): void;
  /** Moves keyboard focus to the first useful control. */
  focus?(): void;
  destroy?(): void;
};

export type AppEntry = { id: string; name: string; icon: string; pinned: boolean; running: boolean; windowId: string | null };

export type Notif = {
  list(): { id: string; title: string; body: string; t: number; active: boolean }[];
  clear(): void;
  dismiss(id: string): void;
  open(id: string): void;
  count(): number;
};

export type Flyouts = {
  open(name: string, build: () => Panel, o?: { trigger?: HTMLElement | null; layer?: "pop" | "full" }): void;
  toggle(name: string, build: () => Panel, o?: { trigger?: HTMLElement | null; layer?: "pop" | "full" }): void;
  close(): void;
  current(): string | null;
  update(): void;
  panel(): Panel | null;
};

/** What every OS's shell gets. */
export type ShellCtx = {
  host: DesktopHost; doc: Document; root: HTMLElement; os: DesktopOS;
  settings: SettingsStore;
  apps(): AppEntry[];
  open(id: string, args?: Record<string, unknown>): string | null;
  now(): Date;
  record(kind: string, detail?: Record<string, unknown>): void;
  flyouts: Flyouts;
  notif: Notif;
  /** Slots the frame provides. */
  slots: { bar: HTMLElement; panel: HTMLElement; tray: HTMLElement; clock: HTMLElement; start: HTMLElement; menuBar: HTMLElement; pop: HTMLElement; full: HTMLElement; icons: HTMLElement; lock: HTMLElement };
  /** Launches an app by id and closes any open surface. */
  launch(id: string, args?: Record<string, unknown>): void;
  /** The last apps launched, newest first. */
  recent(): string[];
  power(action: "lock" | "sleep" | "restart" | "shutdown"): void;
  /** Lets a shell register a cleanup that runs when it is torn down. */
  onDispose(fn: () => void): void;
  /** The dark flag, kept in step with the host. */
  dark(): boolean;
  /** Calendar view state shared by the calendar widgets of one shell. */
  cal: { year: number; month: number; selected: string };
  taskbar(): HTMLElement;
};

/** The simulated Wi-Fi network name. */
export const NETWORK_NAME = "Shipvo Network";

export function wifiState(s: SettingsStore): "on" | "off" | "airplane" {
  return s.get("airplane") ? "airplane" : s.get("wifi") ? "on" : "off";
}
