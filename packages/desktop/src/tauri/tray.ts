import { host } from "./_host.ts";
import { need } from "./_caps.ts";
import { ignored } from "./_unsupported.ts";
import { Menu, Submenu } from "./menu.ts";

export type TrayIconEvent = {
  type: "Click" | "DoubleClick" | "Enter" | "Move" | "Leave";
  id: string;
  button?: "Left" | "Right" | "Middle";
  buttonState?: "Up" | "Down";
  position: { x: number; y: number };
  rect: { position: { x: number; y: number }; size: { width: number; height: number } };
};
export type TrayIconOptions = {
  id?: string;
  icon?: unknown;
  menu?: Menu | Submenu;
  tooltip?: string;
  title?: string;
  tempDirPath?: string;
  iconAsTemplate?: boolean;
  /** Old name of `showMenuOnLeftClick`. */
  menuOnLeftClick?: boolean;
  showMenuOnLeftClick?: boolean;
  showMenuOnRightClick?: boolean;
  action?: (event: TrayIconEvent) => void;
};

type HostTray = ReturnType<typeof host>["tray"] & {
  on?: (event: "click" | "right-click" | "double-click", cb: (arg: unknown, extra?: unknown) => void) => (() => void) | void;
};

const trays = new Map<string, TrayIcon>();

/** An icon in the simulated tray. The image is ignored; the tooltip and menu are shown. */
export class TrayIcon {
  id: string;
  rid: number;
  #menu: Menu | Submenu | undefined;
  #options: TrayIconOptions;
  #offs: (() => void)[] = [];
  showMenuOnLeftClick: boolean;
  showMenuOnRightClick: boolean;

  constructor(id: string, options: TrayIconOptions = {}) {
    this.id = id;
    this.rid = 0;
    this.#options = options;
    this.#menu = options.menu;
    this.showMenuOnLeftClick = options.showMenuOnLeftClick ?? options.menuOnLeftClick ?? true;
    this.showMenuOnRightClick = options.showMenuOnRightClick ?? true;
  }

  static async new(options: TrayIconOptions = {}): Promise<TrayIcon> {
    need("core:tray:allow-new", "plugin:tray|new");
    const h = host();
    const id = h.tray.create({
      id: options.id,
      tooltip: h.os === "linux" ? undefined : options.tooltip,
      title: h.os === "windows" ? undefined : options.title,
      menu: options.menu?._hostItems(),
    });
    const t = new TrayIcon(id, options);
    if (options.menu) options.menu.applied = { tray: id };
    t.#wire();
    trays.set(id, t);
    return t;
  }

  /** Pointer events. Real Tauri emits none on Linux. */
  #wire(): void {
    const action = this.#options.action;
    const h = host();
    const tray = h.tray as HostTray;
    if (!action || h.os === "linux" || typeof tray.on !== "function") return;
    const make = (type: TrayIconEvent["type"], button: "Left" | "Right", state?: "Up" | "Down") => (arg: unknown, extra?: unknown): void => {
      const info = (typeof arg === "object" && arg ? arg : (extra as object | undefined) ?? {}) as { id?: string; x?: number; y?: number };
      const who = typeof arg === "string" ? arg : info.id;
      if (who !== this.id) return;
      const position = { x: info.x ?? 0, y: info.y ?? 0 };
      action({ type, id: this.id, button, buttonState: state, position, rect: { position, size: { width: 24, height: 24 } } });
    };
    const left = make("Click", "Left", "Down");
    const leftUp = make("Click", "Left", "Up");
    const right = make("Click", "Right", "Down");
    const rightUp = make("Click", "Right", "Up");
    const dbl = make("DoubleClick", "Left");
    const subs = [
      tray.on("click", (a: unknown, e?: unknown) => { left(a, e); leftUp(a, e); }),
      tray.on("right-click", (a: unknown, e?: unknown) => { right(a, e); rightUp(a, e); }),
      tray.on("double-click", dbl),
    ];
    for (const off of subs) if (typeof off === "function") this.#offs.push(off);
  }

  static async getById(id: string): Promise<TrayIcon | null> {
    return trays.get(id) ?? null;
  }
  static async removeById(id: string): Promise<void> {
    const t = trays.get(id);
    if (t) await t.close();
    else host().tray.remove(id);
  }
  async setIcon(_icon: unknown): Promise<void> {}
  async setIconAsTemplate(_v: boolean): Promise<void> {}
  async setIconTemplated(_v: boolean): Promise<void> {}
  async setNativeIcon(_v: unknown): Promise<void> {}
  /** On Linux, once a menu is set, `setMenu(null)` has no effect (real Tauri behaviour). */
  async setMenu(menu: Menu | Submenu | null): Promise<void> {
    if (!menu && this.#menu && host().os === "linux") return ignored("tray", "setMenu(null)");
    if (this.#menu) this.#menu.applied = null;
    this.#menu = menu ?? undefined;
    if (menu) menu.applied = { tray: this.id };
    host().tray.update(this.id, { menu: menu ? menu._hostItems() : [] });
  }
  /** Not supported on Linux. */
  async setTooltip(tooltip: string | null): Promise<void> {
    if (host().os === "linux") return ignored("tray", "setTooltip");
    host().tray.update(this.id, { tooltip: tooltip ?? "" });
  }
  /** Not supported on Windows. */
  async setTitle(title: string | null): Promise<void> {
    if (host().os === "windows") return ignored("tray", "setTitle");
    host().tray.update(this.id, { title: title ?? "" });
  }
  async setVisible(visible: boolean): Promise<void> {
    const h = host();
    const shown = h.tray.list().some((t) => t.id === this.id);
    if (!visible && shown) h.tray.remove(this.id);
    else if (visible && !shown) {
      h.tray.create({ id: this.id, tooltip: this.#options.tooltip, title: this.#options.title, menu: this.#menu?._hostItems() });
    }
  }
  async setTempDirPath(_path: string | null): Promise<void> {}
  async setShowMenuOnLeftClick(v: boolean): Promise<void> {
    this.showMenuOnLeftClick = v;
  }
  async setShowMenuOnRightClick(v: boolean): Promise<void> {
    this.showMenuOnRightClick = v;
  }
  /** Open the tray menu now. */
  async showMenu(): Promise<void> {
    await host().tray.click(this.id);
  }
  async close(): Promise<void> {
    for (const off of this.#offs.splice(0)) off();
    host().tray.remove(this.id);
    trays.delete(this.id);
  }
}
