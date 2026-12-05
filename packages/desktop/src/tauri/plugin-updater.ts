import { logEvent } from "./_host.ts";
import { unsupported } from "./_unsupported.ts";

export type CheckOptions = { headers?: Record<string, string>; timeout?: number; proxy?: string; target?: string; allowDowngrades?: boolean };
export type DownloadEvent =
  | { event: "Started"; data: { contentLength?: number } }
  | { event: "Progress"; data: { chunkLength: number } }
  | { event: "Finished" };

export class Update {
  available = true;
  currentVersion = "";
  version = "";
  date?: string;
  body?: string;
  async download(_onEvent?: (e: DownloadEvent) => void): Promise<void> {
    return unsupported("updater", "Update.download");
  }
  async install(): Promise<void> {
    return unsupported("updater", "Update.install");
  }
  async downloadAndInstall(_onEvent?: (e: DownloadEvent) => void): Promise<void> {
    return unsupported("updater", "Update.downloadAndInstall");
  }
  async close(): Promise<void> {}
}

/** The simulator never finds an update. */
export async function check(_options?: CheckOptions): Promise<Update | null> {
  logEvent("updater.check", { result: null });
  return null;
}
