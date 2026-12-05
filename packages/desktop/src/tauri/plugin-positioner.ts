import { host, windowId } from "./_host.ts";
import { _workArea } from "./window.ts";

export const Position = {
  TopLeft: 0, TopRight: 1, BottomLeft: 2, BottomRight: 3, TopCenter: 4, BottomCenter: 5, LeftCenter: 6, RightCenter: 7, Center: 8,
  TrayLeft: 9, TrayBottomLeft: 10, TrayRight: 11, TrayBottomRight: 12, TrayCenter: 13, TrayBottomCenter: 14,
} as const;
export type Position = (typeof Position)[keyof typeof Position];

/** Move the window (default: this one) to a place on the work area. Tray positions use the corner the tray sits in on this skin. */
export async function moveWindow(position: Position, window?: { label: string }): Promise<void> {
  const id = window?.label ?? windowId();
  const w = host().windows.get(id);
  if (!w) throw `window "${id}" not found`;
  const a = _workArea();
  const left = a.x, right = a.x + a.width - w.width, top = a.y, bottom = a.y + a.height - w.height;
  const cx = a.x + Math.round((a.width - w.width) / 2), cy = a.y + Math.round((a.height - w.height) / 2);
  const at: Record<number, [number, number]> = {
    0: [left, top], 1: [right, top], 2: [left, bottom], 3: [right, bottom], 4: [cx, top], 5: [cx, bottom], 6: [left, cy], 7: [right, cy], 8: [cx, cy],
    9: [right, top], 10: [right, bottom], 11: [right, top], 12: [right, bottom], 13: [right, top], 14: [right, bottom],
  };
  const trayAtTop = host().os !== "windows";
  let [x, y] = at[position];
  if (position >= 9) y = trayAtTop && position % 2 === 1 ? top : bottom;
  host().windows.setBounds(id, { x, y });
}

export async function moveWindowConstrained(position: Position, window?: { label: string }): Promise<void> {
  return moveWindow(position, window);
}
