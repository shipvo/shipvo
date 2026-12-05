import { unsupported } from "./_unsupported.ts";

export type Message = { type: string; data?: string | number[] };

/** The simulator opens no sockets. `connect` rejects with a logged `plugin.unsupported`; mock the calls an app makes. */
export default class WebSocket {
  id = 0;
  static async connect(_url: string, _config?: unknown): Promise<WebSocket> {
    return unsupported("websocket", "connect");
  }
  addListener(_cb: (message: Message) => void): () => void {
    return () => {};
  }
  async send(_message: string | number[] | Message): Promise<void> {
    return unsupported("websocket", "send");
  }
  async disconnect(): Promise<void> {}
}
