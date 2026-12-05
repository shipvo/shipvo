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
  /** Explicit target from `listen(..., { target })`, if any. */
  target: EventTargetSpec | null;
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

export function toSpec(target: string | EventTargetSpec | undefined | null): EventTargetSpec | null {
  if (target == null) return null;
  return typeof target === "string" ? { kind: "AnyLabel", label: target } : target;
}

const NAME = /^[A-Za-z0-9-/:_]+$/;
/** Real Tauri only accepts these characters in event names. Rejects with a string like the runtime does. */
export function checkName(event: string): void {
  if (typeof event !== "string" || !NAME.test(event)) {
    throw `"${String(event)}" is not a valid event name. Event names may contain only alphanumeric characters, "-", "/", ":" and "_".`;
  }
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
  map.set(id, { id, event, handler, owner, target: toSpec(target) });
  return () => {
    b.listeners.get(event)?.delete(id);
  };
}

/** Deliver to every matching listener now. `to` is null (everyone), a window label, or a target with a kind. */
export function dispatch(event: string, payload: unknown, to: string | EventTargetSpec | null): void {
  const b = bus();
  const map = b.listeners.get(event);
  const spec = toSpec(to);
  logEvent("ipc.emit", { event, to: targetLabel(spec) });
  if (!map) return;
  const emitKind = spec && spec.kind !== "Any" ? spec.kind : null;
  // An App target is for Rust listeners only.
  if (emitKind === "App") return;
  const emitLabel = spec && "label" in spec ? spec.label : null;
  for (const entry of [...map.values()]) {
    if (!map.has(entry.id)) continue;
    let match = true;
    if (emitLabel !== null) {
      const lt = entry.target;
      if (lt && lt.kind === "App") match = false;
      else if (lt && "label" in lt) {
        match = lt.label === emitLabel;
        const a = emitKind, k = lt.kind;
        if ((a === "Window" && k === "Webview") || (a === "Webview" && k === "Window")) match = false;
      } else match = entry.owner === emitLabel;
    } else if (entry.target && entry.target.kind === "App") match = false;
    if (!match) continue;
    try {
      entry.handler({ event, id: entry.id, payload } as Event<never>);
    } catch (err) {
      logEvent("ipc.error", { event, message: String((err as Error)?.message ?? err) });
    }
  }
}
