// Stands in for packages/desktop/src/index.ts in the tauri tests, so they do not depend on the core client.
export function hostOf() {
  return globalThis.__SHIPVO_DESKTOP_HOST__;
}
export function windowIdOf() {
  return globalThis.__TEST_WINDOW_ID__ ?? "main";
}
