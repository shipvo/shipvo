// Shared names for the Shipvo desktop simulator. Every stream imports from here.
// Erasable TypeScript only: this file is served to the browser with types stripped and run by `node --test` directly.

import type { SystemApp, SystemLayer } from "./system/types.ts";

export type DesktopOS = "windows" | "mac" | "linux";

/** What `process.platform` reports for each skin. */
export const NODE_PLATFORM = { windows: "win32", mac: "darwin", linux: "linux" } as const;
export type NodePlatform = (typeof NODE_PLATFORM)[DesktopOS];

/** Config the run page sets on the top page before the app loads: `globalThis.__SHIPVO_DESKTOP__`. */
export type DesktopConfig = { os: DesktopOS; dark: boolean; app: string };

// ---- menus ----

export type MenuItem = {
  id?: string;
  label?: string;
  type?: "normal" | "separator" | "submenu" | "checkbox" | "radio";
  /** An Electron-style role such as "copy", "quit" or "editMenu". A role gives a default label, accelerator and action. */
  role?: string;
  /** Electron's spelling: `CmdOrCtrl+S`. `CmdOrCtrl` means Cmd on mac and Ctrl elsewhere. */
  accelerator?: string;
  enabled?: boolean;
  checked?: boolean;
  visible?: boolean;
  submenu?: MenuItem[];
  click?: () => void;
};

// ---- windows ----

export type WindowOptions = {
  id?: string; title?: string; url?: string;
  x?: number; y?: number; width?: number; height?: number; minWidth?: number; minHeight?: number;
  resizable?: boolean; frameless?: boolean; modal?: boolean; parent?: string; show?: boolean;
};
export type WindowBounds = { x: number; y: number; width: number; height: number };
export type WindowInfo = {
  id: string; title: string; x: number; y: number; width: number; height: number;
  focused: boolean; minimized: boolean; maximized: boolean; fullscreen: boolean; visible: boolean; url: string;
  /** Only on a system app's window (Files, Settings...): true, and the app's id. The app's own windows have neither. */
  system?: boolean; appId?: string;
};
/** A window whose content is a DOM element a system app draws into, not the app's iframe. */
export type SystemWindowOptions = WindowOptions & {
  appId: string; icon?: string;
  /** Called once with the content element. Returns the function that cleans up when the window closes. */
  mount(content: HTMLElement): (() => void) | void;
};
export type WindowAction =
  | "create" | "close" | "focus" | "blur" | "minimize" | "maximize" | "restore" | "move" | "resize"
  | "title" | "menu" | "show" | "hide" | "fullscreen" | "load" | "close-requested" | "zoom";
/** What the `"window"` event carries. `info` is the last known state (also for `close`). */
export type WindowEvent = { action: WindowAction; id: string; info: WindowInfo };

// ---- log ----

export type LogEntry = { t: number; kind: string; simulated: true; detail: Record<string, unknown> };

// ---- chrome (implemented by @shipvo/sim/desktop-frame.mjs) ----

export type DesktopChrome = {
  windowHtml(w: { os: DesktopOS; id: string; title: string; focused: boolean; maximized: boolean; frameless?: boolean; menu?: MenuItem[]; /** A system app's icon (inline SVG). */ icon?: string }): string;
  /** The mac global bar; "" on windows and linux. */
  menuBarHtml(os: DesktopOS, appName: string, menu: MenuItem[]): string;
  taskbarItemHtml(w: { os: DesktopOS; id: string; title: string; focused: boolean; minimized: boolean; /** A system app's icon (inline SVG) and id. */ icon?: string; appId?: string }): string;
  trayItemHtml(t: { id: string; tooltip: string; title?: string }): string;
};

// ---- host state and events ----

export type DesktopPatch = { os?: DesktopOS; dark?: boolean; online?: boolean; locale?: string };
export type DesktopState = { os: DesktopOS; platform: NodePlatform; dark: boolean; online: boolean; locale: string };
export type HostEventMap = {
  change: DesktopState;
  window: WindowEvent;
  log: LogEntry;
  /** mac only: the dock icon was clicked. `hasVisibleWindows` is false when every window is closed or minimized. */
  activate: { hasVisibleWindows: boolean };
  /** The last window closed. `willQuit` is the platform default: true on windows and linux, false on mac. */
  "window-all-closed": { willQuit: boolean };
};

// ---- fs ----

export type FsError = Error & { code: "ENOENT" | "EEXIST" | "EISDIR" | "ENOTDIR" | "ENOTEMPTY" | "EPERM" | "EINVAL"; syscall: string; path: string };
export type DirEntry = { name: string; isDirectory: boolean };
export type FsStat = { isFile: boolean; isDirectory: boolean; size: number; mtimeMs: number };
export type DesktopFs = {
  /** With an encoding ("utf8", "base64", "hex") returns a string; without one returns the bytes. */
  readFile(path: string, encoding?: string): string | Uint8Array;
  writeFile(path: string, data: string | Uint8Array): void;
  readdir(path: string): DirEntry[];
  stat(path: string): FsStat | null;
  mkdir(path: string, opts?: { recursive?: boolean }): void;
  rm(path: string, opts?: { recursive?: boolean }): void;
  rename(from: string, to: string): void;
  exists(path: string): boolean;
};

export type PathName = "home" | "desktop" | "documents" | "downloads" | "appData" | "userData" | "temp" | "exe";
export type DesktopPaths = {
  get(name: PathName): string;
  readonly sep: string;
  join(...parts: string[]): string;
  basename(p: string, ext?: string): string;
  dirname(p: string): string;
  extname(p: string): string;
};

// ---- dialogs ----

export type FileFilter = { name: string; extensions: string[] };
export type OpenDialogOptions = {
  title?: string; defaultPath?: string; filters?: FileFilter[];
  properties?: ("openFile" | "openDirectory" | "multiSelections")[]; windowId?: string;
  /** The label of the confirm button (Electron `buttonLabel`). */
  buttonLabel?: string;
  /** Show files and folders whose names start with a dot. Off by default. */
  showHiddenFiles?: boolean;
};
export type SaveDialogOptions = { title?: string; defaultPath?: string; filters?: FileFilter[]; windowId?: string; buttonLabel?: string; showHiddenFiles?: boolean };
export type MessageBoxOptions = {
  type?: "none" | "info" | "warning" | "error" | "question"; title?: string; message: string; detail?: string;
  buttons?: string[]; defaultId?: number; cancelId?: number; checkboxLabel?: string; windowId?: string;
};
export type MessageBoxResult = { response: number; checked: boolean };
export type DesktopDialog = {
  open(opts?: OpenDialogOptions): Promise<string[] | null>;
  save(opts?: SaveDialogOptions): Promise<string | null>;
  message(opts: MessageBoxOptions): Promise<MessageBoxResult>;
};

// ---- clipboard, notifications, tray, shortcuts, shell, theme ----

export type DesktopClipboard = { readText(): string; writeText(text: string): void; clear(): void };

export type NotificationOptions = {
  title: string; body?: string; silent?: boolean; id?: string;
  /** Remove the toast after this many milliseconds. Without it a toast stays until it is clicked or closed. */
  timeoutMs?: number;
};
export type NotificationInfo = { id: string; title: string; body: string; silent: boolean; t: number; closed?: "click" | "close" | "timeout" | "replaced" };
export type DesktopNotifications = {
  show(opts: NotificationOptions): string;
  list(): NotificationInfo[];
  /** Every notification shown since the last reset, including closed ones (the notification centre). */
  history(): NotificationInfo[];
  click(id: string): boolean;
  close(id: string): boolean;
  on(event: "click" | "close", cb: (n: NotificationInfo) => void): () => void;
};

export type TrayOptions = {
  id?: string; tooltip?: string; title?: string; menu?: MenuItem[];
  /** Open the menu on a left click. Default: mac true, windows and linux false. */
  menuOnLeftClick?: boolean;
  /** Open the menu on a right click. Default: true. */
  menuOnRightClick?: boolean;
};
export type TrayInfo = { id: string; tooltip: string; title: string; menu: MenuItem[]; menuOnLeftClick: boolean; menuOnRightClick: boolean };
export type TrayEventName = "click" | "right-click" | "double-click" | "middle-click" | "mouse-enter" | "mouse-leave" | "mouse-move";
export type TrayEvent = {
  type: TrayEventName; id: string; button: "left" | "right" | "middle"; count: number;
  position: { x: number; y: number }; rect: { x: number; y: number; width: number; height: number };
  /** The same as `position` (x, y) and `rect` (bounds), under the names the stand-ins read. */
  x: number; y: number; bounds: { x: number; y: number; width: number; height: number };
  /** True when this click opened the tray menu. */
  openedMenu: boolean;
};
export type DesktopTray = {
  create(opts?: TrayOptions): string;
  update(id: string, patch: Partial<Omit<TrayOptions, "id">>): boolean;
  remove(id: string): boolean;
  /** Opens the tray item's menu. Resolves with the chosen item's id (or label), or null when dismissed or when there is no menu. */
  click(id: string): Promise<string | null>;
  list(): TrayInfo[];
  /** Pointer events on the tray icon as the platform reports them. Linux reports click, right-click and double-click only. */
  on(event: TrayEventName, cb: (e: TrayEvent) => void): () => void;
  /** Does what a real pointer does on the tray icon on this OS: emits the event and opens the menu when the platform would. */
  simulate(id: string, event: "click" | "right-click" | "double-click" | "middle-click"): Promise<string | null>;
  /** The icon's rectangle in desktop pixels, or null. */
  rect(id: string): { x: number; y: number; width: number; height: number } | null;
};

export type DesktopShortcuts = {
  /** Returns false when the accelerator is not valid or is already registered. */
  register(accelerator: string, cb: () => void): boolean;
  unregister(accelerator: string): void;
  unregisterAll(): void;
  isRegistered(accelerator: string): boolean;
  /** Fires the registered shortcut, else an enabled application-menu item with that accelerator. Returns whether something ran. */
  press(accelerator: string): boolean;
};

export type DesktopShell = {
  openExternal(url: string): Promise<void>;
  showItemInFolder(path: string): void;
  openPath(path: string): Promise<string>;
  beep(): void;
};

export type DesktopTheme = { get(): "light" | "dark"; set(v: "light" | "dark"): void; on(event: "change", cb: (v: "light" | "dark") => void): () => void };

// ---- windows and menu api ----

/** Return false (or a promise of false) to stop a window from closing. */
export type CloseHandler = (e: { id: string; info: WindowInfo }) => boolean | void | Promise<boolean | void>;
export type DesktopWindows = {
  create(opts?: WindowOptions): WindowInfo;
  /** Opens a window drawn by a system app (a DOM element instead of the app's iframe). Same chrome, focus order and taskbar item. */
  createSystem(opts: SystemWindowOptions): WindowInfo;
  /** The app's own windows. `{ system: true }` adds the system apps' windows. */
  list(opts?: { system?: boolean }): WindowInfo[];
  get(id: string): WindowInfo | null;
  focus(id: string): void;
  /** Asks the window to close: close-request handlers run first and any of them can veto. Resolves true when the window closed. Synchronous when no handler is async. */
  close(id: string): Promise<boolean>;
  /** Closes a window without asking (Electron destroy(), Tauri destroy()). */
  destroy(id: string): void;
  /** Asks every window to close, one after the other; stops at the first veto. Resolves true when all closed. */
  closeAll(): Promise<boolean>;
  onCloseRequested(id: string, handler: CloseHandler): () => void;
  /** The area windows can use (the desktop without the bars). */
  workArea(): WindowBounds;
  setZoom(id: string, factor: number): void;
  getZoom(id: string): number;
  minimize(id: string): void;
  maximize(id: string): void;
  restore(id: string): void;
  setBounds(id: string, b: Partial<WindowBounds>): void;
  setTitle(id: string, title: string): void;
  /** `null` removes the window's menu. A window that was never given a menu shows the application menu. */
  setMenu(id: string, menu: MenuItem[] | null): void;
  frameOf(id: string): HTMLIFrameElement | null;
  // Additions the Electron and Tauri stand-ins need.
  show(id: string): void;
  hide(id: string): void;
  setFullscreen(id: string, on: boolean): void;
  /** Loads a new url into the window's frame. */
  load(id: string, url: string): void;
  getMenu(id: string): MenuItem[] | null;
};

export type DesktopMenu = {
  setApplicationMenu(menu: MenuItem[] | null): void;
  getApplicationMenu(): MenuItem[] | null;
  popup(menu: MenuItem[], at?: { x: number; y: number; windowId?: string }): Promise<string | null>;
  /** Activates an item by label path, e.g. `["File","Save"]`. Looks in an open popup first, then the focused window's menu, then the application menu. */
  click(path: string[]): boolean;
  closeAll(): void;
};

export type DesktopControl = {
  seedFiles(files: Record<string, string>): void;
  setClipboard(text: string): void;
  /** Pre-answers the next dialog (open, save or message) so a script does not have to click. */
  answerDialog(next: { response?: number; paths?: string[] | null; checked?: boolean }): void;
  reset(): void;
};

export type DesktopHost = {
  readonly os: DesktopOS;
  readonly platform: NodePlatform;
  readonly dark: boolean;
  readonly online: boolean;
  readonly locale: string;
  readonly app: string;
  set(patch: DesktopPatch): void;
  windows: DesktopWindows;
  menu: DesktopMenu;
  dialog: DesktopDialog;
  fs: DesktopFs;
  paths: DesktopPaths;
  clipboard: DesktopClipboard;
  notifications: DesktopNotifications;
  tray: DesktopTray;
  shortcuts: DesktopShortcuts;
  shell: DesktopShell;
  theme: DesktopTheme;
  log(): LogEntry[];
  clearLog(): void;
  /** Adds a simulated log entry. The stand-ins use it for `ipc.*` and `invoke.*`. */
  record(kind: string, detail?: Record<string, unknown>): void;
  /** Whether the app counts as running. On mac a running app with no windows keeps its dock icon; click it to get an "activate" event. */
  readonly appRunning: boolean;
  setAppRunning(running: boolean): void;
  on<K extends keyof HostEventMap>(event: K, cb: (payload: HostEventMap[K]) => void): () => void;
  control: DesktopControl;
  describe(): string;
  /** Draws the taskbar or dock items, the tray and the menu bar again. Call it after the frame swaps those slots. */
  refresh(): void;
  /** The system layer (shell surfaces, system apps), or null when the host was made with `system: false` or on a DOM that cannot draw it. */
  readonly system: SystemLayer | null;
};

export type CreateDesktopHostOptions = {
  /** The element with `data-part="desktop"` from the frame. */
  root: HTMLElement;
  os: DesktopOS; dark?: boolean; app?: string;
  chrome?: DesktopChrome;
  /** What a new window loads when it has no url of its own. Default "/app/". */
  appUrl?: string;
  /** Install the system layer (taskbar or dock with system apps, quick settings, calendar, desktop icons...). Default true. */
  system?: boolean;
  /** Replaces the built-in system apps (tests). */
  systemApps?: SystemApp[];
};

// ---- client ----

/** The window the calling document lives in. Calls on a window that does not exist (a private host) do nothing. */
export type ClientWindow = {
  readonly id: string;
  info(): WindowInfo | null;
  close(): void; minimize(): void; maximize(): void; restore(): void; focus(): void;
  setTitle(title: string): void;
  setBounds(b: Partial<WindowBounds>): void;
  getBounds(): WindowBounds | null;
  setMenu(menu: MenuItem[] | null): void;
};
export type DesktopClient = Omit<DesktopHost, "control" | "windows"> & { windows: DesktopWindows; window: ClientWindow };
