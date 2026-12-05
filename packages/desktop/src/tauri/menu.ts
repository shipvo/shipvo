import { host, nextId, state, toHostAccelerator, windowId } from "./_host.ts";
import type { MenuItem as HostMenuItem } from "../types.ts";
import { LogicalPosition, PhysicalPosition, Position } from "./dpi.ts";

export type MenuItemAction = (id: string) => void;
export type MenuItemKind = "MenuItem" | "Predefined" | "Check" | "Icon" | "Submenu" | "Menu";

export type MenuItemOptions = { id?: string; text: string; enabled?: boolean; accelerator?: string; action?: MenuItemAction };
export type CheckMenuItemOptions = MenuItemOptions & { checked?: boolean };
export type IconMenuItemOptions = MenuItemOptions & { icon?: unknown };
export type SubmenuOptions = { id?: string; text: string; enabled?: boolean; items?: MenuEntry[] };
export type MenuOptions = { id?: string; items?: MenuEntry[] };
export type PredefinedMenuItemOptions = { text?: string; item: PredefinedName | { About: unknown } };
export type PredefinedName =
  | "Separator" | "Copy" | "Cut" | "Paste" | "SelectAll" | "Undo" | "Redo" | "Minimize" | "Maximize"
  | "Fullscreen" | "Hide" | "HideOthers" | "ShowAll" | "CloseWindow" | "Quit" | "Services" | "BringAllToFront";
export const NativeIcon = {} as const;

const PREDEFINED: Record<string, { role: string; label: string; accel?: string }> = {
  Copy: { role: "copy", label: "Copy", accel: "CmdOrCtrl+C" },
  Cut: { role: "cut", label: "Cut", accel: "CmdOrCtrl+X" },
  Paste: { role: "paste", label: "Paste", accel: "CmdOrCtrl+V" },
  SelectAll: { role: "selectAll", label: "Select All", accel: "CmdOrCtrl+A" },
  Undo: { role: "undo", label: "Undo", accel: "CmdOrCtrl+Z" },
  Redo: { role: "redo", label: "Redo" },
  Minimize: { role: "minimize", label: "Minimize" },
  Maximize: { role: "zoom", label: "Maximize" },
  Fullscreen: { role: "togglefullscreen", label: "Toggle Full Screen" },
  Hide: { role: "hide", label: "Hide" },
  HideOthers: { role: "hideOthers", label: "Hide Others" },
  ShowAll: { role: "unhide", label: "Show All" },
  CloseWindow: { role: "close", label: "Close Window" },
  Quit: { role: "quit", label: "Quit" },
  Services: { role: "services", label: "Services" },
  BringAllToFront: { role: "front", label: "Bring All to Front" },
  About: { role: "about", label: "About" },
};

let rids = 0;

abstract class Entry {
  kind: MenuItemKind = "MenuItem";
  rid = ++rids;
  id: string;
  parent: Container | null = null;
  constructor(id?: string) {
    this.id = id ?? `tauri-item-${nextId()}`;
  }
  abstract toHost(withClick: boolean): HostMenuItem;
  protected touch(): void {
    root(this)?.resync();
  }
}

function root(e: Entry | Container): Container | null {
  let cur: Entry | Container = e;
  while (cur.parent) cur = cur.parent;
  return cur instanceof Container ? cur : null;
}

export class MenuItem extends Entry {
  kind: MenuItemKind = "MenuItem";
  #text: string;
  #enabled: boolean;
  #accelerator: string | undefined;
  action: MenuItemAction | undefined;
  constructor(opts: MenuItemOptions) {
    super(opts.id);
    this.#text = opts.text;
    this.#enabled = opts.enabled !== false;
    this.#accelerator = opts.accelerator;
    this.action = opts.action;
  }
  static async new(opts: MenuItemOptions): Promise<MenuItem> {
    return new MenuItem(opts);
  }
  async text(): Promise<string> {
    return this.#text;
  }
  async setText(text: string): Promise<void> {
    this.#text = text;
    this.touch();
  }
  async isEnabled(): Promise<boolean> {
    return this.#enabled;
  }
  async setEnabled(enabled: boolean): Promise<void> {
    this.#enabled = enabled;
    this.touch();
  }
  async setAccelerator(accelerator: string | null): Promise<void> {
    this.#accelerator = accelerator ?? undefined;
    this.touch();
  }
  toHost(withClick: boolean): HostMenuItem {
    const out: HostMenuItem = { id: this.id, label: this.#text, type: "normal", enabled: this.#enabled };
    if (this.#accelerator) out.accelerator = toHostAccelerator(this.#accelerator);
    if (withClick) out.click = () => this.action?.(this.id);
    return out;
  }
}

export class CheckMenuItem extends Entry {
  kind: MenuItemKind = "Check";
  #text: string;
  #enabled: boolean;
  #checked: boolean;
  #accelerator: string | undefined;
  action: MenuItemAction | undefined;
  constructor(opts: CheckMenuItemOptions) {
    super(opts.id);
    this.#text = opts.text;
    this.#enabled = opts.enabled !== false;
    this.#checked = !!opts.checked;
    this.#accelerator = opts.accelerator;
    this.action = opts.action;
  }
  static async new(opts: CheckMenuItemOptions): Promise<CheckMenuItem> {
    return new CheckMenuItem(opts);
  }
  async text(): Promise<string> {
    return this.#text;
  }
  async setText(text: string): Promise<void> {
    this.#text = text;
    this.touch();
  }
  async isEnabled(): Promise<boolean> {
    return this.#enabled;
  }
  async setEnabled(enabled: boolean): Promise<void> {
    this.#enabled = enabled;
    this.touch();
  }
  async isChecked(): Promise<boolean> {
    return this.#checked;
  }
  async setChecked(checked: boolean): Promise<void> {
    this.#checked = checked;
    this.touch();
  }
  async setAccelerator(accelerator: string | null): Promise<void> {
    this.#accelerator = accelerator ?? undefined;
    this.touch();
  }
  toHost(withClick: boolean): HostMenuItem {
    const out: HostMenuItem = { id: this.id, label: this.#text, type: "checkbox", enabled: this.#enabled, checked: this.#checked };
    if (this.#accelerator) out.accelerator = toHostAccelerator(this.#accelerator);
    if (withClick) {
      out.click = () => {
        this.#checked = !this.#checked;
        this.touch();
        this.action?.(this.id);
      };
    }
    return out;
  }
}

/** The icon is ignored: the simulated menus draw no icons. */
export class IconMenuItem extends MenuItem {
  kind: MenuItemKind = "Icon";
  static async new(opts: IconMenuItemOptions): Promise<IconMenuItem> {
    return new IconMenuItem(opts);
  }
  async setIcon(_icon: unknown): Promise<void> {}
}

export class PredefinedMenuItem extends Entry {
  kind: MenuItemKind = "Predefined";
  #name: string;
  #text: string | undefined;
  constructor(opts: PredefinedMenuItemOptions) {
    super();
    this.#name = typeof opts.item === "string" ? opts.item : "About";
    this.#text = opts.text;
  }
  static async new(opts: PredefinedMenuItemOptions): Promise<PredefinedMenuItem> {
    return new PredefinedMenuItem(opts);
  }
  async text(): Promise<string> {
    return this.#text ?? PREDEFINED[this.#name]?.label ?? "";
  }
  async setText(text: string): Promise<void> {
    this.#text = text;
    this.touch();
  }
  toHost(_withClick: boolean): HostMenuItem {
    if (this.#name === "Separator") return { type: "separator" };
    const p = PREDEFINED[this.#name];
    const out: HostMenuItem = { id: this.id, role: p.role, label: this.#text ?? p.label };
    if (p.accel) out.accelerator = p.accel;
    return out;
  }
}

type MenuEntry = Entry | Container | MenuItemOptions | PredefinedMenuItemOptions;

abstract class Container extends Entry {
  protected children: Entry[] = [];
  applied: { app: true } | { window: string } | { tray: string } | { popup: true } | null = null;

  protected adopt(items: unknown[] | undefined): void {
    for (const it of items ?? []) this.children.push(this.own(it));
  }
  protected own(it: unknown): Entry {
    let e: Entry;
    if (it instanceof Entry) e = it;
    else if (it && typeof it === "object" && "item" in it) e = new PredefinedMenuItem(it as PredefinedMenuItemOptions);
    else e = new MenuItem(it as MenuItemOptions);
    e.parent = this;
    return e;
  }
  async append(items: MenuEntry | MenuEntry[]): Promise<void> {
    for (const it of Array.isArray(items) ? items : [items]) this.children.push(this.own(it));
    this.touch();
  }
  async prepend(items: MenuEntry | MenuEntry[]): Promise<void> {
    this.children.unshift(...(Array.isArray(items) ? items : [items]).map((i) => this.own(i)));
    this.touch();
  }
  async insert(items: MenuEntry | MenuEntry[], position: number): Promise<void> {
    this.children.splice(position, 0, ...(Array.isArray(items) ? items : [items]).map((i) => this.own(i)));
    this.touch();
  }
  async remove(item: Entry): Promise<void> {
    const i = this.children.indexOf(item);
    if (i >= 0) this.children.splice(i, 1);
    this.touch();
  }
  async removeAt(position: number): Promise<Entry | null> {
    const [gone] = this.children.splice(position, 1);
    this.touch();
    return gone ?? null;
  }
  async items(): Promise<Entry[]> {
    return [...this.children];
  }
  async get(id: string): Promise<Entry | null> {
    for (const c of this.children) {
      if (c.id === id) return c;
      if (c instanceof Container) {
        const f = await c.get(id);
        if (f) return f;
      }
    }
    return null;
  }
  hostItems(withClick = true): HostMenuItem[] {
    return this.children.map((c) => c.toHost(withClick));
  }
  /** Used by `TrayIcon`: the host items for this menu. */
  _hostItems(): HostMenuItem[] {
    return this.hostItems(true);
  }
  /** Push the current shape to wherever this menu is shown. */
  resync(): void {
    const a = this.applied;
    if (!a) return;
    const h = host();
    if ("app" in a) h.menu.setApplicationMenu(this.hostItems());
    else if ("window" in a) h.windows.setMenu(a.window, this.hostItems());
    else if ("tray" in a) h.tray.update(a.tray, { menu: this.hostItems() });
  }
  protected findById(id: string): Entry | null {
    const walk = (list: Entry[]): Entry | null => {
      for (const c of list) {
        if (c.id === id) return c;
        if (c instanceof Container) {
          const f = walk(c.children);
          if (f) return f;
        }
      }
      return null;
    };
    return walk(this.children);
  }
}

export class Submenu extends Container {
  kind: MenuItemKind = "Submenu";
  #text: string;
  #enabled: boolean;
  constructor(opts: SubmenuOptions) {
    super(opts.id);
    this.#text = opts.text;
    this.#enabled = opts.enabled !== false;
    this.adopt(opts.items);
  }
  static async new(opts: SubmenuOptions): Promise<Submenu> {
    return new Submenu(opts);
  }
  async text(): Promise<string> {
    return this.#text;
  }
  async setText(text: string): Promise<void> {
    this.#text = text;
    this.touch();
  }
  async isEnabled(): Promise<boolean> {
    return this.#enabled;
  }
  async setEnabled(enabled: boolean): Promise<void> {
    this.#enabled = enabled;
    this.touch();
  }
  async setAsWindowsMenuForNSApp(): Promise<void> {}
  async setAsHelpMenuForNSApp(): Promise<void> {}
  toHost(withClick: boolean): HostMenuItem {
    return { id: this.id, label: this.#text, type: "submenu", enabled: this.#enabled, submenu: this.hostItems(withClick) };
  }
}

export class Menu extends Container {
  kind: MenuItemKind = "Menu";
  constructor(opts: MenuOptions = {}) {
    super(opts.id);
    this.adopt(opts.items);
  }
  static async new(opts?: MenuOptions): Promise<Menu> {
    return new Menu(opts);
  }
  /** A small standard menu: File, Edit and Window. */
  static async default(): Promise<Menu> {
    const p = (item: PredefinedName) => new PredefinedMenuItem({ item });
    return new Menu({
      items: [
        new Submenu({ text: "File", items: [p("CloseWindow"), p("Quit")] }),
        new Submenu({ text: "Edit", items: [p("Undo"), p("Redo"), p("Separator"), p("Cut"), p("Copy"), p("Paste"), p("SelectAll")] }),
        new Submenu({ text: "Window", items: [p("Minimize"), p("Maximize")] }),
      ],
    });
  }
  toHost(withClick: boolean): HostMenuItem {
    return { id: this.id, type: "submenu", submenu: this.hostItems(withClick) };
  }
  /** Make this the application menu (the global bar on mac, every window's menu bar elsewhere). */
  async setAsAppMenu(): Promise<Menu | null> {
    const st = state();
    const prev = st.activeMenu as Menu | null;
    if (prev && prev !== this) prev.applied = null;
    st.activeMenu = this;
    this.applied = { app: true };
    host().menu.setApplicationMenu(this.hostItems());
    return prev && prev !== this ? prev : null;
  }
  async setAsWindowMenu(window?: { label: string }): Promise<Menu | null> {
    const label = window?.label ?? windowId();
    this.applied = { window: label };
    host().windows.setMenu(label, this.hostItems());
    return null;
  }
  async removeAsAppMenu(): Promise<Menu | null> {
    this.applied = null;
    host().menu.setApplicationMenu(null);
    return null;
  }
  /** Show the menu at a point and run the chosen item's action. */
  async popup(at?: LogicalPosition | PhysicalPosition | Position | { x: number; y: number }, window?: { label: string }): Promise<void> {
    const p = at ? (at instanceof Position ? at.position : at) : undefined;
    const id = await host().menu.popup(this.hostItems(false), p ? { x: p.x, y: p.y, windowId: window?.label } : window ? { x: 0, y: 0, windowId: window.label } : undefined);
    if (!id) return;
    const hit = this.findById(id);
    if (hit instanceof MenuItem || hit instanceof CheckMenuItem) hit.action?.(id);
  }
}
