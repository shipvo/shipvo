import { logEvent } from "./_host.ts";

/** A feature the simulator cannot do. Logged as `plugin.unsupported`, then the call rejects with a plain message. Never pretends success. */
export function unsupported(plugin: string, fn: string): Promise<never> {
  const message = `${plugin}.${fn} has no simulator build. It does nothing in \`shipvo run\`; mock it in shipvo.desktop.mocks.ts if the app needs a result.`;
  logEvent("plugin.unsupported", { plugin, function: fn });
  return Promise.reject(message);
}

/** For calls that return nothing and cannot do anything here (badges, dock visibility): log and resolve. */
export function ignored(plugin: string, fn: string): void {
  logEvent("plugin.unsupported", { plugin, function: fn, ignored: true });
}
