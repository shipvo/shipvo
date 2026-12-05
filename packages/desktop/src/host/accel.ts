// Accelerators in Electron's spelling: parse them, compare them with key events, and show them the way each OS does.
import type { DesktopOS } from "../types.ts";

/** `inert` is set when the accelerator uses a modifier the OS does not have (Cmd or Option on windows and linux): it never matches. */
export type Accel = { ctrl: boolean; alt: boolean; shift: boolean; meta: boolean; key: string; inert?: boolean; raw?: string };

const NAMED: Record<string, string> = {
  enter: "Enter", return: "Enter", esc: "Escape", escape: "Escape", space: "Space", tab: "Tab", backspace: "Backspace",
  delete: "Delete", del: "Delete", insert: "Insert", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
  home: "Home", end: "End", pageup: "PageUp", pagedown: "PageDown", plus: "+", minus: "-",
  capslock: "CapsLock", numlock: "NumLock", scrolllock: "ScrollLock", printscreen: "PrintScreen",
  num0: "Numpad0", num1: "Numpad1", num2: "Numpad2", num3: "Numpad3", num4: "Numpad4", num5: "Numpad5", num6: "Numpad6", num7: "Numpad7", num8: "Numpad8", num9: "Numpad9",
  numadd: "NumpadAdd", numsub: "NumpadSubtract", nummult: "NumpadMultiply", numdiv: "NumpadDivide", numdec: "NumpadDecimal",
  medianexttrack: "MediaTrackNext", mediaprevioustrack: "MediaTrackPrevious", mediastop: "MediaStop", mediaplaypause: "MediaPlayPause",
  volumeup: "AudioVolumeUp", volumedown: "AudioVolumeDown", volumemute: "AudioVolumeMute",
};

/**
 * Parses `CmdOrCtrl+Shift+S`. `CmdOrCtrl` is Cmd on mac and Ctrl elsewhere. `Cmd`, `Command` and `Option` mean nothing on windows and
 * linux (the accelerator parses but never matches). `Super` and `Meta` are Command on mac and the Windows or Super key elsewhere.
 * Returns null for text that is not an accelerator.
 */
export function parseAccelerator(text: string, os: DesktopOS): Accel | null {
  if (typeof text !== "string" || !text.trim()) return null;
  let s = text.trim(); let key = "";
  if (s.endsWith("++")) { key = "+"; s = s.slice(0, -2); }
  const tokens = s.split("+").map((t) => t.trim()).filter(Boolean);
  const a: Accel = { ctrl: false, alt: false, shift: false, meta: false, key: "", raw: text.trim() };
  for (const tok of tokens) {
    const t = tok.toLowerCase();
    if (t === "cmdorctrl" || t === "commandorcontrol") { if (os === "mac") a.meta = true; else a.ctrl = true; }
    else if (t === "cmd" || t === "command") { if (os === "mac") a.meta = true; else a.inert = true; }
    else if (t === "super" || t === "meta") a.meta = true;
    else if (t === "ctrl" || t === "control") a.ctrl = true;
    else if (t === "option") { if (os === "mac") a.alt = true; else a.inert = true; }
    else if (t === "alt" || t === "altgr") a.alt = true;
    else if (t === "shift") a.shift = true;
    else if (key) return null;
    else if (NAMED[t]) key = NAMED[t];
    else if (/^f([1-9]|1\d|2[0-4])$/.test(t)) key = t.toUpperCase();
    else if (tok.length === 1) key = tok.toUpperCase();
    else return null;
  }
  if (!key) return null;
  a.key = key;
  return a;
}

/** A stable string for comparing accelerators: `Ctrl+Shift+S`. Inert accelerators are prefixed so they never equal a live one. */
export function canonicalAccelerator(a: Accel): string {
  const base = [a.ctrl && "Ctrl", a.alt && "Alt", a.shift && "Shift", a.meta && "Meta", a.key].filter(Boolean).join("+");
  return a.inert ? "inert:" + (a.raw ?? base) : base;
}

/** The key a keyboard event stands for, in the same spelling as `Accel.key`. */
export function eventKey(e: { key?: string; code?: string }): string {
  const code = e.code ?? "";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad(\d|Add|Subtract|Multiply|Divide|Decimal)$/.test(code)) return code;
  const k = e.key ?? "";
  if (k === " ") return "Space";
  if (k === "Esc") return "Escape";
  if (k === "Del") return "Delete";
  if (k.length === 1) return k.toUpperCase();
  return k;
}

export function matchesEvent(a: Accel, e: { key?: string; code?: string; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean; metaKey?: boolean }): boolean {
  if (a.inert) return false;
  return !!e.ctrlKey === a.ctrl && !!e.altKey === a.alt && !!e.shiftKey === a.shift && !!e.metaKey === a.meta && eventKey(e) === a.key;
}

const MAC_KEYS: Record<string, string> = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Enter: "↩", Escape: "Esc", Backspace: "⌫", Delete: "⌦", Tab: "⇥" };
const WIN_KEYS: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Escape: "Esc" };

/** How the menu shows an accelerator: `⌘⇧S` on mac, `Ctrl+Shift+S` on windows and linux. An inert one is shown as written. */
export function formatAccelerator(text: string, os: DesktopOS): string {
  const a = parseAccelerator(text, os);
  if (!a) return text;
  if (a.inert) return text;
  if (os === "mac") return (a.ctrl ? "⌃" : "") + (a.alt ? "⌥" : "") + (a.shift ? "⇧" : "") + (a.meta ? "⌘" : "") + (MAC_KEYS[a.key] ?? a.key);
  const parts = [a.ctrl && "Ctrl", a.alt && "Alt", a.shift && "Shift", a.meta && (os === "windows" ? "Win" : "Super"), WIN_KEYS[a.key] ?? a.key];
  return parts.filter(Boolean).join("+");
}

/** The value for `aria-keyshortcuts`. */
export function ariaShortcut(text: string, os: DesktopOS): string {
  const a = parseAccelerator(text, os);
  if (!a || a.inert) return "";
  return [a.ctrl && "Control", a.alt && "Alt", a.shift && "Shift", a.meta && "Meta", a.key === " " ? "Space" : a.key].filter(Boolean).join("+");
}
