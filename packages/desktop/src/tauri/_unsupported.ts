import { logEvent } from "./_host.ts";
import { lookupCommand } from "./mocks.ts";

/**
 * A feature the simulator cannot run. If the app registered a mock named `<plugin>:<fn>` (`registerCommands({ "sql:select": ... })`),
 * the call goes to it and resolves with its result. Otherwise it is logged as `plugin.unsupported` and rejects with a plain
 * message that names the mock key to add. It never pretends success.
 */
export async function unsupported<T = never>(plugin: string, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const key = `${plugin}:${fn}`;
  const mock = lookupCommand(key);
  if (mock) {
    logEvent("invoke.call", { command: key, args });
    try {
      return (await mock(args)) as T;
    } catch (err) {
      throw err instanceof Error ? err.message : err;
    }
  }
  logEvent("plugin.unsupported", { plugin, function: fn, mock: key });
  throw `${plugin}.${fn} has no simulator build. Add a mock named "${key}" to shipvo.desktop.mocks.ts (registerCommands({ "${key}": (args) => result })).`;
}

/** For calls that return nothing and cannot do anything here (badges, dock visibility): log and resolve. */
export function ignored(plugin: string, fn: string): void {
  logEvent("plugin.unsupported", { plugin, function: fn, ignored: true });
}
