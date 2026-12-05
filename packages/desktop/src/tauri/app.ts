import { desktopConfig, host, logEvent, tauriConfig } from "./_host.ts";
import { need } from "./_caps.ts";
import { ignored, unsupported } from "./_unsupported.ts";

const slug = () =>
  (hostApp() ?? desktopConfig().app ?? "app").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";

function hostApp(): string | undefined {
  try {
    return host().app || undefined;
  } catch {
    return undefined;
  }
}

/** The bundle identifier: `identifier` from `tauri.conf.json` when the Vite plugin provides it, else `dev.shipvo.<app>`. */
export function identifierSync(): string {
  return tauriConfig().identifier ?? `dev.shipvo.${slug()}`;
}

export async function getName(): Promise<string> {
  need("core:app:allow-name", "plugin:app|name");
  const cfg = tauriConfig().productName;
  if (cfg) return cfg;
  try {
    return host().app || desktopConfig().app || "app";
  } catch {
    return desktopConfig().app ?? "app";
  }
}

export async function getVersion(): Promise<string> {
  need("core:app:allow-version", "plugin:app|version");
  return tauriConfig().version ?? desktopConfig().version ?? "0.0.0";
}

export async function getTauriVersion(): Promise<string> {
  need("core:app:allow-tauri-version", "plugin:app|tauri_version");
  return tauriConfig().tauriVersion ?? "2.0.0";
}

export async function getIdentifier(): Promise<string> {
  need("core:app:allow-identifier", "plugin:app|identifier");
  return identifierSync();
}

export async function getBundleType(): Promise<string> {
  need("core:app:allow-bundle-type", "plugin:app|bundle_type");
  const os = host().os;
  return os === "windows" ? "nsis" : os === "mac" ? "app" : "appimage";
}

/** `null` follows the desktop's own light or dark setting, which the run page's switch controls. */
export async function setTheme(theme?: "light" | "dark" | null): Promise<void> {
  need("core:app:allow-set-app-theme", "plugin:app|set_app_theme");
  if (theme === "light" || theme === "dark") host().theme.set(theme);
  else host().theme.set(desktopConfig().dark ? "dark" : "light");
}

export async function defaultWindowIcon(): Promise<null> {
  need("core:app:allow-default-window-icon", "plugin:app|default_window_icon");
  return null;
}

export async function supportsMultipleWindows(): Promise<boolean> {
  return true;
}

/** macOS only in real Tauri. Hides every window. */
export async function hide(): Promise<void> {
  need("core:app:allow-app-hide", "plugin:app|app_hide");
  if (host().os !== "mac") return ignored("app", "hide");
  for (const w of host().windows.list()) host().windows.hide(w.id);
}

/** macOS only in real Tauri. */
export async function show(): Promise<void> {
  need("core:app:allow-app-show", "plugin:app|app_show");
  if (host().os !== "mac") return ignored("app", "show");
  for (const w of host().windows.list()) host().windows.show(w.id);
}

export async function setDockVisibility(visible: boolean): Promise<void> {
  need("core:app:allow-set-dock-visibility", "plugin:app|set_dock_visibility");
  if (host().os !== "mac") return ignored("app", "setDockVisibility");
  logEvent("app.dock", { visible });
}

/** macOS 14 and later in real Tauri: web data store identifiers. The simulator has one store only. */
export async function fetchDataStoreIdentifiers(): Promise<number[][]> {
  return host().os === "mac" ? [] : unsupported("app", "fetchDataStoreIdentifiers");
}
export async function removeDataStore(_uuid: number[]): Promise<void> {
  return unsupported("app", "removeDataStore");
}
export const fetchProfileIdentifiers = fetchDataStoreIdentifiers;
export const removeProfile = removeDataStore;

/** Close every window and end the run (since Tauri 2.12). Logged as `app.exit`. */
export async function exit(code = 0): Promise<void> {
  need("core:app:allow-exit", "plugin:app|exit");
  exitApp(code);
}

/** Shared with `plugin-process`. */
export function exitApp(code: number): void {
  logEvent("app.exit", { code });
  const w = host().windows as ReturnType<typeof host>["windows"] & { destroy?: (id: string) => void };
  for (const win of host().windows.list()) {
    if (typeof w.destroy === "function") w.destroy(win.id);
    else w.close(win.id);
  }
}
