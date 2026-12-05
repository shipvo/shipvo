// Stand-ins for an app's own native handlers, shared by the bridge (`window.zero.invoke("native.ping")`) and the core runtime
// (`Cmd.request("name", ...)`, `Cmd.host("name", ...)`). An app's `shipvo.desktop.mocks.ts` calls `registerNativeSdkMocks`.
// The registry lives on `globalThis`, so two copies of this module in one window share it (as the Tauri mocks do).
// Erasable TypeScript only.

export type NativeSdkMock = (payload: unknown, ctx: { command?: string; name?: string }) => unknown | Promise<unknown>;

const KEY = "__SHIPVO_NATIVE_SDK_MOCKS__";

function registry(): Map<string, NativeSdkMock> {
  const g = globalThis as unknown as Record<string, Map<string, NativeSdkMock> | undefined>;
  if (!g[KEY]) g[KEY] = new Map();
  return g[KEY]!;
}

/** `registerNativeSdkMocks({ "native.ping": () => ({ message: "pong" }) })`. */
export function registerNativeSdkMocks(map: Record<string, NativeSdkMock>): void {
  for (const [name, fn] of Object.entries(map)) registry().set(name, fn);
}

export function clearNativeSdkMocks(): void {
  registry().clear();
}

export function lookupNativeSdkMock(name: string): NativeSdkMock | undefined {
  return registry().get(name);
}
