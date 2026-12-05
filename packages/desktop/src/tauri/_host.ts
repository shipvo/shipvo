// Shared plumbing for the Tauri stand-ins. Nothing here is part of Tauri's API.
// The host is read at call time, never at import time, so a test can install a fake first.
import { hostOf, windowIdOf } from "../index.ts";
import type { DesktopHost } from "../types.ts";

/** The simulated desktop for the calling document. */
export function host(): DesktopHost {
  return hostOf();
}

/** The label of the window the calling document lives in ("main" for the first one). */
export function windowId(): string {
  return windowIdOf();
}

/** Extra things the stand-ins keep on the host object, so every window of the app shares them. */
export type TauriState = {
  permission: "granted" | "denied" | "default";
  shortcuts: Map<string, Set<number>>;
  stores: Map<string, unknown>;
  closeHandlers: Map<string, Set<(e: unknown) => unknown>>;
  flags: Map<string, Record<string, unknown>>;
  windowWatch: boolean;
  activeMenu: unknown;
  nextId: number;
};

export function state(): TauriState {
  const h = host() as unknown as { __tauriState?: TauriState };
  if (!h.__tauriState) {
    h.__tauriState = {
      permission: "default",
      shortcuts: new Map(),
      stores: new Map(),
      closeHandlers: new Map(),
      flags: new Map(),
      windowWatch: false,
      activeMenu: null,
      nextId: 1,
    };
  }
  return h.__tauriState;
}

export function nextId(): number {
  return state().nextId++;
}

/** Add an entry to the host log (kinds such as `invoke.call`). The host marks it simulated. */
export function logEvent(kind: string, detail: Record<string, unknown> = {}): void {
  try {
    host().record(kind, detail);
  } catch {
    // logging must never break the app
  }
}

/** The simulator config set on the top page: `{ os, dark, app }`. */
export function desktopConfig(): { os?: string; dark?: boolean; app?: string; version?: string } {
  const g = globalThis as unknown as { __SHIPVO_DESKTOP__?: object; top?: { __SHIPVO_DESKTOP__?: object } | null };
  let cfg: object | undefined;
  try {
    cfg = g.top?.__SHIPVO_DESKTOP__ ?? g.__SHIPVO_DESKTOP__;
  } catch {
    cfg = g.__SHIPVO_DESKTOP__;
  }
  return (cfg ?? {}) as { os?: string; dark?: boolean; app?: string; version?: string };
}

/** Tauri spells the platform accelerator `CommandOrControl`; the host uses Electron's `CmdOrCtrl`. */
export function toHostAccelerator(accel: string): string {
  return accel
    .split("+")
    .map((part) => {
      const p = part.trim();
      const l = p.toLowerCase();
      if (l === "commandorcontrol" || l === "cmdorctrl") return "CmdOrCtrl";
      if (l === "command") return "Cmd";
      if (l === "control") return "Ctrl";
      return p;
    })
    .join("+");
}

/** Accept a string path or a `file:` URL, as the fs plugin does. */
export function pathString(p: string | URL): string {
  if (typeof p === "string") return p;
  let s = decodeURIComponent(p.pathname);
  if (/^\/[A-Za-z]:/.test(s)) s = s.slice(1);
  return s;
}

/** Either a boolean or a Node-style `() => boolean`. */
export function flag(v: unknown): boolean {
  return typeof v === "function" ? Boolean((v as () => unknown)()) : Boolean(v);
}
