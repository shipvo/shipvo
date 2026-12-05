# Native SDK stand-ins

Runs [Native SDK](https://native-sdk.dev) apps in the Shipvo desktop simulator, the same way the Electron and Tauri stand-ins
do: study the documented contract (see [STUDY.md](./STUDY.md)), then answer it honestly in a browser tab. Nothing here is
Native SDK code or artwork. Everything the stand-ins do is written to the desktop host log as `simulated: true` entries with
kinds starting `native-sdk.`.

## Shape A: a web frontend (`native init --frontend react|vite|...`)

The page talks to the native side through `window.zero`. Install the stand-in before the app's code runs:

```ts
import { installNativeSdkBridge } from "@shipvo/desktop/native-sdk";
import { hostOf, windowIdOf } from "@shipvo/desktop";
import manifest from "./app.json";

installNativeSdkBridge(window, { host: hostOf(), windowId: () => windowIdOf(), manifest });
await window.zero.invoke("native-sdk.dialog.showMessage", { title: "Confirm", message: "Delete?", primaryButton: "Delete", secondaryButton: "Cancel" }); // "primary" | "secondary"
```

Answered through the simulated desktop: `native-sdk.window.list|create|focus|close`, `dialog.openFile|saveFile|showMessage`,
`clipboard.readText|writeText|read|write` (text/plain, plus the last text/html or rtf value written through the bridge),
`os.openUrl` (with the `external_links` policy), `os.showNotification` (an action click dispatches the command),
`os.revealPath`, `os.addRecentDocument|clearRecentDocuments` (an in-memory list), `credentials.set|get|delete` (in memory
only, never logged), `command.invoke|list`, `platform.supports` (answers for this simulator), `webview.list`. Helpers:
`zero.windows`, `zero.commands`, `zero.platform`, `zero.os`, `zero.clipboard`, `zero.credentials`, `zero.views`,
`zero.webviews`, and `zero.on("shortcut" | "command" | "app:activate" | "app:deactivate" | "drop:files", cb)`. Manifest
`shortcuts` fire `shortcut` events; manifest `menus` go on the simulated menu bar.

Permissions follow the docs when a manifest is passed: dialog, OS, clipboard and credential commands are default-deny unless
listed in `builtin_bridge.commands`; each command needs its permission; origins are checked against `zero://app`. With no
manifest everything is allowed and one `capability.unchecked` entry says so. Errors reject with `{ code, message }` using
the documented codes (`invalid_request`, `unknown_command`, `permission_denied`, `handler_failed`, `payload_too_large`).

Not available, and said so in the rejection: `native-sdk.view.*` (native toolbars, sidebars, buttons) and child webviews
(`webview.create` and friends), and every app-defined native handler (`native.ping`), whose Zig code cannot run here. Answer
those with a mock:

```ts
// shipvo.desktop.mocks.ts
import { registerNativeSdkMocks } from "@shipvo/desktop/native-sdk";
registerNativeSdkMocks({ "native.ping": () => ({ message: "pong", count: 1 }) });
```

## Shape B: a TypeScript core and Native markup (`native init`)

```ts
import { mountNativeApp } from "@shipvo/desktop/native-sdk";
import * as core from "./src/core.ts";          // with @native-sdk/core aliased to native-sdk/core-shim.ts
import markup from "./src/app.native?raw";
import coreSource from "./src/core.ts?raw";      // optional: lets the runtime learn Msg payload field names
import manifest from "./app.json";

const app = mountNativeApp(document.getElementById("app")!, { core, markup, coreSource, manifest });
app.snapshot();   // text dump of the widget tree for agents
```

The loop is the documented one: a widget event dispatches a Msg (`on-press="increment"`, `on-toggle="toggle:{t.id}"`),
`update` returns a Model or `[Model, Cmd]`, the view is rebuilt from the committed model and reconciled into the DOM
(keyed `<for>` items keep their DOM, so inputs keep focus and caret), `subscriptions(model)` is diffed by key after every
commit, and commands run after the commit. An `update` that throws is caught and kept in a bounded ring
(`app.errors()`, `dispatch_errors=` in the snapshot); the app keeps running. `app.reload(markup)` is hot reload: the model
and unchanged widgets are kept, a broken edit keeps the last good view.

Markup: the whole documented grammar (elements, `{expr}` bindings, `on-*` with payloads, `<if>/<else>`,
`<for each as key>` with `<else>`, `<template>`/`<use>`/`<slot>`, `<import>`), parsed tolerantly with line and column errors
(`parseMarkup`). Expressions are evaluated by a small parser (`expr.ts`, no `eval`): paths, literals, `+ - * /`, comparisons,
`and or not`, `++`, the 17 documented functions, exported single-model helpers as bindings. It also accepts `?:`, `!`, `&&`,
`||`, `===`, `!==` and `[i]`, which `native check` would reject.

Effects (`effects.ts`) answered for real: `Cmd.none|batch|now|delay|cancel`, `readFile|writeFile|appendFile|statFile|deleteFile`
(the simulated file system), `fetch` (buffered, by the browser, subject to CORS), `clipboardWrite|clipboardRead`,
`showNotification`, `openExternalUrl`, `revealPath`, `credentials.*` (memory only), `formatLocalTime` (Intl),
`showWindow|hideWindow` (existing windows), `quitApp`, `host|request` (by mocks). `Sub.timer`, `Sub.batch`, and
`Sub.globalShortcut` (registered as a page-scoped shortcut on the simulated desktop, reporting `registered`, `pressed`,
`released`). Everything else (`spawn`, audio, capture, streamed files, line-streamed fetch, `persist`, `store.*`, `db.*`,
images, channels, keyboard injection, launch at login, dock presence, services) is recorded as
`native-sdk.effect.unavailable` and, when the command has an `err` arm, answered with the reason `unsupported`.

The manifest's window title, `menus` and `shortcuts` are applied to the simulated desktop; their commands reach `update`
through the core's `commandMsg(name)` export when it has one.

### Components

Drawn with our own CSS from the documented token names (`theme.ts`), light and dark, `house` and `geist` packs, per-OS
system font stack: `column row stack panel card scroll list list-item grid spacer separator tabs toggle-group button-group
radio-group breadcrumb pagination table table-row table-cell data-grid text span badge tooltip status-bar button
toggle-button toggle segmented-control switch checkbox radio slider progress spinner skeleton select combobox text-field input
search-field textarea input-group input-group-actions dropdown-menu menu-item menu-surface popover context-menu accordion alert
bubble reactions dialog drawer sheet split resizable tree icon avatar chart series code markdown stepper step timeline
timeline-item video`. Every interactive element has `data-part="native-<tag>"` and an accessible name.

Placeholders (a labelled neutral box, recorded once as `native-sdk.component.placeholder`): `image`, `media-surface`,
`terminal`, and any tag not listed above. `app:<name>` icons draw the missing-icon fallback.

## What is simulated, and the limits

- The real SDK compiles the core and the markup to native code and draws with its own GPU/CPU renderer. Here the core runs
  as JavaScript and the markup is DOM. Pixel parity is not a goal; the `house` pack's numbers are ours (the docs publish the
  token names, not the values). Fonts are the OS system stacks, not the bundled Geist typeface.
- Zig cores cannot run. Native views, GPU surfaces, real windows from `windows(model)`, menu-bar `statusItem`, pinch, file
  drops, the app-level key fallback (`keyMsg`) and model persistence are not simulated; a core that exports one of these gets
  a `native-sdk.feature.unavailable` entry.
- A Msg payload's field name lives in a TypeScript type that does not exist at run time. Pass `coreSource` (or `msgFields`)
  and the runtime builds exact Msgs; otherwise the Msg answers any field read with the payload (`msg.id`, `msg.at`).
- `on-input` events are `{ kind: "insert_text", text }`, `{ kind: "delete_backward" }` and `{ kind: "clear" }` (an edit in
  the middle is sent as clear + insert of the whole text). The real `TextInputEvent` has 13 arms whose field names the
  studied docs do not show; `applyTextInputEvent` in `core-shim.ts` reduces exactly these. When `coreSource` is given
  and an arm is typed as bytes (`text: Bytes`), it receives the whole text instead.
- `resizable` keeps its width but has no drag handle; `split` has a draggable divider. Tooltips show on hover and focus.
- Keyboard: Enter and Space activate controls, Enter submits fields, Escape dismisses the topmost surface. Arrow-key roving
  focus in trees, radio groups and menus is not reproduced.
- `snapshot()` follows the automation snapshot's `key=value` style (`role=button name="Reset"`, `dispatch_errors=0`) but is
  not byte-compatible with `snapshot.txt`.
- `native check` (the subset checker) does not run: a core that would fail it still runs here.

## Files

`bridge.ts` (window.zero), `runtime.ts` (mountNativeApp), `view.ts` (markup + model to a node tree), `components.ts`
(renderers and keyed reconciliation), `theme.ts` (tokens and CSS), `icons.ts` (our 49 built-in icon shapes), `markup.ts`
(parser), `expr.ts` (expressions), `core-shim.ts` (`@native-sdk/core`), `effects.ts` (Cmd/Sub interpreter), `mocks.ts`,
`snapshot.ts`, `fixtures/counter.ts` (the starter app and a richer test app).

Tests: `node --test test/native-sdk-*.test.mjs` and `npx vitest run --config vitest.config.mjs e2e/native-sdk.e2e.test.mjs`.
