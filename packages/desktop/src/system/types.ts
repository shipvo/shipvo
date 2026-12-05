// The seam between the system shell (stream A) and the system apps and device stand-ins (stream B).
// Erasable TypeScript only: this file is served to the browser with types stripped.
import type { DesktopHost, DesktopOS } from "../types.ts";

export interface SystemAppContext {
  host: DesktopHost;                 // the full host (fs, clipboard, notifications, theme, shell, windows, set, on)
  os: () => DesktopOS; dark: () => boolean;
  windowId: string;                  // the window this instance lives in
  setTitle(title: string): void;
  close(): void;
  openApp(id: string, args?: Record<string, unknown>): string | null;   // launches another system app; returns its window id
  settings: SystemSettings;          // shared, observable system state (below)
  record(kind: string, detail?: Record<string, unknown>): void;
}
export interface SystemApp {
  id: string;                        // "files" | "settings" | "browser" | "camera" | "calculator" | "notes" | "calendar" | "clock" | "maps" | "terminal" | "photos"
  name: string;                      // "Files"
  icon: string;                      // inline SVG markup, 24x24 viewBox, uses currentColor or its own fills
  width?: number; height?: number; minWidth?: number; minHeight?: number;
  pinned?: boolean;                  // shown on the taskbar / dock by default
  mount(el: HTMLElement, ctx: SystemAppContext, args?: Record<string, unknown>): () => void;   // returns unmount
}
export interface SystemSettings {
  get<K extends keyof SystemState>(key: K): SystemState[K];
  set<K extends keyof SystemState>(key: K, value: SystemState[K]): void;
  on(cb: (key: keyof SystemState) => void): () => void;
}
export interface SystemState {
  wifi: boolean; bluetooth: boolean; airplane: boolean; volume: number; muted: boolean; brightness: number;
  nightLight: boolean; focus: boolean; battery: number; charging: boolean;
  accent: string; wallpaper: string;          // wallpaper: one of the built-in ids
  location: { lat: number; lon: number; label: string; allowed: boolean };
  camera: { allowed: boolean; scene: "room" | "testcard" | "person" };
  userName: string; deviceName: string;
}

// ---- notes for the apps (added by the shell; nothing above is changed) ----
//
// Values: volume and brightness run 0..100, battery 0..100 (it drains slowly while not charging).
// `accent` is "" for "the OS's own accent", else a CSS colour (the shell sets --sd-accent from it).
// `wallpaper` is one of the ids in WALLPAPERS (system/wallpapers.ts); "default" is the OS's own.
// Turning `wifi` off or `airplane` on makes the host report online = false (navigator.onLine in the app follows).
//
// Arguments the shell passes when it opens an app (apps may ignore them):
//   files:    { path?: string, place?: "home" | "trash" }       desktop icons and the dock's trash
//   settings: { page?: "personalization" | "display" | "network" | "sound" | "camera" | "location" | "about" }
//   others:   no arguments.

/** What `host.system` offers. */
export interface SystemLayer {
  /** The shared state, the same object the apps get as `ctx.settings`. */
  settings: SystemSettings;
  /** Every registered app, in registry order. */
  apps(): { id: string; name: string; icon: string; pinned: boolean; running: boolean; windowId: string | null }[];
  /** Opens (or focuses) an app. Returns its window id, or null for an unknown id. */
  open(id: string, args?: Record<string, unknown>): string | null;
  /** Registers one more app (tests and hosts that bring their own). */
  register(app: SystemApp): void;
  /** Opens or closes a shell surface: "start" (Start menu, Launchpad, Activities), "quick-settings", "calendar" (clock flyout and notification centre), "none". */
  surface(name: "start" | "quick-settings" | "calendar" | "none"): void;
  /** Which shell surface is open right now. */
  openSurface(): "start" | "quick-settings" | "calendar" | null;
  /** Back to a fresh machine: settings at their defaults, flyouts and lock screen closed. The host's `control.reset()` calls it. */
  reset(): void;
  /** Tears the layer down (timers, listeners, shell DOM). */
  dispose(): void;
}
