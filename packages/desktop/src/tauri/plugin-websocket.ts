import { unsupported } from "./_unsupported.ts";

export type Message = { type: string; data?: string | number[] };

/**
 * The simulator opens no sockets. `connect` and `send` call the mocks `websocket:connect` and `websocket:send`
 * (see `registerCommands`); without one they reject and log `plugin.unsupported`.
 */
export default class WebSocket {
  id = 0;
  #listeners = new Set<(message: Message) => void>();
  static async connect(url: string, config?: unknown): Promise<WebSocket> {
    await unsupported("websocket", "connect", { url, config });
    return new WebSocket();
  }
  addListener(cb: (message: Message) => void): () => void {
    this.#listeners.add(cb);
    return () => void this.#listeners.delete(cb);
  }
  async send(message: string | number[] | Message): Promise<void> {
    await unsupported("websocket", "send", { message });
  }
  async disconnect(): Promise<void> {}
}
