// Folder names shared by `path` and `plugin-fs`, resolved through the host's `paths`.
import { host } from "./_host.ts";
import { identifierSync } from "./app.ts";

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

/** Folders Tauri does not have on an OS (path resolver docs): they reject. */
const UNSUPPORTED: Record<string, number[]> = {
  windows: [BaseDirectory.Executable, BaseDirectory.Runtime, BaseDirectory.Font],
  mac: [BaseDirectory.Executable, BaseDirectory.Runtime, BaseDirectory.Template],
  linux: [],
};

/** The bundle identifier, as the app folders use it. */
function identifier(): string {
  return identifierSync();
}

/** The absolute folder for a `BaseDirectory` value on the simulated OS. Throws a string where Tauri has no such folder. */
export function baseDirPath(dir: number): string {
  const h = host();
  const p = h.paths;
  const os = h.os;
  if (UNSUPPORTED[os].includes(dir)) throw `path not available on ${os}: base directory ${String(dir)}`;
  const home = p.get("home");
  const appData = p.get("appData");
  const j = p.join;
  const id = identifier();
  const xdgData = j(home, ".local", "share");
  const roaming = os === "linux" ? j(home, ".config") : appData;
  const config = roaming;
  const data = os === "linux" ? xdgData : appData;
  const local = os === "windows" ? j(home, "AppData", "Local") : data;
  const cache = os === "windows" ? j(home, "AppData", "Local") : os === "mac" ? j(home, "Library", "Caches") : j(home, ".cache");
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
      return j(config, id);
    case BaseDirectory.AppData:
      return j(data, id);
    case BaseDirectory.AppLocalData:
      return j(local, id);
    case BaseDirectory.AppCache:
      return j(cache, id);
    case BaseDirectory.AppLog:
      return os === "mac" ? j(home, "Library", "Logs", id) : os === "windows" ? j(local, id, "logs") : j(xdgData, id, "logs");
    case BaseDirectory.Desktop:
      return p.get("desktop");
    case BaseDirectory.Executable:
      return j(home, ".local", "bin");
    case BaseDirectory.Font:
      return os === "mac" ? j(home, "Library", "Fonts") : j(xdgData, "fonts");
    case BaseDirectory.Home:
      return home;
    case BaseDirectory.Runtime:
      return "/run/user/1000";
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
