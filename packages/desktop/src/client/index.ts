// The client apps import: `desktop` is the simulated desktop, bound to the window the calling document lives in.
// It finds the host on `window.top` (the run page creates it) and makes a private one when there is none.
import { createDesktopHost } from "../host/index.ts";
import type { ClientWindow, DesktopClient, DesktopConfig, DesktopHost, DesktopOS, WindowBounds } from "../types.ts";

type Anything = Record<string, unknown>;
const HOST_KEY = "__SHIPVO_DESKTOP_HOST__";
const CONFIG_KEY = "__SHIPVO_DESKTOP__";
const PRIVATE_KEY = "__SHIPVO_DESKTOP_PRIVATE__";

const defaultWindow = (): Window => ((globalThis as Anything).window ?? globalThis) as Window;
function read(w: Window, key: string): unknown { try { return (w as unknown as Anything)[key]; } catch { return undefined; } }
function topOf(w: Window): Window { try { return w.top ?? w; } catch { return w; } }

function guessOs(w: Window): DesktopOS {
  const p = String((w as unknown as { navigator?: { platform?: string } }).navigator?.platform ?? "");
  return /mac/i.test(p) ? "mac" : /linux/i.test(p) ? "linux" : "windows";
}

/** The desktop host this document talks to. Creates a private host (drawn over the page) when no run page provides one. */
export function hostOf(win?: Window): DesktopHost {
  const w = win ?? defaultWindow();
  const shared = read(topOf(w), HOST_KEY) as DesktopHost | undefined;
  if (shared) return shared;
  const own = read(w, HOST_KEY) as DesktopHost | undefined;
  if (own) return own;
  const doc = w.document;
  const cfg = ((read(topOf(w), CONFIG_KEY) ?? read(w, CONFIG_KEY)) as Partial<DesktopConfig> | undefined) ?? {};
  const rootEl = doc.createElement("div");
  rootEl.setAttribute("data-part", "desktop");
  rootEl.style.position = "fixed"; rootEl.style.left = "0"; rootEl.style.top = "0"; rootEl.style.right = "0"; rootEl.style.bottom = "0";
  rootEl.style.pointerEvents = "none"; rootEl.style.zIndex = "2147483000";
  (doc.body ?? doc.documentElement).appendChild(rootEl);
  const host = createDesktopHost({ root: rootEl, os: cfg.os ?? guessOs(w), dark: cfg.dark ?? false, app: cfg.app ?? "App", system: false });
  try { (w as unknown as Anything)[HOST_KEY] = host; (w as unknown as Anything)[PRIVATE_KEY] = true; } catch { /* frozen window: the host is made again next time */ }
  return host;
}

/** The id of the desktop window the given document lives in. "main" when there is no frame to find (a private host). */
export function windowIdOf(win?: Window): string {
  const w = win ?? defaultWindow();
  const host = hostOf(w);
  for (const info of host.windows.list()) {
    let cw: Window | null | undefined = null;
    try { cw = host.windows.frameOf(info.id)?.contentWindow; } catch { cw = null; }
    if (!cw) continue;
    let cur: Window = w;
    for (let i = 0; i < 12; i++) {
      if (cur === cw) return info.id;
      let parent: Window; try { parent = cur.parent; } catch { break; }
      if (!parent || parent === cur) break;
      cur = parent;
    }
  }
  return "main";
}

/** A client bound to one window. `desktop` is the one for the calling document. */
export function createClient(win?: Window): DesktopClient {
  const self = () => win ?? defaultWindow();
  const host = () => hostOf(self());
  const id = () => windowIdOf(self());
  const exists = () => host().windows.get(id()) !== null;
  const mine: ClientWindow = {
    get id() { return id(); },
    info: () => host().windows.get(id()),
    close() { if (exists()) host().windows.close(id()); },
    minimize() { if (exists()) host().windows.minimize(id()); },
    maximize() { if (exists()) host().windows.maximize(id()); },
    restore() { if (exists()) host().windows.restore(id()); },
    focus() { if (exists()) host().windows.focus(id()); },
    setTitle(t: string) { if (exists()) host().windows.setTitle(id(), t); },
    setBounds(b: Partial<WindowBounds>) { if (exists()) host().windows.setBounds(id(), b); },
    getBounds() { const i = host().windows.get(id()); return i ? { x: i.x, y: i.y, width: i.width, height: i.height } : null; },
    setMenu(m) { if (exists()) host().windows.setMenu(id(), m); },
  };
  return {
    get os() { return host().os; }, get platform() { return host().platform; }, get dark() { return host().dark; },
    get online() { return host().online; }, get locale() { return host().locale; }, get app() { return host().app; },
    set: (p) => host().set(p),
    get windows() { return host().windows; }, get menu() { return host().menu; }, get dialog() { return host().dialog; },
    get fs() { return host().fs; }, get paths() { return host().paths; }, get clipboard() { return host().clipboard; },
    get notifications() { return host().notifications; }, get tray() { return host().tray; }, get shortcuts() { return host().shortcuts; },
    get shell() { return host().shell; }, get theme() { return host().theme; },
    log: () => host().log(), clearLog: () => host().clearLog(), record: (k, d) => host().record(k, d),
    on: ((e: never, cb: never) => host().on(e, cb)) as DesktopHost["on"],
    describe: () => host().describe(), refresh: () => host().refresh(),
    get system() { return host().system; },
    get appRunning() { return host().appRunning; }, setAppRunning: (on: boolean) => host().setAppRunning(on),
    window: mine,
  };
}

export const desktop: DesktopClient = createClient();
