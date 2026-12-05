// The in-page event bus. One bus per host object, so every window of the app shares it.
import { host, logEvent } from "./_host.ts";

export type TauriEventName = string;
export type Event<T> = { event: string; id: number; payload: T };
export type EventCallback<T> = (event: Event<T>) => void;
export type UnlistenFn = () => void;
export type EventTargetSpec =
  | { kind: "Any" }
  | { kind: "AnyLabel"; label: string }
  | { kind: "App" }
  | { kind: "Window"; label: string }
  | { kind: "Webview"; label: string }
  | { kind: "WebviewWindow"; label: string };

type Entry = {
  id: number;
  event: string;
  handler: (e: Event<never>) => void;
  /** Window that registered the listener. */
  owner: string;
  /** Explicit target label from `listen(..., { target })`, if any. */
  target: string | null;
};

type Bus = { listeners: Map<string, Map<number, Entry>>; nextId: number };

export function bus(): Bus {
  const h = host() as unknown as { __tauriEventBus?: Bus };
  if (!h.__tauriEventBus) h.__tauriEventBus = { listeners: new Map(), nextId: 1 };
  return h.__tauriEventBus;
}

export function targetLabel(target: string | EventTargetSpec | undefined | null): string | null {
  if (target == null) return null;
  if (typeof target === "string") return target;
  return "label" in target ? target.label : null;
}

export function addListener(
  event: string,
  handler: (e: Event<never>) => void,
  owner: string,
  target: string | EventTargetSpec | undefined,
): UnlistenFn {
  const b = bus();
  const id = b.nextId++;
  let map = b.listeners.get(event);
  if (!map) b.listeners.set(event, (map = new Map()));
  map.set(id, { id, event, handler, owner, target: targetLabel(target) });
  return () => {
    b.listeners.get(event)?.delete(id);
  };
}

/** Deliver to every matching listener now. `to` is a window label, or null for everyone. */
export function dispatch(event: string, payload: unknown, to: string | null): void {
  const b = bus();
  const map = b.listeners.get(event);
  logEvent("ipc.emit", { event, to });
  if (!map) return;
  for (const entry of [...map.values()]) {
    if (!map.has(entry.id)) continue;
    const wanted = entry.target ?? entry.owner;
    const match = to === null || wanted === to || (entry.target === null && entry.owner === to);
    if (!match) continue;
    try {
      entry.handler({ event, id: entry.id, payload } as Event<never>);
    } catch (err) {
      logEvent("ipc.error", { event, message: String((err as Error)?.message ?? err) });
    }
  }
}
