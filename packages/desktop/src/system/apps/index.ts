// The built-in system apps. Importing this file injects the apps' stylesheet once (<style data-sd-sys-apps>) when there is a document.
import type { SystemApp } from "../types.ts";
import { ensureStyles } from "./kit.ts";
import { filesApp } from "./files.ts";
import { settingsApp } from "./settings.ts";
import { browserApp } from "./browser.ts";
import { cameraApp } from "./camera.ts";
import { photosApp } from "./photos.ts";
import { notesApp } from "./notes.ts";
import { calculatorApp } from "./calculator.ts";
import { calendarApp } from "./calendar.ts";
import { clockApp } from "./clock.ts";
import { mapsApp } from "./maps.ts";
import { terminalApp } from "./terminal.ts";

/** In registry order: pinned apps first (Files, Settings, Browser), then the rest. */
export const SYSTEM_APPS: SystemApp[] = [filesApp, browserApp, settingsApp, cameraApp, photosApp, notesApp, calculatorApp, calendarApp, clockApp, mapsApp, terminalApp];

try { if (typeof document !== "undefined") ensureStyles(document); } catch { /* no document: each app injects the styles when it mounts */ }
