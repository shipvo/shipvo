// Folder names shared by `path` and `plugin-fs`, resolved through the host's `paths`.
import { host } from "./_host.ts";

export const BaseDirectory = {
  Audio: 1,
  Cache: 2,
  Config: 3,
  Data: 4,
  LocalData: 5,
  Document: 6,
  Download: 7,
  Picture: 8,
  Public: 9,
  Video: 10,
  Resource: 11,
  Temp: 12,
  AppConfig: 13,
  AppData: 14,
  AppLocalData: 15,
  AppCache: 16,
  AppLog: 17,
  Desktop: 18,
  Executable: 19,
  Font: 20,
  Home: 21,
  Runtime: 22,
  Template: 23,
} as const;
export type BaseDirectory = (typeof BaseDirectory)[keyof typeof BaseDirectory];

/** The absolute folder for a `BaseDirectory` value on the simulated OS. */
export function baseDirPath(dir: number): string {
  const h = host();
  const p = h.paths;
  const os = h.os;
  const home = p.get("home");
  const appData = p.get("appData");
  const userData = p.get("userData");
  const j = p.join;
  const name = p.basename(userData);
  const config = os === "linux" ? j(home, ".config") : appData;
  const data = os === "linux" ? j(home, ".local", "share") : appData;
  const local = os === "windows" ? j(home, "AppData", "Local") : data;
  const cache = os === "windows" ? j(home, "AppData", "Local", "cache") : os === "mac" ? j(home, "Library", "Caches") : j(home, ".cache");
  switch (dir) {
    case BaseDirectory.Audio:
      return j(home, "Music");
    case BaseDirectory.Cache:
      return cache;
    case BaseDirectory.Config:
      return config;
    case BaseDirectory.Data:
      return data;
    case BaseDirectory.LocalData:
      return local;
    case BaseDirectory.Document:
      return p.get("documents");
    case BaseDirectory.Download:
      return p.get("downloads");
    case BaseDirectory.Picture:
      return j(home, "Pictures");
    case BaseDirectory.Public:
      return os === "windows" ? j(p.dirname(home), "Public") : j(home, "Public");
    case BaseDirectory.Video:
      return j(home, os === "mac" ? "Movies" : "Videos");
    case BaseDirectory.Resource:
      return j(p.dirname(p.get("exe")), "resources");
    case BaseDirectory.Temp:
      return p.get("temp");
    case BaseDirectory.AppConfig:
      return j(config, name);
    case BaseDirectory.AppData:
      return userData;
    case BaseDirectory.AppLocalData:
      return os === "windows" ? j(local, name) : userData;
    case BaseDirectory.AppCache:
      return j(cache, name);
    case BaseDirectory.AppLog:
      return os === "mac" ? j(home, "Library", "Logs", name) : j(local, name, "logs");
    case BaseDirectory.Desktop:
      return p.get("desktop");
    case BaseDirectory.Executable:
      return p.dirname(p.get("exe"));
    case BaseDirectory.Font:
      return os === "windows" ? j(home, "AppData", "Local", "Microsoft", "Windows", "Fonts") : os === "mac" ? j(home, "Library", "Fonts") : j(home, ".local", "share", "fonts");
    case BaseDirectory.Home:
      return home;
    case BaseDirectory.Runtime:
      return os === "linux" ? "/run/user/1000" : p.get("temp");
    case BaseDirectory.Template:
      return j(home, "Templates");
    default:
      throw new Error(`Unknown base directory ${String(dir)}`);
  }
}

/** Join a path onto a base directory when one is given; otherwise return the path as it is. */
export function withBase(path: string, baseDir?: number): string {
  if (baseDir === undefined || baseDir === null) return path;
  return host().paths.join(baseDirPath(baseDir), path);
}
