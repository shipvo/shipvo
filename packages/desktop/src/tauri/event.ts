import { windowId } from "./_host.ts";
import { addListener, checkName, dispatch, toSpec } from "./_bus.ts";
import type { Event, EventCallback, EventTargetSpec, UnlistenFn } from "./_bus.ts";
import { ensureWindowEvents } from "./_winevents.ts";

export type { Event, EventCallback, UnlistenFn, EventTargetSpec as EventTarget };
export type EventName = string;
export type Options = { target?: string | EventTargetSpec };

export const TauriEvent = {
  WINDOW_RESIZED: "tauri://resize",
  WINDOW_MOVED: "tauri://move",
  WINDOW_CLOSE_REQUESTED: "tauri://close-requested",
  WINDOW_DESTROYED: "tauri://destroyed",
  WINDOW_FOCUS: "tauri://focus",
  WINDOW_BLUR: "tauri://blur",
  WINDOW_SCALE_FACTOR_CHANGED: "tauri://scale-change",
  WINDOW_THEME_CHANGED: "tauri://theme-changed",
  WINDOW_RESUMED: "tauri://resumed",
  WINDOW_SUSPENDED: "tauri://suspended",
  WINDOW_CREATED: "tauri://window-created",
  WEBVIEW_CREATED: "tauri://webview-created",
  DRAG_ENTER: "tauri://drag-enter",
  DRAG_OVER: "tauri://drag-over",
  DRAG_DROP: "tauri://drag-drop",
  DRAG_LEAVE: "tauri://drag-leave",
} as const;

/** Listen for an event on the app-wide bus. Resolves to a function that stops listening. */
export async function listen<T>(event: string, handler: EventCallback<T>, options?: Options): Promise<UnlistenFn> {
  checkName(event);
  if (event.startsWith("tauri://")) ensureWindowEvents();
  return addListener(event, handler as EventCallback<never>, windowId(), options?.target);
}

/** Like `listen`, but stops after the first event. */
export async function once<T>(event: string, handler: EventCallback<T>, options?: Options): Promise<UnlistenFn> {
  let unlisten: UnlistenFn = () => {};
  let fired = false;
  unlisten = await listen<T>(
    event,
    (e) => {
      if (fired) return;
      fired = true;
      unlisten();
      handler(e);
    },
    options,
  );
  if (fired) unlisten();
  return unlisten;
}

/** Send an event to every listener in every window. */
export async function emit<T>(event: string, payload?: T): Promise<void> {
  checkName(event);
  dispatch(event, payload, null);
}

/** Send an event to the listeners of one window (a label, or a `{ kind, label }` target). */
export async function emitTo<T>(target: string | EventTargetSpec, event: string, payload?: T): Promise<void> {
  checkName(event);
  dispatch(event, payload, toSpec(target));
}
