// Device stand-ins: what the app's own page sees when it asks for a camera, a position, a battery or the network.
// Everything is answered from the shared system state and recorded in the host log (`system.device.*`, simulated).
// Nothing is ever read from the real machine, and nothing here throws into the app: a property that cannot be replaced is left alone.
import type { DesktopHost } from "../../types.ts";
import type { SystemSettings } from "../types.ts";
import { drawScene } from "./scenes.ts";

type Ctx = { host: DesktopHost; settings: SystemSettings };
type Any = any; // the page's window is not ours; its members are reached by name

export type Position = { coords: { latitude: number; longitude: number; accuracy: number; altitude: null; altitudeAccuracy: null; heading: null; speed: null; toJSON(): unknown }; timestamp: number; toJSON(): unknown };

/** The position object a page receives for the simulated location. */
export function buildPosition(loc: { lat: number; lon: number }, now = Date.now()): Position {
  const coords = { latitude: loc.lat, longitude: loc.lon, accuracy: 25, altitude: null, altitudeAccuracy: null, heading: null, speed: null, toJSON() { const { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed } = coords; return { latitude, longitude, accuracy, altitude, altitudeAccuracy, heading, speed }; } };
  return { coords, timestamp: now, toJSON() { return { coords: coords.toJSON(), timestamp: now }; } };
}
export function positionError(code: 1 | 2 | 3) {
  const message = code === 1 ? "User denied Geolocation" : code === 2 ? "Position unavailable" : "Timeout expired";
  return { code, message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 };
}

/** The devices `enumerateDevices` lists. Labels stay empty until the camera is allowed, like a real browser before permission. */
export function deviceList(allowed: boolean): { deviceId: string; groupId: string; kind: string; label: string; toJSON(): unknown }[] {
  const mk = (deviceId: string, kind: string, label: string) => { const d = { deviceId, groupId: "simulated", kind, label: allowed ? label : "", toJSON() { return { deviceId, groupId: "simulated", kind, label: d.label }; } }; return d; };
  return [mk("sim-camera", "videoinput", "Simulated camera"), mk("sim-microphone", "audioinput", "Simulated microphone"), mk("sim-speakers", "audiooutput", "Simulated speakers")];
}

function def(obj: Any, key: string, value: unknown) {
  try { Object.defineProperty(obj, key, { value, configurable: true, writable: true }); return; } catch { /* fall through */ }
  try { obj[key] = value; } catch { /* leave the real one */ }
}
function getter(obj: Any, key: string, get: () => unknown) {
  try { Object.defineProperty(obj, key, { get, configurable: true }); } catch { /* leave the real one */ }
}
const DOMEx = (win: Any, message: string, name: string): Error => {
  try { return new win.DOMException(message, name); } catch { const e = new Error(message); e.name = name; return e; }
};
const sizeOf = (c: Any, dim: "width" | "height", fallback: number) => {
  const v = c?.[dim]; const n = typeof v === "number" ? v : typeof v === "object" && v ? (v.ideal ?? v.exact ?? v.max ?? v.min) : undefined;
  return typeof n === "number" && n >= 160 && n <= 3840 ? Math.round(n) : fallback;
};

export function installDeviceStandIns(win: Window, ctx: Ctx): void {
  const w = win as Any; const { host, settings } = ctx;
  let nav: Any; try { nav = w.navigator; } catch { return; }
  if (!nav || w.__shipvoDeviceInstalled) return;
  try { w.__shipvoDeviceInstalled = true; } catch { /* sealed window */ }
  const rec = (kind: string, detail: Record<string, unknown> = {}) => { try { host.record(`system.device.${kind}`, detail); } catch { /* ignore */ } };
  const later = (fn: () => void, ms = 0) => { try { w.setTimeout(fn, ms); } catch { fn(); } };
  const cleanups: (() => void)[] = [];
  const cam = () => settings.get("camera"); const loc = () => settings.get("location");

  // ---- camera and microphone ----
  try {
    const md = nav.mediaDevices ?? (() => { const o = new (w.EventTarget ?? Object)(); def(nav, "mediaDevices", o); return o; })();
    def(md, "getUserMedia", (constraints?: Any) => new Promise((resolve, reject) => {
      const wantV = !!constraints?.video; const wantA = !!constraints?.audio;
      const v = typeof constraints?.video === "object" ? constraints.video : {};
      rec("getUserMedia", { video: wantV ? (typeof constraints.video === "object" ? constraints.video : true) : false, audio: wantA, cameraAllowed: cam().allowed, scene: cam().scene });
      if (!wantV && !wantA) { reject(new w.TypeError("Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested")); return; }
      if (wantV && !cam().allowed) { rec("getUserMedia.denied", { reason: "camera access is off in the simulated Settings" }); later(() => reject(DOMEx(w, "Permission denied", "NotAllowedError"))); return; }
      try {
        const tracks: Any[] = [];
        if (wantV) {
          const W = sizeOf(v, "width", 1280); const H = sizeOf(v, "height", Math.round((W * 9) / 16));
          const canvas = w.document.createElement("canvas"); canvas.width = W; canvas.height = H;
          const g = canvas.getContext("2d"); const t0 = Date.now();
          const paint = () => { try { if (g) drawScene(g, cam().scene, Date.now() - t0, W, H); } catch { /* keep the feed alive */ } };
          paint();
          const stream = canvas.captureStream(30); const vt = stream.getVideoTracks()[0];
          const timer = w.setInterval(() => { if (!vt || vt.readyState === "ended") { w.clearInterval(timer); return; } paint(); }, 33);
          cleanups.push(() => w.clearInterval(timer));
          if (vt) tracks.push(vt);
        }
        if (wantA) {
          const AC = w.AudioContext ?? w.webkitAudioContext;
          if (!AC) { reject(DOMEx(w, "Requested device not found", "NotFoundError")); return; }
          const ac = new AC(); const dest = ac.createMediaStreamDestination();
          const at = dest.stream.getAudioTracks()[0]; if (at) tracks.push(at);
          try { ac.resume?.(); } catch { /* autoplay rules: a silent track needs no sound */ }
          cleanups.push(() => { try { ac.close(); } catch { /* ignore */ } });
        }
        resolve(new w.MediaStream(tracks));
      } catch (e) { rec("getUserMedia.error", { message: String((e as Error)?.message ?? e) }); reject(DOMEx(w, "Could not start the simulated device", "NotReadableError")); }
    }));
    def(md, "enumerateDevices", () => { rec("enumerateDevices", { cameraAllowed: cam().allowed }); return Promise.resolve(deviceList(cam().allowed)); });
    def(md, "getSupportedConstraints", () => ({ width: true, height: true, frameRate: true, facingMode: true, aspectRatio: true, deviceId: true }));
  } catch { /* no mediaDevices at all */ }

  // ---- geolocation ----
  try {
    let nextId = 1; const watchers = new Map<number, { ok: (p: Position) => void; err?: (e: unknown) => void }>();
    const answer = (ok: Any, err: Any) => {
      if (!loc().allowed) { rec("geolocation.denied", { reason: "location access is off in the simulated Settings" }); if (typeof err === "function") { try { err(positionError(1)); } catch { /* the app's own error */ } } return; }
      if (typeof ok === "function") { try { ok(buildPosition(loc())); } catch (e) { later(() => { throw e; }); } }
    };
    const geo = {
      getCurrentPosition(ok: Any, err?: Any, _opts?: Any) { rec("geolocation.getCurrentPosition", { allowed: loc().allowed, lat: loc().lat, lon: loc().lon }); later(() => answer(ok, err), 20); },
      watchPosition(ok: Any, err?: Any, _opts?: Any) { const id = nextId++; watchers.set(id, { ok, err }); rec("geolocation.watchPosition", { id, allowed: loc().allowed }); later(() => { if (watchers.has(id)) answer(ok, err); }, 20); return id; },
      clearWatch(id: number) { if (watchers.delete(id)) rec("geolocation.clearWatch", { id }); },
    };
    getter(nav, "geolocation", () => geo);
    const off = settings.on((k) => { if (k === "location") for (const [, wt] of Array.from(watchers)) answer(wt.ok, wt.err); });
    cleanups.push(off);
  } catch { /* leave the real geolocation */ }

  // ---- battery ----
  try {
    const bat: Any = new (w.EventTarget ?? Object)();
    getter(bat, "level", () => settings.get("battery") / 100); getter(bat, "charging", () => settings.get("charging"));
    getter(bat, "chargingTime", () => (settings.get("charging") ? Math.round(((100 - settings.get("battery")) / 2) * 60) : Infinity));
    getter(bat, "dischargingTime", () => (settings.get("charging") ? Infinity : settings.get("battery") * 60));
    const fire = (type: string) => { try { bat.dispatchEvent(new w.Event(type)); const h = bat["on" + type]; if (typeof h === "function") h.call(bat, new w.Event(type)); } catch { /* ignore */ } };
    const offB = settings.on((k) => { if (k === "battery") fire("levelchange"); else if (k === "charging") { fire("chargingchange"); fire("chargingtimechange"); fire("dischargingtimechange"); } });
    cleanups.push(offB);
    def(nav, "getBattery", () => { rec("getBattery", { level: settings.get("battery") / 100, charging: settings.get("charging") }); return Promise.resolve(bat); });
  } catch { /* no battery */ }

  // ---- network ----
  try {
    const online = () => host.online && settings.get("wifi") && !settings.get("airplane");
    getter(nav, "onLine", online);
    let reported = online();
    const seen = (e: Event) => { reported = e.type === "online"; };
    w.addEventListener("online", seen, true); w.addEventListener("offline", seen, true);
    cleanups.push(() => { try { w.removeEventListener("online", seen, true); w.removeEventListener("offline", seen, true); } catch { /* ignore */ } });
    const offN = settings.on((k) => {
      if (k !== "wifi" && k !== "airplane") return;
      later(() => { // the host dispatches its own event when it flips; this only fills a gap
        const now = online(); if (now === reported) return;
        reported = now; rec("network", { online: now });
        try { w.dispatchEvent(new w.Event(now ? "online" : "offline")); } catch { /* ignore */ }
      }, 10);
    });
    cleanups.push(offN);
  } catch { /* leave the real onLine */ }

  // ---- permissions ----
  try {
    const perms = nav.permissions; const realQuery = perms?.query?.bind(perms);
    const stateOf = (name: string): "granted" | "denied" | null => (name === "camera" ? (cam().allowed ? "granted" : "denied") : name === "microphone" ? "granted" : name === "geolocation" ? (loc().allowed ? "granted" : "denied") : name === "notifications" ? "granted" : null);
    const query = (desc: Any) => {
      const name = String(desc?.name ?? ""); const st = stateOf(name);
      rec("permissions.query", { name, state: st ?? "passed to the browser" });
      if (st === null) return realQuery ? realQuery(desc) : Promise.reject(new w.TypeError("Unsupported permission name"));
      const status: Any = new (w.EventTarget ?? Object)();
      let handler: Any = null;
      def(status, "name", name); getter(status, "state", () => stateOf(name));
      try { Object.defineProperty(status, "onchange", { get: () => handler, set: (f) => { handler = f; }, configurable: true }); } catch { /* ignore */ }
      const offP = settings.on((k) => { if ((name === "camera" && k === "camera") || (name === "geolocation" && k === "location")) { try { const ev = new w.Event("change"); status.dispatchEvent(ev); if (typeof handler === "function") handler.call(status, ev); } catch { /* ignore */ } } });
      cleanups.push(offP);
      return Promise.resolve(status);
    };
    if (perms) def(perms, "query", query); else def(nav, "permissions", { query });
  } catch { /* leave the real permissions */ }

  try { w.addEventListener("pagehide", () => { for (const c of cleanups.splice(0)) { try { c(); } catch { /* ignore */ } } }, { once: true }); } catch { /* ignore */ }
  rec("install", { camera: cam().allowed, location: loc().allowed });
}
