import { logEvent, state } from "./_host.ts";

/** Whether the app starts at login. Remembered for the run; nothing is registered with the real OS. */
export async function isEnabled(): Promise<boolean> {
  return state().bag.autostart === true;
}
export async function enable(): Promise<void> {
  state().bag.autostart = true;
  logEvent("autostart.enable", {});
}
export async function disable(): Promise<void> {
  state().bag.autostart = false;
  logEvent("autostart.disable", {});
}
