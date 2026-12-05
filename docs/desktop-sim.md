# Run a desktop app on Windows, macOS and Linux (`shipvo run windows|mac|linux`)

This page is for developers of Electron and Tauri apps. `shipvo run windows`, `shipvo run mac` and `shipvo run linux` open your app's web build in a simulated desktop in your browser. The desktop has window frames, menus, a taskbar or dock, a tray, file dialogs and notifications. Your app calls its usual Electron or Tauri APIs and gets answers from the simulated desktop. An AI agent drives the same page over the agent channel.

The package behind it is [`@shipvo/desktop`](../packages/desktop/README.md). The phone twin of this command is [`shipvo run android|ios`](run.md).

## What you get

- **Three desktops, one command each.** Windows, macOS and Linux skins. Switch between them in the page without reloading your app.
- **Your app's desktop APIs, answered.** `electron` and the `@tauri-apps/*` packages are swapped for simulated ones at build time. Dialogs, menus, tray icons, notifications, the clipboard, shortcuts and the file system all work.
- **System UI that is real DOM.** A file dialog is a `role="dialog"` with a list of files. A menu is a `role="menu"`. A notification is a toast. A person or an agent operates them with clicks and keys.
- **An Electron main process.** If your project has a main file, it runs in a child Node process and answers `ipcRenderer.invoke`.
- **Tauri commands you mock in JavaScript.** Rust cannot run in a browser, so each command you call gets a mock, and an unmocked command tells you exactly what to add.
- **An agent channel.** An agent reads one accessibility tree of the desktop and every window, clicks, types, presses `CmdOrCtrl+S`, picks menu items, moves windows, seeds files and reads a log.
- **Everything simulated is logged** and marked `simulated: true`. Nothing touches your machine outside the project's `.shipvo/` folder.

CI covers it in `packages/desktop/test/`, `packages/desktop/e2e/desktop.e2e.test.mjs`, `packages/desktop/e2e/tauri.e2e.test.mjs`, `packages/sim/desktop-frame.test.mjs` and `packages/cli/test/run-desktop*.test.ts`.

## Run it

```bash
npm i -D @shipvo/desktop
npx shipvo run windows
npx shipvo run mac
npx shipvo run linux
```

Add the Vite plugin once (next section). Then the command:

1. builds your web app with `SHIPVO_DESKTOP=1` into `.shipvo/desktop-dist/` (default build command: `npx vite build --outDir .shipvo/desktop-dist --base ./`);
2. serves the desktop page at `/` and your build under `/app/` on `127.0.0.1`;
3. starts your Electron main file, when there is one;
4. opens the page in your browser and prints the address.

It rebuilds and reloads every window's app when you save. A failed build shows its message in a banner above the desktop and keeps the last good build. When you save the main file or a script next to it, the main process restarts. Ctrl+C stops everything and removes `.shipvo/run.json`.

The page has an OS switcher (Windows, macOS, Linux) and a Dark switch. `/?os=mac&dark=1` opens the page on a given skin.

| Option | What it does |
| --- | --- |
| `--no-open` | Print the address and do not open a browser. |
| `--port <n>` | Serve on this port. Default: a free port. |
| `--dir <folder>` | Serve this already-built web folder and skip the build. It needs an `index.html`. Cannot be combined with `--build`. |
| `--build "<cmd>"` | Build with this command instead of the default. It runs in a shell in the project folder with `SHIPVO_DESKTOP=1`, and must write to `.shipvo/desktop-dist`. |
| `--main <file>` | Run this Electron main file. Default: the `main` of `package.json` when `electron` is a dependency. |
| `--no-main` | Run no main process. |
| `--help`, `-h` | Print the usage. |

`--main` and `--no-main` contradict each other. Name one desktop only. The command needs Node 22.13 or newer; running a main file needs Node 22.15 or newer. The project's `.shipvo/` folder is added to the ignore file for you.

## How your app's desktop APIs are swapped

Add the plugin to your Vite config:

```ts
import { defineConfig } from "vite";
import shipvoDesktop from "@shipvo/desktop/vite";

export default defineConfig({ plugins: [shipvoDesktop()] });
```

Without `SHIPVO_DESKTOP=1` the plugin does nothing, so your normal builds are unchanged. With it, the plugin:

- **Points `electron` at the simulated Electron.** `electron`, `electron/renderer` and `electron/common` become `@shipvo/desktop/electron`. If another plugin (such as `vite-plugin-electron-renderer`) aliases `electron` first, that alias is removed. Plugins that build the main and preload files (`vite-plugin-electron` and similar) are switched off during the simulator build.
- **Points the Tauri packages at the simulated ones.** `@tauri-apps/api` becomes the `core` stand-in. `@tauri-apps/api/<name>` and `@tauri-apps/plugin-<name>` become `@shipvo/desktop/tauri/<name>` and `@shipvo/desktop/tauri/plugin-<name>`.
- **Makes `process.platform` follow the desktop.** In your own files (not `node_modules`, `.js`, `.ts`, `.jsx`, `.tsx`, `.mjs`, `.cjs`, `.vue`, `.svelte`) it replaces `process.platform` with a read of the simulated OS: `win32`, `darwin` or `linux`. It leaves strings, comments, template text, regular expressions and assignments alone. `navigator.platform` and the user agent follow the skin too.
- **Defines `process.env.SHIPVO_DESKTOP`** as `"1"`, sets `base` to `./`, and lets you branch on it.
- **Runs your preload file before your app.** It is the first of `electron/preload.{ts,js,mjs}`, `src/preload.{ts,js}`, `preload.{ts,js}`, or the file in `shipvoDesktop({ preload })`. A preload written with `const { ipcRenderer } = require("electron")` is turned into an import for the browser.
- **Runs your Tauri mocks file before your app.** It is `shipvo.desktop.mocks.{ts,js}` in the project root or `src/`, or the file in `shipvoDesktop({ mocks })`.
- **Passes Tauri capabilities to the page.** It reads the permission identifiers in `src-tauri/capabilities/*.json` and sets `globalThis.__SHIPVO_TAURI_CAPABILITIES__`.

The page also gives each app window a simulated environment: `navigator.clipboard` uses the simulated clipboard, `matchMedia("(prefers-color-scheme: dark)")` follows the Dark switch, `online` and `offline` events follow the desktop, `new Notification()` shows a toast, `alert()` shows a message box, and a click on `<input type="file">` opens the simulated open dialog. A call to `confirm()` or `prompt()` cannot wait for a box drawn on the desktop: it shows the box and returns `false` (`confirm`) or `null` (`prompt`) at once, and uses a pre-answered dialog when there is one (see `answer_dialog` below).

## What each skin follows

The simulated desktop follows each platform's conventions. The skin switches while your app runs.

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| `process.platform` | `win32` | `darwin` | `linux` |
| Tauri `platform()` and `type()` | `windows` | `macos` | `linux` |
| Window buttons | Right side: minimize, maximize, close | Left side: close, minimize, maximize | Right side: minimize, maximize, close |
| Menu | In each window, under the title bar | One global menu bar at the top of the screen, the app menu first | In each window, under the title bar |
| Taskbar | Bar at the bottom, tray at its right, clock | Dock at the bottom, tray and clock at the right of the menu bar | Top panel with tray and clock, bar at the bottom |
| Shortcut modifier | `CmdOrCtrl` is Ctrl; `Cmd` and `Option` never match | `CmdOrCtrl` is Cmd; menus show `⌘⇧S` | `CmdOrCtrl` is Ctrl; `Cmd` and `Option` never match |
| System keys | Alt+F4 closes, Alt+Tab switches window, F10 and Alt+letter open menus | Cmd+Q quit, Cmd+W close, Cmd+M minimize, Cmd+H hide, Option+Cmd+H hide others, Cmd+backtick next window, Ctrl+Cmd+F full screen | Alt+F4 closes, Alt+Tab switches window, F10 and Alt+letter open menus |
| Role shortcuts | Redo is Ctrl+Y; Quit has none | Redo is Shift+Cmd+Z; Quit is Cmd+Q | Redo is Shift+Ctrl+Z; Quit is Ctrl+Q |
| Message box buttons | Default button first, cancel last | Cancel first, default last; Esc or Cmd+Period cancels | Cancel first, default last; Esc cancels |
| Open dialog | Files or folders, not both (folders win) | Files and folders together | Files or folders, not both (folders win) |
| Tray click | A left click reports `click`; the menu opens on a right click, upward from the icon | A left click opens the menu | A left click reports `click`; the menu opens on a right click |
| Tray events | All, including `middle-click`; no title text beside the icon | All except `middle-click` | `click`, `right-click` and `double-click` only |
| Notification corner | Bottom right | Top right | Top center |
| Closing the last window | The app quits | The app keeps running; click its dock icon for an `activate` event | The app quits |
| Title bar menu | Right click shows Restore, Move, Size, Minimize, Maximize, Close | none | none |
| File names | Case-insensitive; reserved names and characters give `EINVAL` | Case-insensitive | Case-sensitive |
| Path separator | `\` and drive letters | `/` | `/` |

Standard folders for the simulated user `me`:

| Name | Windows | macOS | Linux |
| --- | --- | --- | --- |
| `home` | `C:\Users\me` | `/Users/me` | `/home/me` |
| `desktop` | `C:\Users\me\Desktop` | `/Users/me/Desktop` | `/home/me/Desktop` |
| `documents` | `C:\Users\me\Documents` | `/Users/me/Documents` | `/home/me/Documents` |
| `downloads` | `C:\Users\me\Downloads` | `/Users/me/Downloads` | `/home/me/Downloads` |
| `appData` | `C:\Users\me\AppData\Roaming` | `/Users/me/Library/Application Support` | `/home/me/.config` |
| `userData` | `appData` + app name | `appData` + app name | `appData` + app name |
| `temp` | `C:\Users\me\AppData\Local\Temp` | `/tmp` | `/tmp` |
| `exe` | `C:\Program Files\<App>\<App>.exe` | `/Applications/<App>.app/Contents/MacOS/<App>` | `/opt/<app>/<app>` |

These come from `packages/desktop/src/host/pathlib.ts`. The sources for the platform rules are in [`docs/design/desktop-native-study.md`](design/desktop-native-study.md).

## The simulated file system

The file system is an in-memory tree. It is kept in `sessionStorage` under `shipvo.desktop.fs`, so a reload keeps your files. Each OS skin has its own tree, seeded with the folders above and the usual system folders. File dialogs browse it, `desktop.fs` and the Tauri `plugin-fs` read and write it, and a `<input type="file">` reads the picked file from it.

Errors carry Node-style codes: `ENOENT`, `EEXIST`, `EISDIR`, `ENOTDIR`, `ENOTEMPTY`, `EPERM`, `EINVAL`. Every read and write is logged as `fs.*`.

Put files in it before a test:

- from the agent channel: `set_desktop` with `files` (below);
- from code: `host.control.seedFiles({ "~/Documents/todo.txt": "buy bait" })`, where `~` is the home folder of the current OS.

`desktop_reset` and `host.control.reset()` throw the trees away and seed them again.

## Electron apps

**Renderer.** `import { ipcRenderer, contextBridge, webFrame, clipboard, shell, nativeTheme, webUtils } from "electron"` gives you `@shipvo/desktop/electron`. Calls to the main process cross a relay and keep Electron's rules for what can be sent: `Date`, `Map`, `Set`, typed arrays, `BigInt` and `undefined` arrive intact, and a function throws `DataCloneError`. `contextBridge.exposeInMainWorld(key, api)` sets a frozen copy on `window[key]`. `ipcRenderer.sendSync` cannot wait in a browser: it logs a warning and returns `undefined`, so use `invoke`.

**Preload.** Your preload file runs first in every window, so a `contextBridge` API is on `window` before your app starts.

**Main process.** `shipvo run` runs your main file (JavaScript or TypeScript) in a child Node process. In it:

- `electron` is the simulated main-process Electron (`app`, `BrowserWindow`, `ipcMain`, `dialog`, `Menu`, `MenuItem`, `Tray`, `Notification`, `shell`, `clipboard`, `nativeTheme`, `globalShortcut`, `screen`, `nativeImage`, `session`, `protocol`, `powerMonitor`, `autoUpdater`). Each call that draws or reads something goes to the simulated desktop and keeps Electron's signatures and return shapes.
- `process.platform` and `os.platform()` report the simulated OS.
- `BrowserWindow` creates a simulated window. `loadFile("dist/index.html")` and `loadURL("http://localhost:5173/")` load your build.
- `app.quit()` follows Electron's order: `before-quit`, each window's close (which can be vetoed), `will-quit`, `quit`.
- Writes go only to `<project>/.shipvo/userData`, which is `app.getPath("userData")`. A write anywhere else fails with `EACCES` and a message that names the path. Reads are real. `app.getPath("home")`, `documents`, `downloads` and the others are folders under `userData`.
- A native addon (`.node`) stops with a message that names the module.
- `dialog.show*Sync` works in the main process.

The main process reads and writes real folders inside `userData`. The file dialogs browse the simulated file system, so a path a dialog returns is a simulated path.

**IPC with no main process.** Without a main file, `ipcRenderer.invoke` rejects with a message that says how to connect one. Answer the channel in the page instead:

```ts
import { mockIpc } from "@shipvo/desktop/electron";
mockIpc({ "notes:list": () => ["a.txt", "b.txt"] });
```

IPC is logged as `ipc.*`.

## Tauri apps

**Mocks.** `invoke` looks for a JavaScript mock. Put them in `shipvo.desktop.mocks.ts`:

```ts
import { registerCommands } from "@shipvo/desktop/tauri/mocks";

registerCommands({
  greet: ({ name }) => `Hello, ${name}!`,
});
```

An unmocked command rejects with a string and is logged as `invoke.unmocked`:

```
Command "<name>" has no simulator mock. Add it to shipvo.desktop.mocks.ts.
```

A command that has a mock logs `invoke.call`. A mock that throws an `Error` rejects with its message, as Rust can only send plain values. `mockIPC(handler)` (the same name as Tauri's) answers every command with one handler. `plugin-shell`'s `Command` calls the mock named `shell:<program>` and `plugin-http`'s `fetch` calls `http:fetch`.

**Capabilities.** With `src-tauri/capabilities/*.json` in the project, a call whose permission is not granted rejects with `<command> not allowed. Permissions associated with this command: <permission>` and is logged as `capability.denied`. A file path with a `..` segment is refused. Without capability files every call is allowed and `capability.unchecked` is logged once.

**Plugins.** Stand-ins exist for the dialog, fs, clipboard-manager, notification, shell, os, global-shortcut, store, opener, process, http, log, window-state, autostart, cli, deep-link, positioner and updater plugins. The `sql`, `stronghold`, `upload` and `websocket` plugins reject with a message naming the call and log `plugin.unsupported`. The `store` plugin keeps its JSON in the simulated file system under the app data folder, so it survives a reload. `requestPermission()` in the notification plugin grants permission; `setNotificationPermission("denied")` from `@shipvo/desktop/tauri/mocks` sets what the app sees. The full list is in the [package README](../packages/desktop/README.md#tauri-stand-ins).

App folders follow the bundle identifier (`dev.shipvo.<app>`), so `appDataDir()` is `…\AppData\Roaming\dev.shipvo.<app>` on Windows, `…/Library/Application Support/dev.shipvo.<app>` on macOS and `…/.local/share/dev.shipvo.<app>` on Linux.

## Drive it with an agent

The agent channel is a WebSocket on the same server as the page.

- **Path:** `/__shipvo/agent`
- **Roles:** the browser tab is `screen`. Your agent or test is `driver`. Messages from a `driver` go to the `screen` and back. A second connection with the same role replaces the first.
- **Address:** `ws://127.0.0.1:<port>/__shipvo/agent?role=driver&token=<token>`
- **Token:** `shipvo run` writes `port`, `platform` (`windows`, `mac` or `linux`), `app`, `token` and `pid` to `.shipvo/run.json` (readable by you only) and removes the file when it stops. The page gets its own token that is never in that file.
- **Rules:** loopback only. The `Host` header and any `Origin` must be this server's address. A wrong token gets `401`.

Send JSON with a number `id` and a `type`. The reply has the same `id` and `type`, and `ok`. A failure is `{ "ok": false, "code": "...", "error": "..." }`, with the screen when it can be read. Codes: `bad_request`, `bad_direction`, `unknown_request`, `not_ready`, `stale_ref`, `not_visible`, `disabled`, `covered`, `not_a_field`, `no_such_menu_item`, `no_such_window`.

Every action that works replies with `"delivery": "delivered"`, the new `screen` and the `desktop` summary.

### `screen`

Reads the desktop. One accessibility tree covers the menu bar, taskbar or dock, tray, dialogs, menus, toasts and the app inside every window. A window's page appears as a `document` line inside its `window`. Refs (`eN`) stay the same while the element stays in the page. Aliases: `tree`.

```json
{ "id": 1, "type": "screen" }
```

```json
{ "id": 1, "type": "screen", "ok": true,
  "screen": "- desktop [os=mac]:\n  - window \"Notes\" [id=main] [focused]:\n    - document \"Notes\":\n      - button \"Save\" [ref=e12]\n...",
  "desktop": "Desktop: mac (darwin), light theme, online, locale en-US.\nWindows (1):\n- main \"Notes\" 800x600 at 40,30 (focused)\n...",
  "windows": [ { "id": "main", "title": "Notes", "x": 40, "y": 30, "width": 800, "height": 600, "focused": true, "minimized": false, "maximized": false, "fullscreen": false, "visible": true, "url": "/app/" } ] }
```

`tree` replies with `{ "ok": true, "tree": "..." }`.

### `click`

Fields: `ref` (required), `button` (`"left"` or `"right"`, default `"left"`), `count` (`1` or `2`, default `1`). `tap` is an alias. A right click sends `contextmenu`.

```json
{ "id": 2, "type": "click", "ref": "e12" }
```
```json
{ "id": 2, "type": "click", "ok": true, "delivery": "delivered", "screen": "...", "desktop": "..." }
```

### `type`

Fields: `ref` of a text field (required), `text` (required), `submit` (`true` also presses Enter; `enter` works as well).

```json
{ "id": 3, "type": "type", "ref": "e7", "text": "Buy fish hooks", "submit": false }
```
```json
{ "id": 3, "type": "type", "ok": true, "delivery": "delivered", "value": "Buy fish hooks", "screen": "...", "desktop": "..." }
```

### `key`

Fields: `keys` (required, `key` works as well): an Electron-style combination such as `CmdOrCtrl+S`, `CmdOrCtrl+Shift+S`, `Alt+F4`, `Escape`, `F10`. `CmdOrCtrl` is Cmd on macOS and Ctrl elsewhere. While a dialog or menu is open it gets the key; otherwise the focused window's app does, and a key the app leaves alone can run a registered shortcut or a menu accelerator. `back` is an alias for `key` `Escape`.

```json
{ "id": 4, "type": "key", "keys": "CmdOrCtrl+S" }
```
```json
{ "id": 4, "type": "key", "ok": true, "delivery": "delivered", "keys": "CmdOrCtrl+S", "handledByApp": false, "shortcut": true, "screen": "...", "desktop": "..." }
```

### `scroll`

Fields: `direction` (`up`, `down`, `left`, `right`; required), `ref` (optional; without it the focused window's page scrolls).

```json
{ "id": 5, "type": "scroll", "direction": "down", "ref": "e20" }
```

### `drag`

Fields: `from` and `to`, each a ref or a point `{ "x": 10, "y": 20 }` on the page. It sends pointer and mouse events, and HTML drag-and-drop events.

```json
{ "id": 6, "type": "drag", "from": "e14", "to": { "x": 640, "y": 300 } }
```

### `menu`

Fields: `path`, a list of labels such as `["File", "Save"]`. It activates an enabled item in an open menu, the focused window's menu or the application menu. An unknown or disabled item replies with `no_such_menu_item`.

```json
{ "id": 7, "type": "menu", "path": ["File", "Save"] }
```

### `window`

Fields: `action` (`focus`, `close`, `minimize`, `maximize`, `restore`, `move`, `resize`; required), `window_id` (default `"main"`; `windowId` and `window` work as well), `x` and `y` for `move`, `width` and `height` for `resize`. The request's own `id` pairs the reply, so the window's id travels as `window_id`.

```json
{ "id": 8, "type": "window", "action": "resize", "window_id": "main", "width": 640, "height": 480 }
```

A missing window replies with `no_such_window` and lists the windows.

### `set_desktop`

Sets up the desktop. All fields are optional.

| Field | What it does |
| --- | --- |
| `os` | `"windows"`, `"mac"` or `"linux"`: switch skin without reloading. |
| `dark` | `true` or `false`: the desktop theme. |
| `files` | An object of path to text: seed files. `~` is the home folder. |
| `clipboard` | Text to put on the clipboard. |
| `answer_dialog` | Pre-answer the next dialog: `{ "response": 0 }` for a message box, `{ "paths": ["/Users/me/Documents/todo.txt"] }` for an open or save dialog, `"checked"` for the checkbox. |

```json
{ "id": 9, "type": "set_desktop", "os": "linux", "dark": true, "files": { "~/Documents/todo.txt": "buy bait" }, "answer_dialog": { "paths": ["/home/me/Documents/todo.txt"] } }
```

### `desktop_log`

Reads the log of everything simulated. Fields: `kind` (keep entries whose kind starts with this, for example `"dialog"`), `limit` (the last n), `clear` (`true` empties the log after reading).

```json
{ "id": 10, "type": "desktop_log", "kind": "dialog", "limit": 5 }
```
```json
{ "id": 10, "type": "desktop_log", "ok": true, "log": [ { "t": 1767602460000, "kind": "dialog.open", "simulated": true, "detail": { "title": null, "properties": ["openFile"] } } ] }
```

### `desktop_reset`

Cancels open dialogs and menus, clears notifications, tray items, shortcuts and the application menu, closes every window but `main`, empties the clipboard, files and log. No fields.

```json
{ "id": 11, "type": "desktop_reset" }
```

## Everything is simulated and logged

Every action the simulated desktop takes is an entry in the log, and every entry has `simulated: true`. `desktop_log` (or `desktop.log()` in the app) returns them.

| Kind starts with | Examples |
| --- | --- |
| `window.` | `window.create`, `window.close`, `window.close-vetoed`, `window.skin`, `window.native` |
| `dialog.` | `dialog.open`, `dialog.save`, `dialog.message`, `dialog.close` |
| `menu.` | `menu.set`, `menu.click`, `menu.role` |
| `fs.` | `fs.read`, `fs.write`, `fs.readdir`, `fs.mkdir`, `fs.rm`, `fs.rename`, `fs.seed` |
| `clipboard.` | `clipboard.read`, `clipboard.write`, `clipboard.clear` |
| `notification.` | `notification.show`, `notification.click`, `notification.close` |
| `tray.` | `tray.create`, `tray.click`, `tray.right-click` |
| `shortcut.` | `shortcut.register`, `shortcut.press`, `shortcut.system` |
| `shell.` | `shell.openExternal`, `shell.showItemInFolder`, `shell.openPath` |
| `ipc.` | `ipc.invoke`, `ipc.send`, `ipc.mock`, `ipc.unhandled` |
| `invoke.` | `invoke.call`, `invoke.unmocked` |
| `capability.` | `capability.denied`, `capability.unchecked` |
| `plugin.` | `plugin.unsupported` |

`shell.openExternal("https://…")` writes a `shell.openExternal` entry and opens nothing. A notification is a toast on the simulated desktop and never a real one. A file written in the app is written to the simulated tree.

## Troubleshooting

- **The page says the build failed.** The banner names the module or file. Fix it and save; the desktop reloads.
- **`The desktop build runs Vite and it is not installed in this app`.** Run `npm i -D vite`, or pass your own build with `--build "<command>"`.
- **A call to an Electron main-process API rejects with "no Electron main process is connected".** Run with `--main <file>`, or answer the channel with `mockIpc`.
- **A Tauri call rejects with "has no simulator mock".** Add the command to `shipvo.desktop.mocks.ts`.
- **A Tauri call is `not allowed`.** Add the permission to your `src-tauri/capabilities/*.json`.
- **A ref is rejected as stale.** The page changed since the snapshot. Send `screen` again and use the new ref.

## Next steps

- [`@shipvo/desktop` README](../packages/desktop/README.md): the API
- [`shipvo run`](cli.md#shipvo-run): all options
- [Run your app on a phone in your browser](run.md)
- [Desktop simulator: study against the real systems](design/desktop-native-study.md)
