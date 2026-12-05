import { host, windowId } from "./_host.ts";
import { Window } from "./window.ts";
import type { WindowOptions } from "./window.ts";

export type WebviewOptions = WindowOptions;

/** A window with its web content. In the simulator every window is both. */
export class WebviewWindow extends Window {
  protected targetKind: "Window" | "WebviewWindow" = "WebviewWindow";
  constructor(label: string, options: WebviewOptions = {}) {
    super(label, options);
  }
  static getByLabel(label: string): Promise<WebviewWindow | null> {
    return Promise.resolve(host().windows.get(label) ? new WebviewWindow(label, { skip: true }) : null);
  }
  static getCurrent(): WebviewWindow {
    return new WebviewWindow(windowId(), { skip: true });
  }
  static async getAll(): Promise<WebviewWindow[]> {
    return host().windows.list().map((w) => new WebviewWindow(w.id, { skip: true }));
  }
  async setZoom(_scale: number): Promise<void> {}
  async clearAllBrowsingData(): Promise<void> {}
  async reparent(_parent: string | Window): Promise<void> {}
}

export function getCurrentWebviewWindow(): WebviewWindow {
  return WebviewWindow.getCurrent();
}
export function getAllWebviewWindows(): Promise<WebviewWindow[]> {
  return WebviewWindow.getAll();
}
