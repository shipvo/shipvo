// The small object that joins `ipcRenderer` in an app window to the Electron main process. It lives on the top page as
// `__SHIPVO_DESKTOP_IPC__`. The page script (`main-host/page-script.mjs`) installs a transport on it when a main process
// is connected; the renderer stand-in reads it. Browser-side file: no Node imports.

export type IpcTransport = {
  /** `ipcRenderer.send`. */
  send(windowId: string, channel: string, args: unknown[]): void;
  /** `ipcRenderer.invoke`. Rejects with an Error whose message is the main process's error text. */
  invoke(windowId: string, channel: string, args: unknown[]): Promise<unknown>;
};
export type IpcDeliver = (channel: string, args: unknown[]) => void;
export type IpcChannel = {
  transport: IpcTransport | null;
  /** The page calls this for `webContents.send`. */
  deliver(windowId: string, channel: string, args: unknown[]): void;
  /** A window's renderer stand-in listens for what the main process sends to that window. Returns the stop function. */
  listen(windowId: string, cb: IpcDeliver): () => void;
};

export const IPC_KEY = "__SHIPVO_DESKTOP_IPC__";

export function createIpcChannel(): IpcChannel {
  const listeners = new Map<string, Set<IpcDeliver>>();
  return {
    transport: null,
    deliver(windowId, channel, args) {
      for (const cb of [...(listeners.get(windowId) ?? [])]) cb(channel, args);
    },
    listen(windowId, cb) {
      let set = listeners.get(windowId);
      if (!set) listeners.set(windowId, (set = new Set()));
      set.add(cb);
      return () => { set!.delete(cb); };
    },
  };
}

function read(w: object, key: string): unknown { try { return (w as Record<string, unknown>)[key]; } catch { return undefined; } }

/** The channel on the top page, made when it is not there yet (so the app and the page script can start in either order). */
export function getIpcChannel(win?: Window): IpcChannel {
  const w = (win ?? (globalThis as unknown as { window?: Window }).window ?? globalThis) as Window;
  let top: Window = w;
  try { top = w.top ?? w; } catch { top = w; }
  const found = (read(top, IPC_KEY) ?? read(w, IPC_KEY)) as IpcChannel | undefined;
  if (found) return found;
  const made = createIpcChannel();
  try { (top as unknown as Record<string, unknown>)[IPC_KEY] = made; } catch { (w as unknown as Record<string, unknown>)[IPC_KEY] = made; }
  return made;
}
