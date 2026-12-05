// Path helpers that follow the simulated OS (backslashes and drive letters on windows, slashes elsewhere).
// No Node imports: this runs in the browser.
import type { DesktopOS, DesktopPaths, PathName } from "../types.ts";

export type PathApi = {
  sep: string;
  normalize(p: string): string;
  join(...parts: string[]): string;
  resolve(base: string, p: string): string;
  isAbsolute(p: string): boolean;
  basename(p: string, ext?: string): string;
  dirname(p: string): string;
  extname(p: string): string;
  /** Splits an absolute path into its root and folder names. Windows roots are drives such as `C:\`. */
  parse(p: string): { root: string; segs: string[] };
};

export function createPathApi(os: DesktopOS): PathApi {
  const win = os === "windows";
  const sep = win ? "\\" : "/";

  function parse(p: string): { root: string; segs: string[] } {
    let s = win ? p.replace(/\//g, "\\") : p;
    let root = "";
    if (win) {
      const m = /^([A-Za-z]):(\\|$)/.exec(s) ?? /^([A-Za-z]):/.exec(s);
      if (m) { root = m[1].toUpperCase() + ":\\"; s = s.slice(m[0].length); }
      else if (s.startsWith("\\")) { root = "\\"; s = s.slice(1); }
    } else if (s.startsWith("/")) { root = "/"; s = s.slice(1); }
    const segs: string[] = [];
    for (const part of s.split(sep)) {
      if (!part || part === ".") continue;
      if (part === "..") { if (segs.length && segs[segs.length - 1] !== "..") segs.pop(); else if (!root) segs.push(".."); continue; }
      segs.push(part);
    }
    return { root, segs };
  }
  const format = (root: string, segs: string[]) => { const body = segs.join(sep); return root ? root + body : body || "."; };
  const normalize = (p: string) => { const { root, segs } = parse(p); return format(root, segs); };
  const isAbsolute = (p: string) => parse(p).root !== "";
  const join = (...parts: string[]) => { const kept = parts.filter((x) => x !== ""); return kept.length ? normalize(kept.join(sep)) : "."; };
  const resolve = (base: string, p: string) => (isAbsolute(p) ? normalize(p) : normalize(base + sep + p));
  const basename = (p: string, ext?: string) => {
    const { segs } = parse(p); const last = segs[segs.length - 1] ?? "";
    return ext && last !== ext && last.endsWith(ext) ? last.slice(0, -ext.length) : last;
  };
  const dirname = (p: string) => { const { root, segs } = parse(p); if (!segs.length) return root || "."; segs.pop(); return segs.length || root ? format(root, segs) : "."; };
  const extname = (p: string) => { const b = basename(p); const i = b.lastIndexOf("."); return i <= 0 || b === ".." ? "" : b.slice(i); };
  return { sep, normalize, join, resolve, isAbsolute, basename, dirname, extname, parse };
}

/** A file-name-safe version of an app name, for folders such as `AppData\Roaming\<name>`. */
export function safeName(app: string): string {
  const s = app.replace(/[\\/:*?"<>|]/g, "").trim();
  return s || "App";
}

export type Layout = Record<PathName, string> & { pictures: string; music: string; videos: string };

/** The standard folders for each OS. The simulated user is called `me`. */
export function layoutFor(os: DesktopOS, app: string): Layout {
  const name = safeName(app);
  if (os === "windows") {
    const home = "C:\\Users\\me";
    return {
      home, desktop: home + "\\Desktop", documents: home + "\\Documents", downloads: home + "\\Downloads",
      pictures: home + "\\Pictures", music: home + "\\Music", videos: home + "\\Videos",
      appData: home + "\\AppData\\Roaming", userData: home + "\\AppData\\Roaming\\" + name,
      temp: home + "\\AppData\\Local\\Temp", exe: `C:\\Program Files\\${name}\\${name}.exe`,
    };
  }
  if (os === "mac") {
    const home = "/Users/me";
    return {
      home, desktop: home + "/Desktop", documents: home + "/Documents", downloads: home + "/Downloads",
      pictures: home + "/Pictures", music: home + "/Music", videos: home + "/Movies",
      appData: home + "/Library/Application Support", userData: home + "/Library/Application Support/" + name,
      temp: "/tmp", exe: `/Applications/${name}.app/Contents/MacOS/${name}`,
    };
  }
  const home = "/home/me";
  const lower = name.toLowerCase().replace(/\s+/g, "-");
  return {
    home, desktop: home + "/Desktop", documents: home + "/Documents", downloads: home + "/Downloads",
    pictures: home + "/Pictures", music: home + "/Music", videos: home + "/Videos",
    appData: home + "/.config", userData: home + "/.config/" + name,
    temp: "/tmp", exe: `/opt/${lower}/${lower}`,
  };
}

/** The `paths` object. It reads the OS each time, so it follows `set({ os })`. */
export function createPaths(getOs: () => DesktopOS, app: string): DesktopPaths {
  return {
    get(name: PathName) { const v = (layoutFor(getOs(), app) as Record<string, string>)[name]; if (v === undefined) throw new Error(`Unknown path name "${name}"`); return v; },
    get sep() { return createPathApi(getOs()).sep; },
    join: (...parts: string[]) => createPathApi(getOs()).join(...parts),
    basename: (p: string, ext?: string) => createPathApi(getOs()).basename(p, ext),
    dirname: (p: string) => createPathApi(getOs()).dirname(p),
    extname: (p: string) => createPathApi(getOs()).extname(p),
  };
}
