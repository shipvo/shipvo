// The shared, observable system state: wifi, volume, battery, wallpaper and the rest. Persisted in sessionStorage.
// `dark` is not here: the host owns the theme. Pure TypeScript with no DOM, so node can test it.
import type { SystemSettings, SystemState } from "./types.ts";

export const SETTINGS_KEY = "shipvo.desktop.system";

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };

export function defaultState(): SystemState {
  return {
    wifi: true, bluetooth: true, airplane: false, volume: 60, muted: false, brightness: 80,
    nightLight: false, focus: false, battery: 87, charging: false,
    accent: "", wallpaper: "default",
    location: { lat: 51.5074, lon: -0.1278, label: "London, United Kingdom (simulated)", allowed: true },
    camera: { allowed: true, scene: "room" },
    userName: "Alex", deviceName: "Shipvo Desktop",
  };
}

const clamp = (n: unknown, lo: number, hi: number, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);

/** Takes whatever was stored and returns a valid state: unknown keys dropped, bad values replaced by defaults. */
export function sanitize(raw: unknown): SystemState {
  const d = defaultState();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const bool = (k: keyof SystemState) => (typeof r[k] === "boolean" ? (r[k] as boolean) : (d[k] as boolean));
  const loc = (r.location ?? {}) as Record<string, unknown>;
  const cam = (r.camera ?? {}) as Record<string, unknown>;
  const scene = cam.scene === "testcard" || cam.scene === "person" || cam.scene === "room" ? cam.scene : d.camera.scene;
  return {
    wifi: bool("wifi"), bluetooth: bool("bluetooth"), airplane: bool("airplane"),
    volume: clamp(r.volume, 0, 100, d.volume), muted: bool("muted"), brightness: clamp(r.brightness, 5, 100, d.brightness),
    nightLight: bool("nightLight"), focus: bool("focus"), battery: clamp(r.battery, 0, 100, d.battery), charging: bool("charging"),
    accent: typeof r.accent === "string" ? r.accent : d.accent,
    wallpaper: typeof r.wallpaper === "string" && r.wallpaper ? r.wallpaper : d.wallpaper,
    location: {
      lat: clamp(loc.lat, -90, 90, d.location.lat), lon: clamp(loc.lon, -180, 180, d.location.lon),
      label: typeof loc.label === "string" ? loc.label : d.location.label, allowed: typeof loc.allowed === "boolean" ? loc.allowed : d.location.allowed,
    },
    camera: { allowed: typeof cam.allowed === "boolean" ? cam.allowed : d.camera.allowed, scene },
    userName: typeof r.userName === "string" && r.userName.trim() ? r.userName : d.userName,
    deviceName: typeof r.deviceName === "string" && r.deviceName.trim() ? r.deviceName : d.deviceName,
  };
}

export type SettingsStore = SystemSettings & {
  /** A copy of everything. */
  snapshot(): SystemState;
  /** Back to the defaults (and the stored copy is dropped). */
  reset(): void;
  /** Whether the machine counts as online: wifi on and airplane mode off. */
  online(): boolean;
};

export function createSettingsStore(opts: { storage?: Store | null; initial?: Partial<SystemState> } = {}): SettingsStore {
  let state = defaultState();
  const storage = opts.storage ?? null;
  if (storage) { try { const raw = storage.getItem(SETTINGS_KEY); if (raw) state = sanitize(JSON.parse(raw)); } catch { state = defaultState(); } }
  if (opts.initial) state = sanitize({ ...state, ...opts.initial });
  const subs = new Set<(k: keyof SystemState) => void>();
  const keep = () => { try { storage?.setItem(SETTINGS_KEY, JSON.stringify(state)); } catch { /* kept for this page only */ } };
  const same = (a: unknown, b: unknown) => a === b || (typeof a === "object" && typeof b === "object" && JSON.stringify(a) === JSON.stringify(b));
  const store: SettingsStore = {
    get: (key) => state[key],
    set(key, value) {
      const next = sanitize({ ...state, [key]: value });
      // Same coercion as a reload: a volume of 140 is 100, a wallpaper of "" is the default.
      const v = next[key];
      if (same(state[key], v)) return;
      state = { ...state, [key]: v };
      keep();
      for (const cb of Array.from(subs)) { try { cb(key); } catch { /* a listener's error is not ours */ } }
    },
    on(cb) { subs.add(cb); return () => { subs.delete(cb); }; },
    snapshot: () => JSON.parse(JSON.stringify(state)) as SystemState,
    reset() {
      const before = state; state = defaultState();
      try { (storage as unknown as { removeItem?: (k: string) => void } | null)?.removeItem?.(SETTINGS_KEY); } catch { /* ignore */ }
      for (const k of Object.keys(state) as (keyof SystemState)[]) if (!same(before[k], state[k])) for (const cb of Array.from(subs)) { try { cb(k); } catch { /* ignore */ } }
    },
    online: () => state.wifi && !state.airplane,
  };
  return store;
}

/** One step of the simulated battery: -1 point a minute on battery (never below 1), +2 a minute on the charger. Returns the new level. */
export function batteryStep(level: number, charging: boolean): number {
  if (charging) return Math.min(100, level + 2);
  return Math.max(level > 1 ? 1 : level, level - 1);
}
