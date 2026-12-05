import { logEvent, state } from "./_host.ts";

type Cb = (urls: string[]) => void;
const subs = (): Set<Cb> => (state().bag.deepLinkSubs ??= new Set<Cb>());

/** The URLs the app was launched with. The simulator launches with none. */
export async function getCurrent(): Promise<string[] | null> {
  return (state().bag.deepLinkCurrent as string[] | undefined) ?? null;
}
export async function onOpenUrl(cb: Cb): Promise<() => void> {
  subs().add(cb);
  return () => void subs().delete(cb);
}
export async function isRegistered(scheme: string): Promise<boolean> {
  return ((state().bag.deepLinkSchemes ??= new Set<string>()) as Set<string>).has(scheme);
}
export async function register(scheme: string): Promise<void> {
  ((state().bag.deepLinkSchemes ??= new Set<string>()) as Set<string>).add(scheme);
  logEvent("deep-link.register", { scheme });
}
export async function unregister(scheme: string): Promise<void> {
  ((state().bag.deepLinkSchemes ??= new Set<string>()) as Set<string>).delete(scheme);
}
/** For tests and agents: deliver URLs to the app as if the OS opened them. See `simulateOpenUrl` in `mocks.ts`. */
export function _deliver(urls: string[]): void {
  logEvent("deep-link.open", { urls });
  for (const cb of [...subs()]) cb(urls);
}
