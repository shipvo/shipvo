// Turns host window changes into `tauri://*` events on the bus (resize, move, focus, blur, destroyed, theme).
import { host, state } from "./_host.ts";
import { dispatch } from "./_bus.ts";
import { PhysicalPosition, PhysicalSize } from "./dpi.ts";

type Snap = { x: number; y: number; width: number; height: number; focused: boolean };

export function ensureWindowEvents(): void {
  const st = state();
  if (st.windowWatch) return;
  st.windowWatch = true;
  const h = host();
  const snaps = new Map<string, Snap>();
  const snapshot = () => {
    const seen = new Set<string>();
    for (const w of h.windows.list()) {
      seen.add(w.id);
      const now: Snap = { x: w.x, y: w.y, width: w.width, height: w.height, focused: w.focused };
      const before = snaps.get(w.id);
      snaps.set(w.id, now);
      if (!before) continue;
      if (before.width !== now.width || before.height !== now.height) {
        dispatch("tauri://resize", new PhysicalSize(now.width, now.height), w.id);
      }
      if (before.x !== now.x || before.y !== now.y) dispatch("tauri://move", new PhysicalPosition(now.x, now.y), w.id);
      if (before.focused !== now.focused) dispatch(now.focused ? "tauri://focus" : "tauri://blur", now.focused, w.id);
    }
    for (const id of [...snaps.keys()]) {
      if (!seen.has(id)) {
        snaps.delete(id);
        dispatch("tauri://destroyed", null, id);
      }
    }
  };
  snapshot();
  h.on("window", snapshot);
  let theme = h.theme.get();
  h.on("change", () => {
    const next = h.theme.get();
    if (next !== theme) {
      theme = next;
      dispatch("tauri://theme-changed", next, null);
    }
    snapshot();
  });
}
