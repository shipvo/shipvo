import { host } from "./_host.ts";
import { need } from "./_caps.ts";

const URL_SCOPE = /^(https?:\/\/|mailto:|tel:)/i;

/** Open a URL in the simulated browser. Logged only. Needs `opener:allow-open-url`; only http, https, mailto and tel are in the default scope. */
export async function openUrl(url: string | URL, openWith?: string): Promise<void> {
  need("opener:allow-open-url", "plugin:opener|open_url");
  const u = String(url);
  if (!URL_SCOPE.test(u) && !openWith) throw `Not allowed to open url ${u}`;
  await host().shell.openExternal(u);
}

/** Open a file or folder with the simulated default app. Logged only. */
export async function openPath(path: string, _openWith?: string): Promise<void> {
  need("opener:allow-open-path", "plugin:opener|open_path");
  await host().shell.openPath(path);
}

/** Show a file in the simulated file manager. Logged only. */
export async function revealItemInDir(path: string | string[]): Promise<void> {
  need("opener:allow-reveal-item-in-dir", "plugin:opener|reveal_item_in_dir");
  for (const p of Array.isArray(path) ? path : [path]) host().shell.showItemInFolder(p);
}
