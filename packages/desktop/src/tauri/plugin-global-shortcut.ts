import { host, state, toHostAccelerator } from "./_host.ts";
import { need } from "./_caps.ts";

export type ShortcutEvent = { shortcut: string; id: number; state: "Pressed" | "Released" };
export type ShortcutHandler = (event: ShortcutEvent) => void;

/** A stable number from the shortcut's modifiers and key (real Tauri derives its id the same way: from the shortcut itself). */
function idOf(accel: string): number {
  const parts = toHostAccelerator(accel).toLowerCase().split("+");
  let h = 2166136261;
  for (const c of parts.sort().join("+")) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** Register shortcuts. The handler runs for `Pressed` and then `Released`. Rejects when the host refuses one. */
export async function register(shortcuts: string | string[], handler: ShortcutHandler): Promise<void> {
  need("global-shortcut:allow-register", "plugin:global-shortcut|register");
  for (const s of Array.isArray(shortcuts) ? shortcuts : [shortcuts]) {
    const id = idOf(s);
    const ok = host().shortcuts.register(toHostAccelerator(s), () => {
      handler({ shortcut: s, id, state: "Pressed" });
      handler({ shortcut: s, id, state: "Released" });
    });
    if (!ok) throw `HotKey already registered or invalid: ${s}`;
    state().shortcuts.set(s, new Set([id]));
  }
}

export async function unregister(shortcuts: string | string[]): Promise<void> {
  need("global-shortcut:allow-unregister", "plugin:global-shortcut|unregister");
  for (const s of Array.isArray(shortcuts) ? shortcuts : [shortcuts]) {
    host().shortcuts.unregister(toHostAccelerator(s));
    state().shortcuts.delete(s);
  }
}

export async function unregisterAll(): Promise<void> {
  need("global-shortcut:allow-unregister-all", "plugin:global-shortcut|unregister_all");
  host().shortcuts.unregisterAll();
  state().shortcuts.clear();
}

export async function isRegistered(shortcut: string): Promise<boolean> {
  need("global-shortcut:allow-is-registered", "plugin:global-shortcut|is_registered");
  return host().shortcuts.isRegistered(toHostAccelerator(shortcut));
}
