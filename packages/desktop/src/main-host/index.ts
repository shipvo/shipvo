// The Electron main host. `startMainHost` runs an app's Electron main file in a child Node process, with `electron`
// resolved to the main stand-in (`../electron/main.ts`), the simulated OS reported by `process.platform` in the app's
// own files, and file writes confined to `<projectDir>/.shipvo/userData`. The child joins the run command's relay as role
// `main`. `mainPageScript()` is the other half, for the frame page. Message shapes: protocol.ts.
// Node side only. This file imports nothing but Node modules and the page script, so a loader can run it on its own.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGE_SCRIPT } from "./page-script.mjs";
import type { DesktopOS } from "../types.ts";

export type MainHostOptions = {
  /** The Electron main file (absolute, or relative to `projectDir`). */
  main: string;
  projectDir: string;
  /** The run server's port. The child connects to `ws://127.0.0.1:<port>/__shipvo/main?role=main&token=<token>`. */
  port: number;
  token: string;
  os: DesktopOS;
  /** Where the child's output goes, one line at a time, prefixed with `[main]`. Default: this process's stdout and stderr. */
  onOutput?: (line: string, stream: "stdout" | "stderr") => void;
};
export type MainHost = {
  readonly pid: number | undefined;
  /** What `app.getPath("userData")` returns, the only folder the app may write in. */
  readonly userData: string;
  stop(): Promise<void>;
  /** `cb` runs once, when the child has exited (at once if it already has). */
  onExit(cb: (code: number | null, signal: string | null) => void): void;
};

export function startMainHost(opts: MainHostOptions): MainHost {
  const projectDir = path.resolve(opts.projectDir);
  const main = path.resolve(projectDir, opts.main);
  if (!fs.existsSync(main)) throw new Error(`Electron main file not found: ${main}`);
  const userData = path.join(projectDir, ".shipvo", "userData");
  fs.mkdirSync(userData, { recursive: true });

  const entry = fileURLToPath(new URL("./child-entry.mjs", import.meta.url));
  const args = [...(process.features.typescript ? [] : ["--experimental-strip-types"]), "--disable-warning=ExperimentalWarning", entry];
  const settings = JSON.stringify({ main, projectDir, userData, port: opts.port, token: opts.token, os: opts.os });
  const child = spawn(process.execPath, args, {
    cwd: projectDir,
    env: { ...process.env, SHIPVO_DESKTOP: "1", SHIPVO_MAIN_HOST: settings },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const emit = opts.onOutput ?? ((line: string, stream: "stdout" | "stderr") => { (stream === "stderr" ? process.stderr : process.stdout).write(`[main] ${line}\n`); });
  for (const stream of ["stdout", "stderr"] as const) {
    let rest = "";
    child[stream].setEncoding("utf8");
    child[stream].on("data", (chunk: string) => {
      rest += chunk;
      let nl: number;
      while ((nl = rest.indexOf("\n")) >= 0) { emit(rest.slice(0, nl).replace(/\r$/, ""), stream); rest = rest.slice(nl + 1); }
    });
    child[stream].on("end", () => { if (rest) emit(rest, stream); rest = ""; });
  }

  let exited = false;
  let exitInfo: [number | null, string | null] = [null, null];
  const callbacks: Array<(code: number | null, signal: string | null) => void> = [];
  child.on("exit", (code, signal) => {
    exited = true; exitInfo = [code, signal];
    for (const cb of callbacks.splice(0)) cb(code, signal);
  });
  child.on("error", (err) => { emit(`could not start the main process: ${err.message}`, "stderr"); });

  return {
    pid: child.pid,
    userData,
    onExit(cb) { if (exited) cb(...exitInfo); else callbacks.push(cb); },
    stop() {
      if (exited) return Promise.resolve();
      return new Promise<void>((resolve) => {
        child.once("exit", () => resolve());
        child.kill();
        setTimeout(() => { if (!exited) child.kill("SIGKILL"); }, 3000).unref();
      });
    },
  };
}

/**
 * The page-side half, as a script for the frame page to include after it has made the desktop host. It connects to
 * `/__shipvo/main` as role `page`, makes and updates windows when the main process asks, answers dialog, menu, tray,
 * notification, clipboard and shell requests with the simulated desktop, and carries IPC both ways.
 * `opts` sets `url` (the whole WebSocket address), `token` and `appUrl` (default `/app/`) when the page cannot work them out.
 * With `expectMain: true` (the run command is starting a main process), `ipcRenderer` calls made before the main process
 * is up wait for it, up to `waitMs` (default 15000), instead of failing.
 */
export function mainPageScript(opts?: { url?: string; token?: string; appUrl?: string; expectMain?: boolean; waitMs?: number }): string {
  const pre = opts ? `globalThis.__SHIPVO_DESKTOP_MAIN__=${JSON.stringify(opts)};` : "";
  return (pre + PAGE_SCRIPT).replace(/<\/script/gi, "<\\/script");
}
