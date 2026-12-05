import { host, windowId } from "./_host.ts";
import { BaseDirectory, baseDirPath } from "./_dirs.ts";

export const StateFlags = { SIZE: 1, POSITION: 2, MAXIMIZED: 4, VISIBLE: 8, DECORATIONS: 16, FULLSCREEN: 32, ALL: 63 } as const;
type Saved = Record<string, { x: number; y: number; width: number; height: number; maximized: boolean }>;

export async function filename(): Promise<string> {
  return ".window-state.json";
}
function file(): string {
  return host().paths.join(baseDirPath(BaseDirectory.AppConfig), ".window-state.json");
}
function read(): Saved {
  const fs = host().fs;
  if (!fs.exists(file())) return {};
  const raw = fs.readFile(file(), "utf8");
  try {
    return JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
  } catch {
    return {};
  }
}

/** Save every window's size, position and maximized state to the app config folder. */
export async function saveWindowState(_flags: number = StateFlags.ALL): Promise<void> {
  const h = host();
  const out: Saved = {};
  for (const w of h.windows.list()) out[w.id] = { x: w.x, y: w.y, width: w.width, height: w.height, maximized: w.maximized };
  h.fs.mkdir(h.paths.dirname(file()), { recursive: true });
  h.fs.writeFile(file(), JSON.stringify(out));
}

export async function restoreState(label: string, flags: number = StateFlags.ALL): Promise<void> {
  const s = read()[label];
  const h = host();
  if (!s || !h.windows.get(label)) return;
  const b: Partial<typeof s> = {};
  if (flags & StateFlags.SIZE) Object.assign(b, { width: s.width, height: s.height });
  if (flags & StateFlags.POSITION) Object.assign(b, { x: s.x, y: s.y });
  h.windows.setBounds(label, b);
  if (flags & StateFlags.MAXIMIZED && s.maximized) h.windows.maximize(label);
}

export async function restoreStateCurrent(flags: number = StateFlags.ALL): Promise<void> {
  return restoreState(windowId(), flags);
}
