import { host, logEvent, state, windowId } from "./_host.ts";
import { addListener, checkName, dispatch, toSpec } from "./_bus.ts";
import { need } from "./_caps.ts";
import { ignored } from "./_unsupported.ts";
import type { Event, EventCallback, EventTargetSpec, UnlistenFn } from "./_bus.ts";
import { ensureWindowEvents } from "./_winevents.ts";
import { LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize } from "./dpi.ts";

export { LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize };
export type { Event, UnlistenFn };

export const UserAttentionType = { Critical: 1, Informational: 2 } as const;
export type UserAttentionType = (typeof UserAttentionType)[keyof typeof UserAttentionType];
export const Effect = {} as const;
export const EffectState = { FollowsWindowActiveState: "followsWindowActiveState", Active: "active", Inactive: "inactive" } as const;
export const ProgressBarStatus = { None: "none", Normal: "normal", Indeterminate: "indeterminate", Paused: "paused", Error: "error" } as const;

export type Theme = "light" | "dark";
export type Monitor = {
  name: string | null;
  size: PhysicalSize;
  position: PhysicalPosition;
  workArea: { position: PhysicalPosition; size: PhysicalSize };
  scaleFactor: number;
};
export type WindowOptions = {
  x?: number; y?: number; width?: number; height?: number; center?: boolean;
  minWidth?: number; minHeight?: number; maxWidth?: number; maxHeight?: number;
  resizable?: boolean; title?: string; fullscreen?: boolean; focus?: boolean; visible?: boolean;
  decorations?: boolean; alwaysOnTop?: boolean; parent?: string | Window; url?: string; skip?: boolean;
  [key: string]: unknown;
};

const SCREEN = { width: 1280, height: 800 };

/** Rejects (with a string) when the app was not granted `core:window:allow-<name>`. */
function allow(name: string): void {
  need(`core:window:allow-${name}`, `plugin:window|${name.replace(/-/g, "_")}`);
}
type HostWindows = ReturnType<typeof host>["windows"] & {
  onCloseRequested?: (id: string, handler: (info?: unknown) => unknown) => (() => void) | void;
  destroy?: (id: string) => void;
};

/** The event passed to `onCloseRequested` handlers. */
export class CloseRequestedEvent {
  event = "tauri://close-requested";
  id = 0;
  #prevented = false;
  preventDefault(): void {
    this.#prevented = true;
  }
  isPreventDefault(): boolean {
    return this.#prevented;
  }
}

function flags(label: string): Record<string, unknown> {
  const m = state().flags;
  let f = m.get(label);
  if (!f) m.set(label, (f = {}));
  return f;
}

function toUrl(url: string): string {
  if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(url)) return url;
  try {
    return new URL(url, (globalThis as { location?: { href: string } }).location?.href).href;
  } catch {
    return url;
  }
}

function size(s: unknown): { width: number; height: number } {
  const o = ((s as { size?: unknown })?.size ?? s) as { width: number; height: number };
  return { width: o.width, height: o.height };
}
function pos(p: unknown): { x: number; y: number } {
  const o = ((p as { position?: unknown })?.position ?? p) as { x: number; y: number };
  return { x: o.x, y: o.y };
}

export class Window {
  label: string;
  listeners: Record<string, unknown[]> = {};
  protected targetKind: "Window" | "WebviewWindow" = "Window";

  /** Creates a new window with this label. Use `Window.getByLabel` to get an existing one. */
  constructor(label: string, options: WindowOptions = {}) {
    this.label = label;
    if (options.skip) return;
    const h = host();
    const o = options;
    let x = o.x;
    let y = o.y;
    const width = o.width ?? 800;
    const height = o.height ?? 600;
    if (o.center) {
      x = Math.round((SCREEN.width - width) / 2);
      y = Math.round((SCREEN.height - height) / 2);
    }
    const parent = o.parent ? (typeof o.parent === "string" ? o.parent : o.parent.label) : undefined;
    try {
      h.windows.create({
        id: label,
        title: o.title,
        url: o.url ? toUrl(o.url) : undefined,
        x, y, width, height,
        minWidth: o.minWidth,
        minHeight: o.minHeight,
        resizable: o.resizable,
        frameless: o.decorations === false ? true : undefined,
        parent,
        show: o.visible,
      });
      Object.assign(flags(label), {
        decorations: o.decorations !== false,
        resizable: o.resizable !== false,
        alwaysOnTop: !!o.alwaysOnTop,
      });
      Promise.resolve().then(() => dispatch("tauri://created", null, label));
    } catch (err) {
      Promise.resolve().then(() => dispatch("tauri://error", String((err as Error)?.message ?? err), label));
    }
  }

  static getCurrent(): Window {
    return new Window(windowId(), { skip: true });
  }
  static async getAll(): Promise<Window[]> {
    return host().windows.list().map((w) => new Window(w.id, { skip: true }));
  }
  static getByLabel(label: string): Promise<Window | null> {
    return Promise.resolve(host().windows.get(label) ? new Window(label, { skip: true }) : null);
  }
  static async getFocusedWindow(): Promise<Window | null> {
    const w = host().windows.list().find((x) => x.focused);
    return w ? new Window(w.id, { skip: true }) : null;
  }

  protected info() {
    const w = host().windows.get(this.label);
    if (!w) throw new Error(`window "${this.label}" not found`);
    return w;
  }

  // ---- events ----
  async listen<T>(event: string, handler: EventCallback<T>): Promise<UnlistenFn> {
    if (event.startsWith("tauri://")) ensureWindowEvents();
    checkName(event);
    return addListener(event, handler as EventCallback<never>, windowId(), { kind: this.targetKind, label: this.label });
  }
  async once<T>(event: string, handler: EventCallback<T>): Promise<UnlistenFn> {
    let un: UnlistenFn = () => {};
    let fired = false;
    un = await this.listen<T>(event, (e) => {
      if (fired) return;
      fired = true;
      un();
      handler(e);
    });
    if (fired) un();
    return un;
  }
  /** Like the real API: a global emit, except `tauri://created` and `tauri://error`, which stay with this window. */
  async emit<T>(event: string, payload?: T): Promise<void> {
    checkName(event);
    dispatch(event, payload, event === "tauri://created" || event === "tauri://error" ? this.label : null);
  }
  async emitTo<T>(target: string | EventTargetSpec, event: string, payload?: T): Promise<void> {
    checkName(event);
    dispatch(event, payload, toSpec(target));
  }
  async onResized(handler: EventCallback<PhysicalSize>): Promise<UnlistenFn> {
    return this.listen("tauri://resize", handler);
  }
  async onMoved(handler: EventCallback<PhysicalPosition>): Promise<UnlistenFn> {
    return this.listen("tauri://move", handler);
  }
  async onFocusChanged(handler: EventCallback<boolean>): Promise<UnlistenFn> {
    const a = await this.listen<boolean>("tauri://focus", handler);
    const b = await this.listen<boolean>("tauri://blur", handler);
    return () => {
      a();
      b();
    };
  }
  async onThemeChanged(handler: EventCallback<Theme>): Promise<UnlistenFn> {
    return this.listen("tauri://theme-changed", handler);
  }
  async onScaleChanged(handler: EventCallback<unknown>): Promise<UnlistenFn> {
    return this.listen("tauri://scale-change", handler);
  }
  async onDragDropEvent(handler: EventCallback<unknown>): Promise<UnlistenFn> {
    return this.listen("tauri://drag-drop", handler);
  }
  /**
   * Handlers run before the window closes; one that calls `preventDefault()` keeps it open. When the host can veto a close
   * (`host.windows.onCloseRequested`), this also covers the title-bar button, menu roles and shortcuts.
   */
  async onCloseRequested(handler: (event: CloseRequestedEvent) => void | Promise<void>): Promise<UnlistenFn> {
    const hw = host().windows as HostWindows;
    if (typeof hw.onCloseRequested === "function") {
      const off = hw.onCloseRequested(this.label, async () => {
        const ev = new CloseRequestedEvent();
        await handler(ev);
        return ev.isPreventDefault() ? false : undefined;
      });
      return typeof off === "function" ? off : () => {};
    }
    const m = state().closeHandlers;
    let set = m.get(this.label);
    if (!set) m.set(this.label, (set = new Set()));
    set.add(handler as (e: unknown) => unknown);
    return () => {
      set!.delete(handler as (e: unknown) => unknown);
    };
  }

  // ---- reads ----
  async scaleFactor(): Promise<number> {
    return 1;
  }
  async innerPosition(): Promise<PhysicalPosition> {
    const w = this.info();
    return new PhysicalPosition(w.x, w.y);
  }
  async outerPosition(): Promise<PhysicalPosition> {
    const w = this.info();
    return new PhysicalPosition(w.x, w.y);
  }
  async innerSize(): Promise<PhysicalSize> {
    const w = this.info();
    return new PhysicalSize(w.width, w.height);
  }
  async outerSize(): Promise<PhysicalSize> {
    const w = this.info();
    return new PhysicalSize(w.width, w.height);
  }
  async isFullscreen(): Promise<boolean> {
    return this.info().fullscreen;
  }
  async isMinimized(): Promise<boolean> {
    return this.info().minimized;
  }
  async isMaximized(): Promise<boolean> {
    return this.info().maximized;
  }
  async isFocused(): Promise<boolean> {
    return this.info().focused;
  }
  async isDecorated(): Promise<boolean> {
    return flags(this.label).decorations !== false;
  }
  async isResizable(): Promise<boolean> {
    return flags(this.label).resizable !== false;
  }
  async isMaximizable(): Promise<boolean> {
    const f = flags(this.label);
    return f.maximizable !== false && f.resizable !== false;
  }
  async isMinimizable(): Promise<boolean> {
    return flags(this.label).minimizable !== false;
  }
  async isClosable(): Promise<boolean> {
    return flags(this.label).closable !== false;
  }
  async isEnabled(): Promise<boolean> {
    return flags(this.label).enabled !== false;
  }
  async isVisible(): Promise<boolean> {
    return this.info().visible;
  }
  async isAlwaysOnTop(): Promise<boolean> {
    return flags(this.label).alwaysOnTop === true;
  }
  async title(): Promise<string> {
    return this.info().title;
  }
  async theme(): Promise<Theme | null> {
    return host().theme.get();
  }

  // ---- actions ----
  async setTitle(title: string): Promise<void> {
    allow("set-title");
    host().windows.setTitle(this.label, title);
  }
  async maximize(): Promise<void> {
    allow("maximize");
    host().windows.maximize(this.label);
  }
  async unmaximize(): Promise<void> {
    allow("unmaximize");
    if (this.info().maximized) host().windows.restore(this.label);
  }
  async toggleMaximize(): Promise<void> {
    allow("internal-toggle-maximize");
    if (this.info().maximized) host().windows.restore(this.label);
    else host().windows.maximize(this.label);
  }
  async minimize(): Promise<void> {
    allow("minimize");
    host().windows.minimize(this.label);
  }
  async unminimize(): Promise<void> {
    allow("unminimize");
    if (this.info().minimized) host().windows.restore(this.label);
  }
  async show(): Promise<void> {
    allow("show");
    host().windows.show(this.label);
  }
  async hide(): Promise<void> {
    allow("hide");
    host().windows.hide(this.label);
  }
  async setFocus(): Promise<void> {
    allow("set-focus");
    host().windows.focus(this.label);
  }
  async setFullscreen(fullscreen: boolean): Promise<void> {
    allow("set-fullscreen");
    host().windows.setFullscreen(this.label, fullscreen);
  }
  /** Runs `onCloseRequested` handlers, then closes unless one prevented it. */
  async close(): Promise<void> {
    allow("close");
    if (flags(this.label).closable === false) return;
    const hw = host().windows as HostWindows;
    if (typeof hw.onCloseRequested === "function") {
      // The host runs the handlers (any of them can veto) and then destroys the window.
      if (hw.get(this.label)) await (hw.close(this.label) as unknown);
      return;
    }
    const set = state().closeHandlers.get(this.label);
    if (set) {
      const ev = new CloseRequestedEvent();
      for (const fn of [...set]) await fn(ev);
      if (ev.isPreventDefault()) return;
    }
    await this.destroy();
  }
  /** Closes without asking the close handlers. */
  async destroy(): Promise<void> {
    allow("destroy");
    const hw = host().windows as HostWindows;
    if (!hw.get(this.label)) return;
    if (typeof hw.destroy === "function") hw.destroy(this.label);
    else hw.close(this.label);
  }
  async setSize(s: LogicalSize | PhysicalSize | { width: number; height: number }): Promise<void> {
    allow("set-size");
    host().windows.setBounds(this.label, size(s));
  }
  async setPosition(p: LogicalPosition | PhysicalPosition | { x: number; y: number }): Promise<void> {
    allow("set-position");
    host().windows.setBounds(this.label, pos(p));
  }
  async center(): Promise<void> {
    allow("center");
    const w = this.info();
    const wa = workArea();
    host().windows.setBounds(this.label, {
      x: Math.round(wa.x + (wa.width - w.width) / 2),
      y: Math.round(wa.y + (wa.height - w.height) / 2),
    });
  }
  async setResizable(resizable: boolean): Promise<void> {
    allow("set-resizable");
    flags(this.label).resizable = resizable;
  }
  async setDecorations(decorations: boolean): Promise<void> {
    allow("set-decorations");
    flags(this.label).decorations = decorations;
  }
  async setAlwaysOnTop(on: boolean): Promise<void> {
    allow("set-always-on-top");
    flags(this.label).alwaysOnTop = on;
    if (on) flags(this.label).alwaysOnBottom = false;
  }
  async setAlwaysOnBottom(on: boolean): Promise<void> {
    allow("set-always-on-bottom");
    flags(this.label).alwaysOnBottom = on;
    if (on) flags(this.label).alwaysOnTop = false;
  }
  async setMaximizable(v: boolean): Promise<void> {
    allow("set-maximizable");
    flags(this.label).maximizable = v;
  }
  async setMinimizable(v: boolean): Promise<void> {
    allow("set-minimizable");
    flags(this.label).minimizable = v;
  }
  async setClosable(v: boolean): Promise<void> {
    allow("set-closable");
    flags(this.label).closable = v;
  }
  /** A disabled window ignores input. The host has no per-window input block, so this is remembered and logged. */
  async setEnabled(v: boolean): Promise<void> {
    allow("set-enabled");
    flags(this.label).enabled = v;
    logEvent("window.enabled", { id: this.label, enabled: v });
  }
  async setTheme(theme?: Theme | null): Promise<void> {
    allow("set-theme");
    if (theme === "light" || theme === "dark") host().theme.set(theme);
  }
  async setMinSize(s: LogicalSize | PhysicalSize | null): Promise<void> {
    allow("set-min-size");
    flags(this.label).minSize = s ? size(s) : null;
  }
  async setMaxSize(s: LogicalSize | PhysicalSize | null): Promise<void> {
    allow("set-max-size");
    flags(this.label).maxSize = s ? size(s) : null;
  }
  async setSizeConstraints(_c: unknown): Promise<void> {
    allow("set-size-constraints");
  }
  async setBadgeCount(count?: number): Promise<void> {
    allow("set-badge-count");
    flags(this.label).badgeCount = count ?? null;
    logEvent("window.badge", { id: this.label, count: count ?? null });
  }
  /** macOS only in real Tauri. */
  async setBadgeLabel(label?: string): Promise<void> {
    allow("set-badge-label");
    if (host().os !== "mac") return ignored("window", "setBadgeLabel");
    flags(this.label).badgeLabel = label ?? null;
    logEvent("window.badge", { id: this.label, label: label ?? null });
  }
  async setSimpleFullscreen(fullscreen: boolean): Promise<void> {
    allow("set-simple-fullscreen");
    if (host().os !== "mac") return ignored("window", "setSimpleFullscreen");
    host().windows.setFullscreen(this.label, fullscreen);
  }
  async setEffects(_effects: unknown): Promise<void> {
    allow("set-effects");
    ignored("window", "setEffects");
  }
  async clearEffects(): Promise<void> {
    allow("set-effects");
    ignored("window", "clearEffects");
  }
  async setCursorIcon(_icon: string): Promise<void> {
    allow("set-cursor-icon");
  }
  async setTitleBarStyle(_style: string): Promise<void> {
    allow("set-title-bar-style");
  }
  async setVisibleOnAllWorkspaces(_v: boolean): Promise<void> {}
  async setBackgroundColor(_c: unknown): Promise<void> {}
  async setIcon(_i: unknown): Promise<void> {}
  async setShadow(_v: boolean): Promise<void> {}
  async setSkipTaskbar(_v: boolean): Promise<void> {}
  async setContentProtected(_v: boolean): Promise<void> {}
  async setIgnoreCursorEvents(_v: boolean): Promise<void> {}
  async setCursorVisible(_v: boolean): Promise<void> {}
  async setCursorGrab(_v: boolean): Promise<void> {}
  async setProgressBar(_s?: unknown): Promise<void> {}
  async requestUserAttention(_t: UserAttentionType | null): Promise<void> {}
  async startDragging(): Promise<void> {}
  async startResizeDragging(_d: string): Promise<void> {}
}

export function getCurrentWindow(): Window {
  return Window.getCurrent();
}
export function getAllWindows(): Promise<Window[]> {
  allow("get-all-windows");
  return Window.getAll();
}

/** The usable area: the screen minus the skin's taskbar, dock or top bar. Sizes follow `packages/sim/desktop-frame.mjs`. */
function workArea(): { x: number; y: number; width: number; height: number } {
  const os = host().os;
  const top = os === "mac" ? 24 : os === "linux" ? 28 : 0;
  const bottom = os === "windows" ? 48 : os === "mac" ? 76 : 60;
  return { x: 0, y: top, width: SCREEN.width, height: SCREEN.height - top - bottom };
}

function monitor(): Monitor {
  const s = new PhysicalSize(SCREEN.width, SCREEN.height);
  const wa = workArea();
  return {
    name: "Simulated display",
    size: s,
    position: new PhysicalPosition(0, 0),
    workArea: { position: new PhysicalPosition(wa.x, wa.y), size: new PhysicalSize(wa.width, wa.height) },
    scaleFactor: 1,
  };
}
export async function currentMonitor(): Promise<Monitor | null> {
  return monitor();
}
export async function primaryMonitor(): Promise<Monitor | null> {
  return monitor();
}
export async function availableMonitors(): Promise<Monitor[]> {
  return [monitor()];
}
export async function monitorFromPoint(_x: number, _y: number): Promise<Monitor | null> {
  return monitor();
}
export async function cursorPosition(): Promise<PhysicalPosition> {
  return new PhysicalPosition(0, 0);
}
export { workArea as _workArea };
