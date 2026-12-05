# Desktop simulator: design and build contract

Status: built. This file was the contract between the parallel work streams. Where the code later moved on, the code and `docs/desktop-sim.md` are right: `windows.close` returns a promise and has `destroy`, `closeAll` and `onCloseRequested` beside it; the agent `window` message names the window in `window_id`; the host follows the real desktops as recorded in `docs/design/desktop-native-study.md`.

## Goal

`shipvo run windows|mac|linux` runs a desktop app's **web build** inside a simulated desktop (window frames, menu bar, taskbar or dock, tray) in a browser tab, the same way `shipvo run android|ios` runs a phone app inside a phone frame. Desktop APIs the app calls (Electron, Tauri) are swapped at build time for simulated ones, system UI (file dialogs, menus, notifications, tray) is drawn as real DOM, and an agent drives the same page over the existing agent channel. No Electron binary, no Rust toolchain, no remote desktop.

## The pieces and who owns which files

| Stream | Owns (only these paths) | Delivers |
|---|---|---|
| A core | `packages/desktop/src/index.ts`, `packages/desktop/src/types.ts`, `packages/desktop/src/host/**`, `packages/desktop/src/client/**`, `packages/desktop/test/core-*.test.mjs` | The simulated desktop: state, windows, file system, dialogs, menus, tray, notifications, clipboard, shortcuts, log, control surface |
| B frame | `packages/sim/desktop-frame.mjs`, `packages/sim/desktop-frame.d.mts`, `packages/sim/desktop-frame*.test.mjs`, and the `exports` + `files` entries for them in `packages/sim/package.json` | The look: desktop skins, window chrome, menu bar, taskbar/dock, tray, and the CSS for all system UI |
| C run | `packages/cli/src/run-desktop*.ts`, `packages/cli/test/run-desktop*.test.*`, the `run` dispatch and usage text in `packages/cli/src/cli.ts`, `packages/cli/src/run-protocol.ts` (additive only), `packages/cli/package.json` (dependency on `@shipvo/desktop` only) | `shipvo run windows|mac|linux`: build, serve, frame page, reload on save, agent bridge with desktop actions, the main-process relay |
| D electron | `packages/desktop/src/electron/**`, `packages/desktop/src/main-host/**`, `packages/desktop/vite.mjs`, `packages/desktop/test/electron-*.test.mjs`, `packages/desktop/test/vite-*.test.mjs` | The `electron` stand-ins (renderer side and main-process side), the Node host that runs an app's main file, the Vite plugin |
| E tauri | `packages/desktop/src/tauri/**`, `packages/desktop/test/tauri-*.test.mjs` | Stand-ins for `@tauri-apps/api` and the common `@tauri-apps/plugin-*` packages, with JavaScript mocks for Rust commands |

`packages/desktop/package.json`, `tsconfig.json` and `README.md` already exist on this branch with every export path listed below. Do not edit `package.json`; if you need a new export or dependency, say so in your final report.

Never edit `.github/`, `CLAUDE.md`, `scripts/agents/`, `CHANGELOG.md`, or files another stream owns. Do not push, publish, tag or open pull requests: commit to your own branch only. The coordinator merges, runs the whole suite, and publishes.

## Rules for every stream

- Read `CLAUDE.md` at the repo root first. TypeScript strict, ES modules, plain English in comments and docs, no new runtime dependencies (say why if you truly need one).
- Tests are required: `node --test`, in the package's `test/` folder (sim keeps tests beside the source), runnable with no browser. Use a small fake DOM of your own or pure functions; do not add jsdom or Playwright as a dependency. Every behaviour named in your stream's list has a test that fails without it.
- Source in `packages/desktop/src` is published as TypeScript source (like `@shipvo/device`), so it must also be importable by Node's test runner: write tests against `.ts` files using Node's built-in type stripping (`node --test` on Node 22.18+ strips types), which means **erasable TypeScript only**: no enums, no namespaces, no parameter properties, and relative imports must include the `.ts` extension.
- Everything simulated is logged and marked `simulated: true`. A simulated action never touches the real machine: no real file writes outside the project's `.shipvo/` folder, no real URLs opened, no real notifications.
- Our own artwork only. Do not copy any vendor's icons, fonts, logos or exact window outlines; make it read as "Windows-like", "macOS-like" and "Linux-like" with generic shapes and system fonts.
- Add one changelog file `changes/desktop-sim-<stream>.md` with bullet lines.

## Names shared by all streams

```ts
export type DesktopOS = "windows" | "mac" | "linux";
/** What `process.platform` reports for each skin. */
export const NODE_PLATFORM = { windows: "win32", mac: "darwin", linux: "linux" } as const;
```

- Config the run page sets before the app loads, on the **top** page: `globalThis.__SHIPVO_DESKTOP__ = { os: DesktopOS, dark: boolean, app: string }`.
- The host object lives on the top page: `globalThis.__SHIPVO_DESKTOP_HOST__` (type `DesktopHost`, below). The app runs in same-origin iframes under `/app/`, so the client reaches the host with `window.top.__SHIPVO_DESKTOP_HOST__`. When there is no host (a test, or the app opened on its own), the client creates a private host in its own document.
- Build-time flag: the environment variable `SHIPVO_DESKTOP=1` means "this is a simulator build". The Vite plugin is inert without it.
- Folders: the desktop web build goes to `<project>/.shipvo/desktop-dist/`. `shipvo run` writes `<project>/.shipvo/run.json` as it does today, with `platform` set to the `DesktopOS`.

## A core: `@shipvo/desktop` (browser module)

Export paths: `@shipvo/desktop` → `src/index.ts`; `@shipvo/desktop/host` → `src/host/index.ts`.

### Host

```ts
// @shipvo/desktop/host
export function createDesktopHost(opts: {
  root: HTMLElement;            // the element with data-part="desktop" from the frame
  os: DesktopOS; dark?: boolean; app?: string;
  chrome?: DesktopChrome;       // how things look; a plain built-in default is used when absent
  appUrl?: string;              // what a new window loads when it has no url of its own; default "/app/"
}): DesktopHost;

/** Pure HTML builders, implemented by @shipvo/sim/desktop-frame.mjs. The host calls them and attaches behaviour. */
export type DesktopChrome = {
  windowHtml(w: { os: DesktopOS; id: string; title: string; focused: boolean; maximized: boolean; frameless?: boolean; menu?: MenuItem[] }): string;
  menuBarHtml(os: DesktopOS, appName: string, menu: MenuItem[]): string;   // the mac global bar; "" on windows and linux
  taskbarItemHtml(w: { os: DesktopOS; id: string; title: string; focused: boolean; minimized: boolean }): string;
  trayItemHtml(t: { id: string; tooltip: string; title?: string }): string;
};
```

`DesktopHost` (all methods synchronous unless they return a Promise):

- `os`, `platform` (`win32|darwin|linux`), `dark`, `set(patch: { os?, dark?, online?, locale? })`: changing `os` re-skins without reloading the app and fires `"change"`.
- `windows`: `create(opts: WindowOptions): WindowInfo`, `list()`, `get(id)`, `focus(id)`, `close(id)`, `minimize(id)`, `maximize(id)`, `restore(id)`, `setBounds(id, {x,y,width,height})`, `setTitle(id, title)`, `setMenu(id, menu|null)`, `frameOf(id): HTMLIFrameElement | null`. `WindowOptions = { id?, title?, url?, x?, y?, width?, height?, minWidth?, minHeight?, resizable?, frameless?, modal?, parent?, show? }`. `WindowInfo = { id, title, x, y, width, height, focused, minimized, maximized, fullscreen, visible, url }`. The first window is `id: "main"`. Windows are stacked by focus order; users can drag the title bar, resize from edges, and use the three window buttons.
- `menu`: `setApplicationMenu(menu: MenuItem[] | null)`, `getApplicationMenu()`, `popup(menu: MenuItem[], at?: { x, y, windowId? }): Promise<string | null>` (the id of the item chosen), `click(path: string[]): boolean` (activate by label path, e.g. `["File","Save"]`), `closeAll()`. `MenuItem = { id?, label?, type?: "normal"|"separator"|"submenu"|"checkbox"|"radio", role?: string, accelerator?: string, enabled?, checked?, visible?, submenu?: MenuItem[], click?: () => void }`. Accelerators use Electron's spelling (`CmdOrCtrl+S`); `CmdOrCtrl` means Cmd on mac and Ctrl elsewhere and is shown that way.
- `dialog`: `open(opts: { title?, defaultPath?, filters?: { name, extensions }[], properties?: ("openFile"|"openDirectory"|"multiSelections")[], windowId? }): Promise<string[] | null>`, `save(opts: { title?, defaultPath?, filters?, windowId? }): Promise<string | null>`, `message(opts: { type?: "none"|"info"|"warning"|"error"|"question", title?, message, detail?, buttons?: string[], defaultId?, cancelId?, checkboxLabel?, windowId? }): Promise<{ response: number; checked: boolean }>`. Each is drawn as a dialog (`role="dialog"`, labelled) the user or agent operates; the file dialogs browse `fs`.
- `fs`: an in-memory tree, seeded per OS with the usual home folders, kept in `sessionStorage` under `shipvo.desktop.fs`. `readFile(path, encoding?): string | Uint8Array`, `writeFile(path, data)`, `readdir(path): { name, isDirectory }[]`, `stat(path): { isFile, isDirectory, size, mtimeMs } | null`, `mkdir(path, { recursive? })`, `rm(path, { recursive? })`, `rename(from, to)`, `exists(path)`. Paths follow the OS: `C:\Users\me\Documents\a.txt` on windows, `/Users/me/Documents/a.txt` on mac, `/home/me/Documents/a.txt` on linux. Throw errors with Node-style `code` (`ENOENT`, `EEXIST`, `EISDIR`, `ENOTDIR`, `ENOTEMPTY`).
- `paths`: `get(name: "home"|"desktop"|"documents"|"downloads"|"appData"|"userData"|"temp"|"exe"): string`, plus `sep`, `join(...parts)`, `basename`, `dirname`, `extname` that follow the OS.
- `clipboard`: `readText()`, `writeText(text)`, `clear()`.
- `notifications`: `show({ title, body?, silent?, id? }): string` (draws a toast in the OS's corner), `list()`, `click(id)`, `close(id)`, `on("click"|"close", cb)`.
- `tray`: `create({ id?, tooltip?, title?, menu?: MenuItem[] }): string`, `update(id, patch)`, `remove(id)`, `click(id)` (opens its menu), `list()`.
- `shortcuts`: `register(accelerator, cb): boolean`, `unregister(accelerator)`, `unregisterAll()`, `press(accelerator): boolean` (fires the registered shortcut, else a matching application-menu item).
- `shell`: `openExternal(url): Promise<void>`, `showItemInFolder(path)`, `openPath(path): Promise<string>`, `beep()`: logged only, nothing real happens.
- `theme`: `get(): "light"|"dark"`, `set(v)`, `on("change", cb)`; also drives `prefers-color-scheme` handling in windows where possible.
- `log(): LogEntry[]` and `clearLog()`. `LogEntry = { t: number, kind: string, simulated: true, detail: Record<string, unknown> }`. Kinds: `window.*`, `dialog.*`, `menu.*`, `fs.*`, `clipboard.*`, `notification.*`, `tray.*`, `shortcut.*`, `shell.*`, `ipc.*`, `invoke.*`.
- `on(event, cb): () => void` for `"change"`, `"window"`, `"log"`.
- `control`: what a simulator or test sets: `seedFiles(files: Record<string, string>)`, `setClipboard(text)`, `answerDialog(next: { response?: number, paths?: string[] | null })` (pre-answers the next dialog so a script does not have to click), `reset()`.
- `describe(): string`: a short plain-text summary of the desktop (OS, windows, open dialog or menu, tray items, notifications) for agents.

### DOM contract (so the frame's CSS and the agent bridge can rely on it)

The host renders into slots the frame provides inside `root`:

| `data-part` | What |
|---|---|
| `desktop` | the root |
| `menu-bar` | mac global menu bar (empty element on windows and linux) |
| `windows` | layer holding every window |
| `window` | one window; attributes `data-window-id`, `data-focused`, `data-maximized`, `data-minimized` |
| `window-title-bar`, `window-title`, `window-menu` (in-window menu on windows and linux), `window-content` (holds the app iframe) | inside a window |
| `window-button` | with `data-action="close|minimize|maximize"`, real `<button>`s with an `aria-label` |
| `taskbar` (windows, linux) / `dock` (mac) | running-app items: `taskbar-item` with `data-window-id` |
| `tray` | holds `tray-item` buttons |
| `overlay` | layer above everything for the parts below |
| `dialog` | `role="dialog"`, `aria-modal`, `aria-label`; file dialogs add `data-kind="open|save"`, message boxes `data-kind="message"` |
| `menu` | an open menu (`role="menu"`); items are `role="menuitem|menuitemcheckbox|menuitemradio"` with `data-item-id`; disabled items carry `aria-disabled="true"` |
| `toast` | a notification (`role="status"`), `data-notification-id` |

Class names for styling, all prefixed `sd-`: `sd-window`, `sd-titlebar`, `sd-dialog`, `sd-file-list`, `sd-file-row`, `sd-button`, `sd-button-primary`, `sd-menu`, `sd-menu-item`, `sd-menu-sep`, `sd-toast`, `sd-tray-item`, `sd-taskbar-item`. The root carries `data-os` and `data-dark` so one stylesheet can skin all three. Every interactive element is a real button, input or link with an accessible name.

### Client

`@shipvo/desktop` (`src/index.ts`) exports `desktop`: the same surface as `DesktopHost` minus `control`, bound to the window the calling document lives in (so `desktop.window` is "my window": `id`, `close()`, `minimize()`, `maximize()`, `setTitle()`, `setBounds()`, `focus()`), plus `types.ts` re-exports. Apps written for Shipvo use it directly; the Electron and Tauri stand-ins are thin layers over it. Export `hostOf(win?: Window): DesktopHost` and `windowIdOf(win?: Window): string` for the stand-ins.

## B frame: `@shipvo/sim/desktop-frame.mjs`

Pure functions, no DOM, no timers (like `frame.mjs`):

- `DESKTOP_SKINS`: `{ windows, mac, linux }`, each `{ label, width: 1280, height: 800, titleBar, buttons: "left"|"right", menu: "global"|"window", bar: "taskbar"|"dock"|"panel", ... }`.
- `renderDesktop({ os, dark?, app? }) → { width, height, html, css }`: the desktop surface with every slot from the DOM contract (`desktop`, `menu-bar`, `windows`, `taskbar` or `dock`, `tray`, `overlay`), a wallpaper, a clock. `css` styles every `data-part` and `sd-` class above for all three OSes in light and dark.
- `desktopChrome`: an object matching `DesktopChrome` (`windowHtml`, `menuBarHtml`, `taskbarItemHtml`, `trayItemHtml`).
- `desktopStatusScript()`: a small script string that keeps the clock live.
- The file has **no imports**: the run command serves it to the browser as is (the host needs `desktopChrome` in the page) and also imports it in Node.
- Types in `desktop-frame.d.mts`.

## C run: `shipvo run windows|mac|linux`

- `packages/cli/src/run-desktop.ts` exports `runDesktop(argv): Promise<number>`; `cli.ts` sends `run windows|mac|linux` to it and leaves `run android|ios` untouched. Options: `--port`, `--no-open`, `--dir <built web folder>` (skip the build), `--build "<command>"` (default `npx vite build --outDir .shipvo/desktop-dist --base ./`, run with `SHIPVO_DESKTOP=1`), `--main <file>` (an Electron main file to run; default: the project's `package.json` `main` when `electron` is a dependency), `--no-main`.
- Serves the frame page at `/` and the build under `/app/`; rebuilds and reloads on save, with the same build-error banner behaviour as `run`. Same loopback, Host, Origin and token rules as `run` (reuse `run-protocol.ts` and `run-ws.ts`).
- No bundler is added to the CLI. The run server serves `@shipvo/sim/desktop-frame.mjs` at `/__shipvo/desktop-frame.mjs`, and the files under `@shipvo/desktop`'s `src/` at `/__shipvo/desktop/…` as JavaScript modules, with types removed by `stripTypeScriptTypes` from `node:module` (this is why the package's source must be erasable TypeScript with `.ts` in relative imports, and why browser-side files there must not import Node modules). On a Node without that function, `run windows|mac|linux` exits with a message naming the Node version it needs.
- The frame page loads `renderDesktop` and `desktopChrome` from `/__shipvo/desktop-frame.mjs`, loads `@shipvo/desktop/host` from `/__shipvo/desktop/host/index.ts`, sets `__SHIPVO_DESKTOP__`, calls `createDesktopHost`, opens the `main` window on `/app/`, and scales the desktop to fit the tab. An OS switcher (three buttons) and a light/dark switch sit above the desktop and call `host.set`.
- Agent channel: same path and roles (`/__shipvo/agent`, `screen` and `driver`). Message types the desktop screen answers: `screen` (accessibility tree with refs across the desktop UI and every window's document, plus `host.describe()`), `click` (`ref`, `button?: "left"|"right"`, `count?: 1|2`), `type` (`ref`, `text`, `submit?`), `key` (`keys`, e.g. `"CmdOrCtrl+S"`, `"Escape"`), `scroll`, `drag` (`from`, `to` as refs or points), `menu` (`path: string[]`), `window` (`action: focus|close|minimize|maximize|restore|move|resize`, `id`, bounds), `set_desktop` (`os?`, `dark?`, `files?`, `clipboard?`, `answer_dialog?`), `desktop_log`, `desktop_reset`. `tap` and `back` keep working as aliases of `click` and `key Escape`. Extend the existing bridge (`run-bridge.ts`) by composition in a new file; do not change its phone behaviour.
- Main-process relay: a second WebSocket path `/__shipvo/main`, roles `main` (the Node host) and `page` (the frame page), same token rules, JSON messages relayed as is. The run command starts the main host (stream D's `startMainHost`) as a child process when there is a main file, and stops it on exit and before each restart after a main-file change.

## D electron

- **Vite plugin** `@shipvo/desktop/vite` (`vite.mjs`, plain ESM JavaScript): `shipvoDesktop(options?)`. Active only when `SHIPVO_DESKTOP=1`. It aliases `electron` → `@shipvo/desktop/electron`, `@tauri-apps/api` and `@tauri-apps/api/*` and `@tauri-apps/plugin-*` → the matching files under `@shipvo/desktop/tauri`, replaces `process.platform` in the app's own files (not `node_modules`) with a run-time read of the simulated OS, defines `process.env.SHIPVO_DESKTOP`, and, when a preload file exists (`options.preload`, else the first of `electron/preload.{ts,js,mjs}`, `src/preload.{ts,js}`, `preload.{ts,js}`), injects it so it runs before the app's entry. Also works for `vite-plugin-electron` style projects by ignoring their main/preload build when active.
- **Renderer stand-in** `@shipvo/desktop/electron` (`src/electron/index.ts`): `ipcRenderer` (`send`, `invoke`, `on`, `once`, `off`, `removeListener`, `removeAllListeners`, `sendSync` returning `undefined` with a logged warning), `contextBridge.exposeInMainWorld(key, api)` (sets `window[key]`), `webFrame`, `clipboard`, `shell`, and `nativeTheme`-like reads, over the core client. With no main host connected, `ipcRenderer.invoke` rejects with a clear message and `send` is logged; handlers can be mocked with `desktop`'s `control`.
- **Main stand-in** `@shipvo/desktop/electron/main` (`src/electron/main.ts`), used inside the Node main host: `app` (`whenReady`, `on`, `quit`, `getPath`, `getName`, `getVersion`, `isPackaged = false`, `requestSingleInstanceLock`), `BrowserWindow` (constructor options, `loadURL`, `loadFile`, `webContents.send`, `webContents.on`, `show`, `hide`, `close`, `focus`, `setTitle`, `setBounds`, `getBounds`, `maximize`, `minimize`, `isMaximized`, `on`, static `getAllWindows`, `getFocusedWindow`), `ipcMain` (`handle`, `on`, `once`, `removeHandler`), `dialog` (`showOpenDialog`, `showSaveDialog`, `showMessageBox`, `showErrorBox`), `Menu` and `MenuItem` (`buildFromTemplate`, `setApplicationMenu`, `popup`), `Tray`, `Notification`, `shell`, `clipboard`, `nativeTheme`, `globalShortcut`, `screen`. Each forwards to the page's host over the relay and keeps Electron's signatures and return shapes.
- **Main host** `@shipvo/desktop/main-host` (`src/main-host/index.ts`, Node): `startMainHost({ main, projectDir, port, token, os })` runs the app's main file in a child Node process with `electron` resolved to the main stand-in (module resolution hook), `process.platform` reporting the simulated OS for the app's own files, `fs` and `path` left real but **confined**: writes are allowed only under `<projectDir>/.shipvo/userData` (that is what `app.getPath("userData")` returns). It connects to `/__shipvo/main` as `main`. Also export `mainPageScript(): string`, the page-side half that the frame page includes: it connects as `page`, creates windows the main process asks for, and carries IPC both ways between window iframes and the main process.
- A module that fails to load because it is a native addon (`.node`) produces a plain error naming the module and saying it has no simulator build.

## E tauri

Under `src/tauri/`, one file per upstream module, same export names and signatures as Tauri v2:

- `core.ts` (`invoke`, `convertFileSrc`, `Channel`), `event.ts` (`listen`, `once`, `emit`, `emitTo`), `window.ts` and `webviewWindow.ts` (`getCurrentWindow`, `Window`, `WebviewWindow` with the common methods), `app.ts` (`getName`, `getVersion`, `getTauriVersion`), `path.ts` (`homeDir`, `documentDir`, `downloadDir`, `appDataDir`, `join`, `basename`, `dirname`, `extname`, `sep`), `menu.ts`, `tray.ts`.
- Plugins: `plugin-dialog.ts` (`open`, `save`, `message`, `ask`, `confirm`), `plugin-fs.ts` (`readTextFile`, `writeTextFile`, `readFile`, `writeFile`, `readDir`, `mkdir`, `remove`, `rename`, `exists`, `stat`, `BaseDirectory`), `plugin-clipboard-manager.ts`, `plugin-notification.ts` (`isPermissionGranted`, `requestPermission`, `sendNotification`), `plugin-shell.ts` (`open`), `plugin-os.ts` (`platform`, `type`, `arch`, `version`, `locale`), `plugin-global-shortcut.ts`, `plugin-store.ts` (kept in the simulated fs), `plugin-opener.ts`.
- Rust commands cannot run in a browser. `invoke(cmd, args)` looks for a JavaScript mock: `registerCommands({ name: (args) => value })` exported from `@shipvo/desktop/tauri/mocks`, which an app's `shipvo.desktop.mocks.{ts,js}` file calls (stream D's plugin injects that file when it exists). An unmocked command rejects with `Command "<name>" has no simulator mock. Add it to shipvo.desktop.mocks.ts.` and is logged as `invoke.unmocked`, so an agent sees exactly what to add.
- Everything maps to the core client; nothing here draws UI of its own.

## How to check your work

`corepack enable && pnpm install --frozen-lockfile` may fail on a fresh Windows checkout; if it does, run your package's tests directly: `node --test packages/desktop/test/` (or `node --test packages/sim/desktop-frame*.test.mjs`, or the CLI package's own test command after `pnpm --filter @shipvo/schema build && pnpm --filter @shipvo/cli build`). Report exactly which commands you ran and their results.

Your final report lists: the branch name, files added, what each test file proves, anything in this contract you could not meet or had to interpret, and anything you need from another stream.
