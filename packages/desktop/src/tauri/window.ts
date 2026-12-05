import { host, state, windowId } from "./_host.ts";
import { addListener, dispatch, targetLabel } from "./_bus.ts";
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
  static getAll(): Window[] {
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
    return addListener(event, handler as EventCallback<never>, windowId(), this.label);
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
  async emit<T>(event: string, payload?: T): Promise<void> {
    dispatch(event, payload, this.label);
  }
  async emitTo<T>(target: string | EventTargetSpec, event: string, payload?: T): Promise<void> {
    dispatch(event, payload, targetLabel(target));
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
  /** Handlers run before the window closes; one that calls `preventDefault()` keeps it open. */
  async onCloseRequested(handler: (event: CloseRequestedEvent) => void | Promise<void>): Promise<UnlistenFn> {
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
    return flags(this.label).resizable !== false;
  }
  async isMinimizable(): Promise<boolean> {
    return true;
  }
  async isClosable(): Promise<boolean> {
    return true;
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
    host().windows.setTitle(this.label, title);
  }
  async maximize(): Promise<void> {
    host().windows.maximize(this.label);
  }
  async unmaximize(): Promise<void> {
    if (this.info().maximized) host().windows.restore(this.label);
  }
  async toggleMaximize(): Promise<void> {
    if (this.info().maximized) host().windows.restore(this.label);
    else host().windows.maximize(this.label);
  }
  async minimize(): Promise<void> {
    host().windows.minimize(this.label);
  }
  async unminimize(): Promise<void> {
    if (this.info().minimized) host().windows.restore(this.label);
  }
  async show(): Promise<void> {
    host().windows.show(this.label);
  }
  async hide(): Promise<void> {
    host().windows.hide(this.label);
  }
  async setFocus(): Promise<void> {
    host().windows.focus(this.label);
  }
  async setFullscreen(fullscreen: boolean): Promise<void> {
    host().windows.setFullscreen(this.label, fullscreen);
  }
  /** Runs `onCloseRequested` handlers, then closes unless one prevented it. */
  async close(): Promise<void> {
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
    if (host().windows.get(this.label)) host().windows.close(this.label);
  }
  async setSize(s: LogicalSize | PhysicalSize | { width: number; height: number }): Promise<void> {
    host().windows.setBounds(this.label, size(s));
  }
  async setPosition(p: LogicalPosition | PhysicalPosition | { x: number; y: number }): Promise<void> {
    host().windows.setBounds(this.label, pos(p));
  }
  async center(): Promise<void> {
    const w = this.info();
    host().windows.setBounds(this.label, {
      x: Math.round((SCREEN.width - w.width) / 2),
      y: Math.round((SCREEN.height - w.height) / 2),
    });
  }
  async setResizable(resizable: boolean): Promise<void> {
    flags(this.label).resizable = resizable;
  }
  async setDecorations(decorations: boolean): Promise<void> {
    flags(this.label).decorations = decorations;
  }
  async setAlwaysOnTop(on: boolean): Promise<void> {
    flags(this.label).alwaysOnTop = on;
  }
  async setMinSize(_s: LogicalSize | PhysicalSize | null): Promise<void> {}
  async setMaxSize(_s: LogicalSize | PhysicalSize | null): Promise<void> {}
  async setMaximizable(_v: boolean): Promise<void> {}
  async setMinimizable(_v: boolean): Promise<void> {}
  async setClosable(_v: boolean): Promise<void> {}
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
  return Promise.resolve(Window.getAll());
}

function monitor(): Monitor {
  const s = new PhysicalSize(SCREEN.width, SCREEN.height);
  return { name: "Simulated display", size: s, position: new PhysicalPosition(0, 0), workArea: { position: new PhysicalPosition(0, 0), size: s }, scaleFactor: 1 };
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
