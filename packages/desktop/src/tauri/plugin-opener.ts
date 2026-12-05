import { host } from "./_host.ts";

/** Open a URL in the simulated browser. Logged only. */
export async function openUrl(url: string | URL, _openWith?: string): Promise<void> {
  await host().shell.openExternal(String(url));
}

/** Open a file or folder with the simulated default app. Logged only. */
export async function openPath(path: string, _openWith?: string): Promise<void> {
  await host().shell.openPath(path);
}

/** Show a file in the simulated file manager. Logged only. */
export async function revealItemInDir(path: string | string[]): Promise<void> {
  for (const p of Array.isArray(path) ? path : [path]) host().shell.showItemInFolder(p);
}
