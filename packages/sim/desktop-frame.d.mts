export type DesktopOS = "windows" | "mac" | "linux";
export type DesktopMenuItem = {
  id?: string;
  label?: string;
  type?: "normal" | "separator" | "submenu" | "checkbox" | "radio";
  role?: string;
  accelerator?: string;
  enabled?: boolean;
  checked?: boolean;
  visible?: boolean;
  submenu?: DesktopMenuItem[];
  click?: () => void;
};
export type DesktopSkin = {
  label: string;
  /** Desktop size in CSS pixels. */
  width: number;
  height: number;
  /** Title bar height in pixels. */
  titleBar: number;
  /** Which side the window buttons sit on. */
  buttons: "left" | "right";
  /** "global" is a bar at the top of the screen (mac); "window" is a bar inside each window. */
  menu: "global" | "window";
  /** "taskbar" (windows), "dock" (mac), "panel" (linux: top panel plus a dock-like bar). */
  bar: "taskbar" | "dock" | "panel";
  tray: "bar-right" | "menu-bar-right" | "panel-right";
  toast: "bottom-right" | "top-right" | "top-center";
  /** Where the primary button sits in a dialog's button row. */
  dialogButtons: "primary-first" | "primary-last";
  radius: number;
  /** Space the windows layer leaves at the top and bottom, in pixels. */
  top: number;
  bottom: number;
  font: string;
  colors: { light: Record<string, string>; dark: Record<string, string> };
};
export type DesktopFrame = {
  width: number;
  height: number;
  html: string;
  css: string;
};
export type DesktopChrome = {
  windowHtml(w: { os: DesktopOS; id: string; title: string; focused: boolean; maximized: boolean; frameless?: boolean; menu?: DesktopMenuItem[]; minimized?: boolean; /** A system app icon (inline SVG). */ icon?: string }): string;
  menuBarHtml(os: DesktopOS, appName: string, menu: DesktopMenuItem[]): string;
  taskbarItemHtml(w: { os: DesktopOS; id: string; title: string; focused: boolean; minimized: boolean; /** A system app icon (inline SVG) and its id. */ icon?: string; appId?: string }): string;
  trayItemHtml(t: { id: string; tooltip: string; title?: string }): string;
};
export const DESKTOP_SKINS: Record<DesktopOS, DesktopSkin>;
/** The desktop surface with every slot the host fills, a wallpaper and a clock. `css` skins all three OSes in light and dark from `data-os` and `data-dark` on the root. */
export function renderDesktop(options?: { os?: DesktopOS; dark?: boolean; app?: string }): DesktopFrame;
export const desktopChrome: DesktopChrome;
/** The ids of the built-in wallpapers (pure CSS, selected with data-wallpaper on the desktop root). "default" is the OS's own. */
export const WALLPAPER_IDS: string[];
/** Browser script that keeps the clock live and follows `data-os`. */
export function desktopStatusScript(): string;
/** The clock text for an OS. */
export function formatClock(os: DesktopOS, date: Date): { time: string; date: string };
/** Shows an Electron-style accelerator the way the OS shows it ("CmdOrCtrl+S" is "⌘S" on mac, "Ctrl+S" elsewhere). */
export function formatAccelerator(accelerator: string, os?: DesktopOS): string;
