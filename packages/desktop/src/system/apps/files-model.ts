// The pure side of Files (and what Photos, Camera and Terminal share with it): places, trash, names, sorting, kinds.
// No DOM here, so node can test it over a real host.
import type { DesktopFs, DesktopOS, DesktopPaths } from "../../types.ts";

export type FsHost = { fs: DesktopFs; paths: DesktopPaths; os: DesktopOS };

export type Entry = { name: string; path: string; isDir: boolean; size: number; mtime: number; kind: string; ext: string };
export type SortKey = "name" | "kind" | "size" | "modified";

export const TEXT_EXT = new Set([".txt", ".md", ".markdown", ".json", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".css", ".html", ".htm", ".log", ".csv", ".xml", ".yml", ".yaml", ".toml", ".ini", ".conf", ".cfg", ".sh", ".py", ".rb", ".go", ".rs", ".c", ".h", ".cpp", ".java", ".sql", ".env", ".gitignore", ".svg"]);
export const IMAGE_EXT: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml", ".bmp": "image/bmp" };

export const isImageName = (name: string) => extOf(name) in IMAGE_EXT;
export function extOf(name: string): string { const i = name.lastIndexOf("."); return i <= 0 ? "" : name.slice(i).toLowerCase(); }
export const isTextName = (name: string) => { const e = extOf(name); return TEXT_EXT.has(e) || e === ""; };

export function kindOf(name: string, isDir: boolean): string {
  if (isDir) return "Folder";
  const e = extOf(name);
  if (e in IMAGE_EXT) return "Image";
  if (e === ".md" || e === ".txt" || e === "") return "Text document";
  if (TEXT_EXT.has(e)) return `${e.slice(1).toUpperCase()} file`;
  return e ? `${e.slice(1).toUpperCase()} file` : "File";
}

/** The standard places for the sidebar, following the OS's own folder names. */
export function places(h: FsHost): { id: string; label: string; path: string; glyph: string }[] {
  const p = h.paths; const home = p.get("home");
  const winLike = h.os === "windows";
  return [
    { id: "home", label: winLike ? "Home" : "Home", path: home, glyph: "home" },
    { id: "desktop", label: "Desktop", path: p.get("desktop"), glyph: "desktop" },
    { id: "documents", label: "Documents", path: p.get("documents"), glyph: "doc" },
    { id: "downloads", label: "Downloads", path: p.get("downloads"), glyph: "download" },
    { id: "pictures", label: "Pictures", path: picturesPath(h), glyph: "image" },
  ];
}
export const picturesPath = (h: FsHost) => h.paths.join(h.paths.get("home"), "Pictures");
export const videosPath = (h: FsHost) => h.paths.join(h.paths.get("home"), h.os === "mac" ? "Movies" : "Videos");

/** Where deleted things go. */
export function trashPath(h: FsHost): string {
  const home = h.paths.get("home");
  if (h.os === "windows") return h.paths.join("C:\\", "$Recycle.Bin", "me");
  if (h.os === "mac") return h.paths.join(home, ".Trash");
  return h.paths.join(home, ".local", "share", "Trash", "files");
}
export const trashLabel = (os: DesktopOS) => (os === "windows" ? "Recycle Bin" : "Trash");

export function ensureDir(h: FsHost, dir: string) { try { if (!h.fs.exists(dir)) h.fs.mkdir(dir, { recursive: true }); } catch { /* the caller reports the failure when it uses the folder */ } }

/** "name", else "name (2)", "name (3)"... keeping the extension for files. */
export function uniqueName(h: FsHost, dir: string, name: string, isDir = false): string {
  if (!h.fs.exists(h.paths.join(dir, name))) return name;
  const ext = isDir ? "" : h.paths.extname(name);
  const base = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; i < 10000; i++) { const n = `${base} (${i})${ext}`; if (!h.fs.exists(h.paths.join(dir, n))) return n; }
  return `${base} (${Date.now()})${ext}`;
}

/** Moves a file or folder into the trash. Returns the new path. */
export function moveToTrash(h: FsHost, path: string): string {
  const t = trashPath(h); ensureDir(h, t);
  const st = h.fs.stat(path);
  const name = uniqueName(h, t, h.paths.basename(path), !!st?.isDirectory);
  const to = h.paths.join(t, name);
  h.fs.rename(path, to);
  return to;
}

/** Folder contents with stat info; unreadable entries are skipped. */
export function listDir(h: FsHost, dir: string, showHidden = false): Entry[] {
  const out: Entry[] = [];
  for (const e of h.fs.readdir(dir)) {
    if (!showHidden && e.name.startsWith(".")) continue;
    const path = h.paths.join(dir, e.name);
    const st = h.fs.stat(path);
    out.push({ name: e.name, path, isDir: e.isDirectory, size: st?.size ?? 0, mtime: st?.mtimeMs ?? 0, kind: kindOf(e.name, e.isDirectory), ext: e.isDirectory ? "" : extOf(e.name) });
  }
  return out;
}

export function sortEntries(list: Entry[], key: SortKey, dir: 1 | -1): Entry[] {
  const cmpName = (a: Entry, b: Entry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  const cmp: Record<SortKey, (a: Entry, b: Entry) => number> = {
    name: cmpName,
    kind: (a, b) => a.kind.localeCompare(b.kind) || cmpName(a, b),
    size: (a, b) => a.size - b.size || cmpName(a, b),
    modified: (a, b) => a.mtime - b.mtime || cmpName(a, b),
  };
  return [...list].sort((a, b) => (a.isDir === b.isDir ? cmp[key](a, b) * dir : a.isDir ? -1 : 1));
}

/** The path split into clickable parts: [{label, path}], root first. */
export function crumbs(h: FsHost, path: string): { label: string; path: string }[] {
  const out: { label: string; path: string }[] = [];
  let cur = path; let guard = 0;
  while (guard++ < 64) {
    const parent = h.paths.dirname(cur);
    const base = h.paths.basename(cur);
    if (parent === cur || !base) { out.unshift({ label: h.os === "windows" ? cur.replace(/\\$/, "") || cur : "/", path: cur }); break; }
    out.unshift({ label: base, path: cur });
    cur = parent;
  }
  return out;
}

export const parentOf = (h: FsHost, path: string) => { const p = h.paths.dirname(path); return p === path ? null : p; };

export function mimeOf(name: string): string { return IMAGE_EXT[extOf(name)] ?? "application/octet-stream"; }

/** An image file as a data URL, or null when it cannot be read. */
export function imageDataUrl(h: FsHost, path: string): string | null {
  try {
    const b64 = h.fs.readFile(path, "base64") as string;
    return `data:${mimeOf(path)};base64,${b64}`;
  } catch { return null; }
}

export function imagesIn(h: FsHost, dir: string): Entry[] {
  try { return sortEntries(listDir(h, dir).filter((e) => !e.isDir && isImageName(e.name)), "name", 1); } catch { return []; }
}

/** Decodes a `data:` URL (png) from a canvas into bytes. */
export function dataUrlBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(",") + 1); const s = atob(b64); const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A new folder name: "New folder", "New folder (2)". */
export const newFolderName = (h: FsHost, dir: string) => uniqueName(h, dir, "New folder", true);

/** What a rename may not be: empty, a path, or "." / "..". Returns an error message or null. */
export function checkNewName(name: string): string | null {
  const n = name.trim();
  if (!n) return "A name cannot be empty.";
  if (/[\\/]/.test(n)) return "A name cannot contain a slash.";
  if (n === "." || n === "..") return "That name is not allowed.";
  return null;
}

/** Friendly text for an fs error. */
export function fsMessage(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const map: Record<string, string> = { ENOENT: "That item no longer exists.", EEXIST: "An item with that name already exists.", EISDIR: "That is a folder.", ENOTDIR: "That is not a folder.", ENOTEMPTY: "The folder is not empty.", EPERM: "That is not allowed.", EINVAL: "That name is not valid here." };
  return (code && map[code]) || (e instanceof Error ? e.message : "Something went wrong.");
}
