// The messages the Electron main process and the simulated desktop page exchange over the run command's relay
// (`/__shipvo/main`, roles `main` and `page`). The relay passes JSON text messages on as they are. Both halves follow
// this file: the main stand-in (`../electron/main.ts`, in the Node child) and the page script (`./page-script.mjs`).
//
// Every message is an object with a string `t`.
//
// Handshake (no loops: a `reply` or `initial: false` message is never answered)
//   main -> page  main.hello  { reply: boolean }                        the main process is up
//   page -> main  page.hello  { initial: boolean, snapshot: PageSnapshot }   the page is up; answers main.hello with initial: false
//   main -> page  main.bye    {}                                        the main process is quitting
//
// Requests from the main process (the page answers each with one `res`)
//   main -> page  req  { id: number, method: RequestMethod, params: object }
//   page -> main  res  { id: number, ok: true, result?: unknown } | { id: number, ok: false, error: string }
//
// Events the page reports
//   page -> main  evt  { name: EventName, data: object }
//
// IPC between a window's page and the main process
//   page -> main  ipc.send    { windowId, channel, args }               ipcRenderer.send
//   page -> main  ipc.invoke  { id, windowId, channel, args }           ipcRenderer.invoke
//   main -> page  ipc.result  { id, ok, result? | error? }              answer to ipc.invoke
//   main -> page  ipc.to      { windowId, channel, args }               webContents.send
//
// Closing a window (the user's close button, a menu role): the page asks first, so the app's `close` handler can veto
//   page -> main  close.request  { id, windowId }
//   main -> page  close.reply    { id, allow: boolean }
//
// Wire encoding: every message goes through the structured-clone encoder (electron/clone.ts), so Date, Map, Set,
// typed arrays, BigInt and undefined survive in IPC arguments and results.
//
// Files of the simulated desktop (see main-host/simfs.mjs): the main process writes real files for simulated paths
//   main -> page  fs.sync  { op: "write" | "mkdir" | "rm", path, b64? }   mirror a change into the page's simulated fs
//   main -> page  req fs.read { path }  -> base64 text of a file that exists only in the page's simulated fs, or null
//
// One way, main -> page
//   main -> page  log  { kind, detail }                                 adds a simulated log entry (kinds `ipc.*`, `window.*`...)

export const MESSAGE_TYPES = [
  "main.hello", "page.hello", "main.bye", "req", "res", "evt",
  "ipc.send", "ipc.invoke", "ipc.result", "ipc.to", "log", "close.request", "close.reply", "fs.sync",
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const REQUEST_METHODS = [
  "win.create", "win.call",
  "dialog.open", "dialog.save", "dialog.message",
  "menu.setApplication", "menu.popup",
  "tray.create", "tray.update", "tray.remove", "tray.popup",
  "notification.show", "notification.close",
  "clipboard.writeText", "clipboard.clear",
  "shell.openExternal", "shell.showItemInFolder", "shell.openPath", "shell.beep", "shell.trashItem",
  "theme.set",
  "fs.read",
  "shortcut.register", "shortcut.unregister", "shortcut.unregisterAll",
] as const;
export type RequestMethod = (typeof REQUEST_METHODS)[number];

/** Names `win.call` accepts as `fn`. */
export const WINDOW_CALLS = [
  "show", "hide", "close", "destroy", "focus", "minimize", "maximize", "restore", "setTitle", "setBounds", "setMenu",
  "setFullScreen", "load", "reload", "exec", "info",
] as const;
export type WindowCall = (typeof WINDOW_CALLS)[number];

export const EVENT_NAMES = [
  "window",           // { action, id, info }: a host `window` event, as it is
  "window.loaded",    // { id }: the window's frame finished loading
  "menu.click",       // { clickId, checked? }: a menu item that has a `click` function was chosen
  "notification.click", "notification.close", // { id }
  "shortcut",         // { accelerator }
  "theme",            // { dark }
  "os",               // { os, platform }: the simulated OS was switched
  "clipboard",        // { text }: the text on the simulated clipboard changed
  "pointer",          // { x, y }: where the pointer is on the desktop
  "tray.event",       // { name, id, button?, count?, bounds? }: click, right-click, double-click, middle-click, mouse-*
  "app.event",        // { name, args }: app events from the desktop, such as activate (the Dock icon was clicked)
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/** What the page tells the main process about itself, so Electron's synchronous reads have an answer. */
export type PageSnapshot = {
  os: string; platform: string; dark: boolean; locale: string;
  screen: { width: number; height: number };
  clipboard: string;
};

/** In a window url, this prefix means "the app's own build"; the page maps it to the app url (`/app/`). */
export const APP_URL_PREFIX = "shipvo:app";

export type Msg = { t: MessageType; [key: string]: unknown };
export type MainConnection = {
  send(msg: Msg): void;
  /** The callback gets each message from the page. */
  onMessage(cb: (msg: Msg) => void): void;
  /** Sends a request and blocks the thread until its `res` arrives. Only the real main host has it. */
  sendSync?(msg: Msg): Msg | null;
};
