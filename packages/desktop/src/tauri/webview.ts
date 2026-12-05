import { WebviewWindow } from "./webviewWindow.ts";

export class Webview extends WebviewWindow {}

export function getCurrentWebview(): Webview {
  return new Webview(WebviewWindow.getCurrent().label, { skip: true });
}
export async function getAllWebviews(): Promise<Webview[]> {
  return (await WebviewWindow.getAll()).map((w) => new Webview(w.label, { skip: true }));
}
