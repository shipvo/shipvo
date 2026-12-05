import { host, state } from "./_host.ts";

export type Permission = "granted" | "denied" | "default";
export type Options = {
  id?: number;
  channelId?: string;
  title: string;
  body?: string;
  icon?: string;
  sound?: string;
  silent?: boolean;
  [key: string]: unknown;
};

/** `true` once the app has asked and been granted. */
export async function isPermissionGranted(): Promise<boolean> {
  return state().permission === "granted";
}

/** The simulated desktop grants it unless a test set it to `"denied"` (see `setNotificationPermission` in `mocks.ts`). */
export async function requestPermission(): Promise<Permission> {
  const st = state();
  if (st.permission === "default") st.permission = "granted";
  return st.permission;
}

/** Shows a toast. Nothing is shown when permission was denied. */
export function sendNotification(options: Options | string): void {
  if (state().permission === "denied") return;
  const o = typeof options === "string" ? { title: options } : options;
  host().notifications.show({ title: o.title, body: o.body, silent: o.silent ?? (o.sound === undefined ? undefined : false) });
}

export async function cancel(_notifications: number[]): Promise<void> {}
export async function cancelAll(): Promise<void> {}
export async function active(): Promise<unknown[]> {
  return host().notifications.list();
}
export async function removeActive(_notifications: unknown[]): Promise<void> {}
export async function removeAllActive(): Promise<void> {
  for (const n of host().notifications.list()) host().notifications.close(n.id);
}
