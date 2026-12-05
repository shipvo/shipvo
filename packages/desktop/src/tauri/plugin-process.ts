import { logEvent } from "./_host.ts";
import { need } from "./_caps.ts";
import { exitApp } from "./app.ts";

/** Close every window and end the run. Logged as `app.exit`. */
export async function exit(code = 0): Promise<void> {
  need("process:allow-exit", "plugin:process|exit");
  exitApp(code);
}

/** Restart the app: reloads the simulated desktop page. Logged as `app.relaunch`. */
export async function relaunch(): Promise<void> {
  need("process:allow-restart", "plugin:process|restart");
  logEvent("app.relaunch", {});
  const g = globalThis as unknown as { top?: { location?: { reload?: () => void } } | null; location?: { reload?: () => void } };
  try {
    (g.top?.location ?? g.location)?.reload?.();
  } catch {
    // a page that cannot be reloaded keeps running
  }
}
