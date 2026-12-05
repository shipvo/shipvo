import { desktopConfig, host } from "./_host.ts";

export async function getName(): Promise<string> {
  try {
    return host().app || desktopConfig().app || "app";
  } catch {
    return desktopConfig().app ?? "app";
  }
}

export async function getVersion(): Promise<string> {
  return desktopConfig().version ?? "0.0.0";
}

export async function getTauriVersion(): Promise<string> {
  return "2.0.0";
}

export async function getIdentifier(): Promise<string> {
  const name = (await getName()).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "app";
  return `dev.shipvo.${name}`;
}

export async function getBundleType(): Promise<string> {
  const os = host().os;
  return os === "windows" ? "nsis" : os === "mac" ? "app" : "appimage";
}

export async function setTheme(theme?: "light" | "dark" | null): Promise<void> {
  if (theme === "light" || theme === "dark") host().theme.set(theme);
}

export async function defaultWindowIcon(): Promise<null> {
  return null;
}

export async function show(): Promise<void> {
  for (const w of host().windows.list()) host().windows.show(w.id);
}

export async function hide(): Promise<void> {
  for (const w of host().windows.list()) host().windows.hide(w.id);
}

export async function setDockVisibility(_visible: boolean): Promise<void> {}
