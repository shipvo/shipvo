import { host, state } from "./_host.ts";
import { need } from "./_caps.ts";
import { ignored } from "./_unsupported.ts";

/** The web `Notification.permission` values, which the real plugin returns. */
export type Permission = "granted" | "denied" | "default";
export type Action = { id: string; title: string; requiresAuthentication?: boolean; foreground?: boolean; destructive?: boolean; input?: boolean; inputButtonTitle?: string; inputPlaceholder?: string };
export type ActionType = { id: string; actions: Action[]; hiddenPreviewsBodyPlaceholder?: string; customDismissAction?: boolean; allowInCarPlay?: boolean; hiddenPreviewsShowTitle?: boolean; hiddenPreviewsShowSubtitle?: boolean };
export type Options = {
  id?: number;
  channelId?: string;
  title: string;
  body?: string;
  icon?: string;
  sound?: string;
  silent?: boolean;
  actionTypeId?: string;
  group?: string;
  autoCancel?: boolean;
  [key: string]: unknown;
};
export type ActionPerformed = { actionId: string; inputValue?: string; notification: Options };
export type PluginListener = { unregister(): Promise<void> };
export type Channel = { id: string; name: string; description?: string; importance?: number };

type Tracked = Map<string, Options>;
type Listener = (e: ActionPerformed) => void;
const bag = () => state().bag;
const listeners = (): Set<Listener> => (bag().noteListeners ??= new Set<Listener>());
const tracked = (): Tracked => (bag().noteTracked ??= new Map<string, Options>());
const check = (op: string) => need(`notification:allow-${op}`, `plugin:notification|${op.replace(/-/g, "_")}`);

/** `true` once the app has asked and been granted. */
export async function isPermissionGranted(): Promise<boolean> {
  check("is-permission-granted");
  return state().permission === "granted";
}

/** Granted unless a test set `"denied"` (see `setNotificationPermission` in `mocks.ts`). Values are the web ones: "granted", "denied", "default". */
export async function requestPermission(): Promise<Permission> {
  check("request-permission");
  const st = state();
  if (st.permission === "default") st.permission = "granted";
  return st.permission;
}

function wireClicks(): void {
  const b = bag();
  if (b.noteWired) return;
  b.noteWired = true;
  host().notifications.on("click", (n) => {
    const opts = tracked().get(n.id);
    if (!opts) return;
    for (const cb of [...listeners()]) cb({ actionId: "tap", notification: opts });
  });
}

/** Shows a toast. Nothing is shown when permission was denied. */
export function sendNotification(options: Options | string): void {
  check("notify");
  if (state().permission === "denied") return;
  const o: Options = typeof options === "string" ? { title: options } : options;
  const id = host().notifications.show({ title: o.title, body: o.body, silent: o.silent, id: o.id !== undefined ? String(o.id) : undefined });
  // Click events reach the app only for notifications shown while a listener existed, as in the real plugin.
  if (listeners().size > 0) tracked().set(id, o);
}

/** Called when the user clicks a notification (`actionId` is "tap"). */
export async function onAction(cb: (event: ActionPerformed) => void): Promise<PluginListener> {
  check("register-listener");
  listeners().add(cb);
  wireClicks();
  return { unregister: async () => void listeners().delete(cb) };
}

/** Desktop uses only each action's `id` and `title`. Stored so `actionTypeId` can be checked. */
export async function registerActionTypes(types: ActionType[]): Promise<void> {
  check("register-action-types");
  const m = (bag().noteActionTypes ??= new Map<string, ActionType>()) as Map<string, ActionType>;
  for (const t of types) m.set(t.id, t);
}

export async function onNotificationReceived(_cb: (n: Options) => void): Promise<PluginListener> {
  return { unregister: async () => {} };
}

export async function active(): Promise<Array<{ id: number; tag?: string; title: string; body: string }>> {
  check("get-active");
  return host().notifications.list().map((n) => ({ id: Number(n.id) || 0, title: n.title, body: n.body }));
}

export async function removeActive(notifications: Array<{ id: number; tag?: string }>): Promise<void> {
  check("remove-active");
  for (const n of notifications) host().notifications.close(String(n.id));
}

export async function removeAllActive(): Promise<void> {
  check("remove-active");
  for (const n of host().notifications.list()) host().notifications.close(n.id);
}

export async function cancel(_notifications: number[]): Promise<void> {
  ignored("notification", "cancel");
}
export async function cancelAll(): Promise<void> {
  ignored("notification", "cancelAll");
}
export async function pending(): Promise<unknown[]> {
  return [];
}
// Channels exist on Android only. Calls are accepted and do nothing.
export async function createChannel(_c: Channel): Promise<void> {
  ignored("notification", "createChannel");
}
export async function removeChannel(_id: string): Promise<void> {
  ignored("notification", "removeChannel");
}
export async function channels(): Promise<Channel[]> {
  return [];
}
export const Importance = { None: 0, Min: 1, Low: 2, Default: 3, High: 4 } as const;
export const Visibility = { Secret: -1, Private: 0, Public: 1 } as const;
