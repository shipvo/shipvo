// JavaScript stand-ins for Rust commands. An app's `shipvo.desktop.mocks.ts` calls `registerCommands`.
// The registry lives on `globalThis` so two copies of this module in one window share it.
import { state } from "./_host.ts";

export type CommandMock = (args: Record<string, unknown>) => unknown | Promise<unknown>;
type Registry = { commands: Map<string, CommandMock>; ipc: ((cmd: string, args: unknown) => unknown) | null };

const KEY = "__SHIPVO_TAURI_MOCKS__";

function registry(): Registry {
  const g = globalThis as unknown as Record<string, Registry | undefined>;
  if (!g[KEY]) g[KEY] = { commands: new Map(), ipc: null };
  return g[KEY]!;
}

/** Register mocks: `registerCommands({ greet: ({ name }) => "Hello " + name })`. */
export function registerCommands(map: Record<string, CommandMock>): void {
  for (const [name, fn] of Object.entries(map)) registry().commands.set(name, fn);
}

export function clearCommands(): void {
  const r = registry();
  r.commands.clear();
  r.ipc = null;
}

export function hasCommand(name: string): boolean {
  const r = registry();
  return r.commands.has(name) || r.ipc !== null;
}

/** Used by `invoke`. Not part of the public mock API. */
export function lookupCommand(name: string): CommandMock | null {
  const r = registry();
  const direct = r.commands.get(name);
  if (direct) return direct;
  const ipc = r.ipc;
  if (ipc) return (args) => ipc(name, args);
  return null;
}

/** Same name and shape as `@tauri-apps/api/mocks`: one handler for every command. */
export function mockIPC(cb: (cmd: string, payload?: unknown) => unknown): void {
  registry().ipc = cb;
}

/** Window mocks are not needed: the simulated desktop has real windows. Kept so imports resolve. */
export function mockWindows(_current: string, ..._additional: string[]): void {}

export function clearMocks(): void {
  clearCommands();
}

/** Set the notification permission the app will see (`"granted"`, `"denied"` or `"default"`). */
export function setNotificationPermission(value: "granted" | "denied" | "default"): void {
  state().permission = value;
}

/** Deliver URLs to the app as if the OS opened them (for `plugin-deep-link`'s `onOpenUrl`). */
export function simulateOpenUrl(urls: string[]): void {
  // Imported lazily so this file stays free of plugin imports at load time.
  void import("./plugin-deep-link.ts").then((m) => m._deliver(urls));
}
