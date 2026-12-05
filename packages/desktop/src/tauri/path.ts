import { host } from "./_host.ts";
import { BaseDirectory, baseDirPath } from "./_dirs.ts";

export { BaseDirectory };

const dir = (d: number) => async (): Promise<string> => baseDirPath(d);

export const appConfigDir = dir(BaseDirectory.AppConfig);
export const appDataDir = dir(BaseDirectory.AppData);
export const appLocalDataDir = dir(BaseDirectory.AppLocalData);
export const appCacheDir = dir(BaseDirectory.AppCache);
export const appLogDir = dir(BaseDirectory.AppLog);
export const audioDir = dir(BaseDirectory.Audio);
export const cacheDir = dir(BaseDirectory.Cache);
export const configDir = dir(BaseDirectory.Config);
export const dataDir = dir(BaseDirectory.Data);
export const desktopDir = dir(BaseDirectory.Desktop);
export const documentDir = dir(BaseDirectory.Document);
export const downloadDir = dir(BaseDirectory.Download);
export const executableDir = dir(BaseDirectory.Executable);
export const fontDir = dir(BaseDirectory.Font);
export const homeDir = dir(BaseDirectory.Home);
export const localDataDir = dir(BaseDirectory.LocalData);
export const pictureDir = dir(BaseDirectory.Picture);
export const publicDir = dir(BaseDirectory.Public);
export const resourceDir = dir(BaseDirectory.Resource);
export const runtimeDir = dir(BaseDirectory.Runtime);
export const templateDir = dir(BaseDirectory.Template);
export const videoDir = dir(BaseDirectory.Video);
export const tempDir = dir(BaseDirectory.Temp);

/** `\` on Windows, `/` elsewhere. */
export function sep(): string {
  return host().os === "windows" ? "\\" : "/";
}

/** `;` on Windows, `:` elsewhere. */
export function delimiter(): string {
  return host().os === "windows" ? ";" : ":";
}

export async function isAbsolute(path: string): Promise<boolean> {
  return host().os === "windows" ? /^([a-zA-Z]:[\\/]|\\\\)/.test(path) : path.startsWith("/");
}

function normalizeSync(path: string): string {
  const win = host().os === "windows";
  const s = win ? "\\" : "/";
  let p = win ? path.replace(/\//g, "\\") : path;
  let prefix = "";
  if (win) {
    const m = /^([a-zA-Z]:)(\\)?/.exec(p);
    if (m) {
      prefix = m[1] + (m[2] ?? "");
      p = p.slice(m[0].length);
    }
  } else if (p.startsWith("/")) {
    prefix = "/";
    p = p.slice(1);
  }
  const out: string[] = [];
  for (const part of p.split(s)) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else if (!prefix) out.push("..");
    } else out.push(part);
  }
  return prefix + out.join(s) || (prefix ? prefix : ".");
}

export async function normalize(path: string): Promise<string> {
  return normalizeSync(path);
}

export async function join(...paths: string[]): Promise<string> {
  return normalizeSync(host().paths.join(...paths));
}

export async function resolve(...paths: string[]): Promise<string> {
  let acc = "";
  for (let i = paths.length - 1; i >= 0; i--) {
    acc = acc ? host().paths.join(paths[i], acc) : paths[i];
    if (await isAbsolute(acc)) return normalizeSync(acc);
  }
  return normalizeSync(host().paths.join(baseDirPath(BaseDirectory.Home), acc));
}

export async function dirname(path: string): Promise<string> {
  return host().paths.dirname(path);
}

export async function extname(path: string): Promise<string> {
  const e = host().paths.extname(path);
  return e.startsWith(".") ? e.slice(1) : e;
}

export async function basename(path: string, ext?: string): Promise<string> {
  const b = host().paths.basename(path);
  return ext && b.endsWith(ext) && b !== ext ? b.slice(0, -ext.length) : b;
}

export async function resolveResource(resourcePath: string): Promise<string> {
  return host().paths.join(baseDirPath(BaseDirectory.Resource), resourcePath);
}
