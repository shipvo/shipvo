import { host } from "./_host.ts";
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
  menuOnLeftClick?: boolean;
  showMenuOnLeftClick?: boolean;
  action?: (event: TrayIconEvent) => void;
};

const trays = new Map<string, TrayIcon>();

/** An icon in the simulated tray. The image is ignored; the tooltip and menu are shown. */
export class TrayIcon {
  id: string;
  rid: number;
  #menu: Menu | Submenu | undefined;
  constructor(id: string, menu?: Menu | Submenu) {
    this.id = id;
    this.rid = 0;
    this.#menu = menu;
  }
  static async new(options: TrayIconOptions = {}): Promise<TrayIcon> {
    const h = host();
    const id = h.tray.create({
      id: options.id,
      tooltip: options.tooltip,
      title: options.title,
      menu: options.menu?._hostItems(),
    });
    const t = new TrayIcon(id, options.menu);
    if (options.menu) options.menu.applied = { tray: id };
    trays.set(id, t);
    return t;
  }
  static async getById(id: string): Promise<TrayIcon | null> {
    return trays.get(id) ?? null;
  }
  static async removeById(id: string): Promise<void> {
    host().tray.remove(id);
    trays.delete(id);
  }
  async setIcon(_icon: unknown): Promise<void> {}
  async setMenu(menu: Menu | Submenu | null): Promise<void> {
    if (this.#menu) this.#menu.applied = null;
    this.#menu = menu ?? undefined;
    if (menu) menu.applied = { tray: this.id };
    host().tray.update(this.id, { menu: menu ? menu._hostItems() : [] });
  }
  async setTooltip(tooltip: string | null): Promise<void> {
    host().tray.update(this.id, { tooltip: tooltip ?? "" });
  }
  async setTitle(title: string | null): Promise<void> {
    host().tray.update(this.id, { title: title ?? "" });
  }
  async setVisible(visible: boolean): Promise<void> {
    if (!visible) host().tray.remove(this.id);
  }
  async setTempDirPath(_path: string | null): Promise<void> {}
  async setIconAsTemplate(_v: boolean): Promise<void> {}
  async setShowMenuOnLeftClick(_v: boolean): Promise<void> {}
  async close(): Promise<void> {
    host().tray.remove(this.id);
    trays.delete(this.id);
  }
}
