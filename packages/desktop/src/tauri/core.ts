import { desktopConfig, host, logEvent } from "./_host.ts";
import { lookupCommand } from "./mocks.ts";

export type InvokeArgs = Record<string, unknown> | number[] | ArrayBuffer | Uint8Array;
export type InvokeOptions = { headers: Headers | Record<string, string> };

export function isTauri(): boolean {
  return true;
}

/** Call a Rust command. Rust cannot run here, so the command must have a mock (see `mocks.ts`). */
export async function invoke<T = unknown>(cmd: string, args: InvokeArgs = {}, _options?: InvokeOptions): Promise<T> {
  const mock = lookupCommand(cmd);
  if (!mock) {
    logEvent("invoke.unmocked", { command: cmd });
    // The real runtime rejects with the serialized backend error, which is a string for `Err(String)`.
    throw `Command "${cmd}" has no simulator mock. Add it to shipvo.desktop.mocks.ts.`;
  }
  logEvent("invoke.call", { command: cmd, args: describeArgs(args) });
  try {
    return (await mock(args as Record<string, unknown>)) as T;
  } catch (err) {
    // Rust can only send serializable values, so an Error becomes its message. Other thrown values pass through.
    throw err instanceof Error ? err.message : err;
  }
}

function describeArgs(args: unknown): unknown {
  try {
    return JSON.parse(JSON.stringify(args ?? {}));
  } catch {
    return "[unserializable]";
  }
}

/** A URL a webview can load for a file on disk. Shape follows the OS, as in Tauri. */
export function convertFileSrc(filePath: string, protocol = "asset"): string {
  const encoded = encodeURIComponent(filePath);
  let os = "linux";
  try {
    os = host().os;
  } catch {
    os = desktopConfig().os ?? "linux";
  }
  return os === "windows" ? `http://${protocol}.localhost/${encoded}` : `${protocol}://localhost/${encoded}`;
}

let channelCount = 0;

/** A stream of messages from a command to the page. A mock calls `channel.onmessage(message)`. */
export class Channel<T = unknown> {
  id: number;
  #onmessage: (response: T) => void = () => {};
  constructor(onmessage?: (response: T) => void) {
    this.id = ++channelCount;
    if (onmessage) this.#onmessage = onmessage;
  }
  get onmessage(): (response: T) => void {
    return this.#onmessage;
  }
  set onmessage(handler: (response: T) => void) {
    this.#onmessage = handler;
  }
  toJSON(): string {
    return `__CHANNEL__:${this.id}`;
  }
}

/** Base class for native objects that Rust hands to the page by id. */
export class Resource {
  #rid: number;
  constructor(rid: number) {
    this.#rid = rid;
  }
  get rid(): number {
    return this.#rid;
  }
  async close(): Promise<void> {}
}

/** Tauri's low-level callback registry. A stand-in for imports that resolve it. */
export function transformCallback<T = unknown>(_callback?: (response: T) => void, _once = false): number {
  return ++channelCount;
}
