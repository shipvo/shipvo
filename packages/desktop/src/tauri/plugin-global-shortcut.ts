import { host, nextId, state, toHostAccelerator } from "./_host.ts";

export type ShortcutEvent = { shortcut: string; id: number; state: "Pressed" | "Released" };
export type ShortcutHandler = (event: ShortcutEvent) => void;

/** Register one or more shortcuts. Rejects when the host refuses one (invalid, or already taken). */
export async function register(shortcuts: string | string[], handler: ShortcutHandler): Promise<void> {
  for (const s of Array.isArray(shortcuts) ? shortcuts : [shortcuts]) {
    const accel = toHostAccelerator(s);
    const id = nextId();
    const ok = host().shortcuts.register(accel, () => handler({ shortcut: s, id, state: "Pressed" }));
    if (!ok) throw new Error(`HotKey already registered or invalid: ${s}`);
    state().shortcuts.set(s, new Set([id]));
  }
}

export async function unregister(shortcuts: string | string[]): Promise<void> {
  for (const s of Array.isArray(shortcuts) ? shortcuts : [shortcuts]) {
    host().shortcuts.unregister(toHostAccelerator(s));
    state().shortcuts.delete(s);
  }
}

export async function unregisterAll(): Promise<void> {
  host().shortcuts.unregisterAll();
  state().shortcuts.clear();
}

export async function isRegistered(shortcut: string): Promise<boolean> {
  return host().shortcuts.isRegistered(toHostAccelerator(shortcut));
}
