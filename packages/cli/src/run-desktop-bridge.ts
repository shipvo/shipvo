// The page script of `shipvo run windows|mac|linux`. The frame page serves it at `/__shipvo/bridge.js`. It connects to the
// agent channel as role `screen` and answers the desktop messages: `screen`, `click`, `type`, `key`, `scroll`, `drag`,
// `menu`, `window`, `set_desktop`, `desktop_log`, `desktop_reset` (`tap`, `back` and `tree` are aliases).
// The phone bridge (run-bridge.ts) is not changed. The pure parts here (key combos, message routing, the accessibility
// tree) are plain functions that the page script embeds with `String(fn)`, so the tests run the very same code.
// Rules for those functions: no references to anything outside their own body, no nested helpers named by the compiler.

export type DesktopOS = "windows" | "mac" | "linux";

export type KeyCombo = { key: string; code: string; keyCode: number; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean };

/**
 * Parses an Electron-style combo (`CmdOrCtrl+Shift+S`, `Escape`, `Alt+F4`, `Ctrl++`) for one OS.
 * `CmdOrCtrl` is Cmd on mac and Ctrl elsewhere. Throws a plain message for anything it cannot read.
 */
export function parseKeyCombo(keys: string, os: DesktopOS): KeyCombo {
  const text = String(keys ?? "").trim();
  if (!text) throw new Error('key needs a combo such as "CmdOrCtrl+S" or "Escape".');
  // "Ctrl++" means Ctrl and the plus key.
  const parts = text.endsWith("++") || text === "+" ? [...text.slice(0, -1).split("+").filter(Boolean), "+"] : text.split("+").map((p) => p.trim());
  const out: KeyCombo = { key: "", code: "", keyCode: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
  const named: Record<string, [string, string, number]> = {
    esc: ["Escape", "Escape", 27], escape: ["Escape", "Escape", 27], enter: ["Enter", "Enter", 13], return: ["Enter", "Enter", 13],
    space: [" ", "Space", 32], tab: ["Tab", "Tab", 9], backspace: ["Backspace", "Backspace", 8], delete: ["Delete", "Delete", 46], del: ["Delete", "Delete", 46],
    insert: ["Insert", "Insert", 45], up: ["ArrowUp", "ArrowUp", 38], down: ["ArrowDown", "ArrowDown", 40], left: ["ArrowLeft", "ArrowLeft", 37], right: ["ArrowRight", "ArrowRight", 39],
    arrowup: ["ArrowUp", "ArrowUp", 38], arrowdown: ["ArrowDown", "ArrowDown", 40], arrowleft: ["ArrowLeft", "ArrowLeft", 37], arrowright: ["ArrowRight", "ArrowRight", 39],
    home: ["Home", "Home", 36], end: ["End", "End", 35], pageup: ["PageUp", "PageUp", 33], pagedown: ["PageDown", "PageDown", 34],
    plus: ["+", "Equal", 187], minus: ["-", "Minus", 189],
  };
  let seen = false;
  for (const raw of parts) {
    const p = raw.toLowerCase();
    if (p === "cmdorctrl" || p === "commandorcontrol") { if (os === "mac") out.metaKey = true; else out.ctrlKey = true; }
    else if (p === "cmd" || p === "command" || p === "super" || p === "meta") out.metaKey = true;
    else if (p === "ctrl" || p === "control") out.ctrlKey = true;
    else if (p === "alt" || p === "option") out.altKey = true;
    else if (p === "shift") out.shiftKey = true;
    else {
      if (seen) throw new Error(`"${keys}" has two keys (${out.key} and ${raw}). A combo has modifiers and one key.`);
      seen = true;
      const n = named[p];
      if (n) { out.key = n[0]; out.code = n[1]; out.keyCode = n[2]; }
      else if (/^f([1-9]|1\d|2[0-4])$/.test(p)) { const k = Number(p.slice(1)); out.key = "F" + k; out.code = "F" + k; out.keyCode = 111 + k; }
      else if (raw.length === 1) {
        const c = raw;
        if (/[a-z]/i.test(c)) { out.key = out.shiftKey ? c.toUpperCase() : c.toLowerCase(); out.code = "Key" + c.toUpperCase(); out.keyCode = c.toUpperCase().charCodeAt(0); }
        else if (/[0-9]/.test(c)) { out.key = c; out.code = "Digit" + c; out.keyCode = c.charCodeAt(0); }
        else { out.key = c; out.code = "Unidentified"; out.keyCode = c.charCodeAt(0); }
      } else throw new Error(`Unknown key "${raw}" in "${keys}". Use a letter, a digit, F1 to F24, or a name such as Escape, Enter, Tab, Space, Up.`);
    }
  }
  if (!seen) throw new Error(`"${keys}" has only modifiers. Add a key, for example "${keys}+S".`);
  return out;
}

export type DesktopRequest = { id: number; type: string; [key: string]: unknown };
export type RoutedRequest = { action: "screen" | "play" | "click" | "type" | "key" | "scroll" | "drag" | "menu" | "window" | "set_desktop" | "desktop_log" | "desktop_reset"; [key: string]: unknown };

/**
 * Turns a driver message into one of the desktop actions, with its arguments checked.
 * `tap` is `click`, `back` is `key Escape`, `tree` is `screen`. Throws an error with a `code` for anything else.
 */
export function routeMessage(m: Record<string, unknown>): RoutedRequest {
  const bad = (code: string, msg: string) => Object.assign(new Error(msg), { code });
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const type = String(m.type ?? "");
  switch (type) {
    case "screen": case "tree": return m.image === true ? { action: "screen", image: true } : { action: "screen" };
    case "play": return (validatePlay as any)(m);
    case "tap": case "click": {
      const ref = str(m.ref);
      if (!ref) throw bad("bad_request", `${type} needs a ref from the screen.`);
      const button = m.button === undefined ? "left" : m.button;
      if (button !== "left" && button !== "right") throw bad("bad_request", 'button is "left" or "right".');
      const count = m.count === undefined ? 1 : m.count;
      if (count !== 1 && count !== 2) throw bad("bad_request", "count is 1 or 2.");
      return { action: "click", ref, button, count };
    }
    case "type": {
      const ref = str(m.ref);
      if (!ref) throw bad("bad_request", "type needs a ref of a text field.");
      if (typeof m.text !== "string") throw bad("bad_request", "type needs text.");
      return { action: "type", ref, text: m.text, submit: m.submit === true || m.enter === true };
    }
    case "back": return { action: "key", keys: "Escape" };
    case "key": {
      const keys = str(m.keys) ?? str(m.key);
      if (!keys) throw bad("bad_request", 'key needs keys such as "CmdOrCtrl+S".');
      return { action: "key", keys };
    }
    case "scroll": {
      const direction = String(m.direction ?? "");
      if (!/^(up|down|left|right)$/.test(direction)) throw bad("bad_direction", "scroll needs a direction: up, down, left or right.");
      return { action: "scroll", direction, ref: str(m.ref) };
    }
    case "drag": {
      const end = (v: unknown, name: string) => {
        if (typeof v === "string" && v) return v;
        const p = v as { x?: unknown; y?: unknown } | null;
        if (p && typeof p === "object" && typeof p.x === "number" && typeof p.y === "number") return { x: p.x, y: p.y };
        throw bad("bad_request", `drag needs ${name} as a ref or a point {x, y}.`);
      };
      return { action: "drag", from: end(m.from, "from"), to: end(m.to, "to") };
    }
    case "menu": {
      const path = m.path;
      if (!Array.isArray(path) || !path.length || !path.every((p) => typeof p === "string" && p)) throw bad("bad_request", 'menu needs path: a list of labels such as ["File","Save"].');
      return { action: "menu", path };
    }
    case "window": {
      const action = String(m.action ?? "");
      if (!/^(focus|close|minimize|maximize|restore|move|resize)$/.test(action)) throw bad("bad_request", "window needs action: focus, close, minimize, maximize, restore, move or resize.");
      // `id` is the request id that pairs the reply (a number), so the window's id travels as `window_id`. It defaults to the main window.
      const id = str(m.window_id) ?? str(m.windowId) ?? str(m.window) ?? "main";
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
      if (action === "move" && (num(m.x) === undefined || num(m.y) === undefined)) throw bad("bad_request", "move needs x and y.");
      if (action === "resize" && (num(m.width) === undefined || num(m.height) === undefined)) throw bad("bad_request", "resize needs width and height.");
      return { action: "window", op: action, id, x: num(m.x), y: num(m.y), width: num(m.width), height: num(m.height) };
    }
    case "set_desktop": {
      if (m.os !== undefined && m.os !== "windows" && m.os !== "mac" && m.os !== "linux") throw bad("bad_request", 'os is "windows", "mac" or "linux".');
      if (m.dark !== undefined && typeof m.dark !== "boolean") throw bad("bad_request", "dark is true or false.");
      if (m.clipboard !== undefined && typeof m.clipboard !== "string") throw bad("bad_request", "clipboard is text.");
      if (m.files !== undefined && (typeof m.files !== "object" || m.files === null || Array.isArray(m.files) || !Object.values(m.files as object).every((v) => typeof v === "string"))) throw bad("bad_request", "files maps a path to the text of the file.");
      if (m.answer_dialog !== undefined && (typeof m.answer_dialog !== "object" || m.answer_dialog === null)) throw bad("bad_request", "answer_dialog is an object such as { response: 0 } or { paths: [...] }.");
      return { action: "set_desktop", os: m.os, dark: m.dark, files: m.files, clipboard: m.clipboard, answer_dialog: m.answer_dialog };
    }
    case "desktop_log": return { action: "desktop_log", kind: str(m.kind), limit: typeof m.limit === "number" ? m.limit : undefined, clear: m.clear === true };
    case "desktop_reset": return { action: "desktop_reset" };
    default: throw bad("unknown_request", "unknown request: " + type);
  }
}

export type GameKey = { key: string; code: string; keyCode: number; location: number };

/** A key a game reads, by name: a letter, a digit, an arrow, Space, Enter, Escape, Tab, Backspace, Shift, Control, Alt or F1 to F12. Modifiers are keys here (a game holds Shift for nitro). */
export function gameKey(name: string): GameKey {
  const t = String(name ?? "").trim();
  const p = t.toLowerCase();
  const named: Record<string, [string, string, number, number]> = {
    shift: ["Shift", "ShiftLeft", 16, 1], control: ["Control", "ControlLeft", 17, 1], ctrl: ["Control", "ControlLeft", 17, 1], alt: ["Alt", "AltLeft", 18, 1],
    space: [" ", "Space", 32, 0], enter: ["Enter", "Enter", 13, 0], escape: ["Escape", "Escape", 27, 0], esc: ["Escape", "Escape", 27, 0], tab: ["Tab", "Tab", 9, 0], backspace: ["Backspace", "Backspace", 8, 0],
    arrowup: ["ArrowUp", "ArrowUp", 38, 0], up: ["ArrowUp", "ArrowUp", 38, 0], arrowdown: ["ArrowDown", "ArrowDown", 40, 0], down: ["ArrowDown", "ArrowDown", 40, 0],
    arrowleft: ["ArrowLeft", "ArrowLeft", 37, 0], left: ["ArrowLeft", "ArrowLeft", 37, 0], arrowright: ["ArrowRight", "ArrowRight", 39, 0], right: ["ArrowRight", "ArrowRight", 39, 0],
  };
  const n = named[p];
  if (n) return { key: n[0], code: n[1], keyCode: n[2], location: n[3] };
  if (/^[a-z]$/i.test(t)) return { key: t.toLowerCase(), code: "Key" + t.toUpperCase(), keyCode: t.toUpperCase().charCodeAt(0), location: 0 };
  if (/^[0-9]$/.test(t)) return { key: t, code: "Digit" + t, keyCode: 48 + Number(t), location: 0 };
  if (/^f([1-9]|1[0-2])$/i.test(t)) { const f = Number(t.slice(1)); return { key: "F" + f, code: "F" + f, keyCode: 111 + f, location: 0 }; }
  throw new Error(`"${t}" is not a key name. Use a letter, a digit, Space, Enter, Escape, Tab, Backspace, Shift, Control, Alt, F1 to F12, or ArrowUp, ArrowDown, ArrowLeft, ArrowRight.`);
}

export type PlayRequest = {
  action: "play";
  actions: Record<string, string[]>;
  observe: Record<string, string>;
  rules: { when: string; probs: Record<string, number> }[];
  probs: Record<string, number>;
  duration_ms: number; tick_ms: number; frames: number; seed: number;
};

/**
 * Checks a play policy the way a schema checks a model's structured output: every problem is listed
 * with its path, nothing runs until the whole policy is valid, and probabilities are normalised.
 * The policy: `actions` (name to the keys held while it is chosen), `probs` (the default distribution
 * over actions), `rules` (first `when` that is true gives the distribution), `observe` (named
 * expressions read from the app every tick, usable in `when`), and the run's timing.
 */
export function validatePlay(m: Record<string, unknown>): PlayRequest {
  const errs: string[] = [];
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const NAME = /^[A-Za-z_][\w-]{0,23}$/;
  const actions: Record<string, string[]> = {};
  if (!isObj(m.actions)) errs.push('actions: an object of action name to the keys held, e.g. {"throttle":["w"],"left":["w","a"],"coast":[]}');
  else {
    const names = Object.keys(m.actions);
    if (!names.length || names.length > 10) errs.push("actions: 1 to 10 actions");
    for (const n of names) {
      const v = (m.actions as Record<string, unknown>)[n];
      if (!NAME.test(n)) errs.push(`actions.${n}: a name is letters, digits, _ or -, up to 24 characters`);
      if (!Array.isArray(v) || v.length > 4 || !v.every((k) => typeof k === "string" && k.length > 0 && k.length <= 20)) { errs.push(`actions.${n}: a list of up to 4 key names, e.g. ["w"], ["ArrowLeft","Shift"], or [] for no key`); continue; }
      for (const k of v) { try { gameKey(k as string); } catch (e) { errs.push(`actions.${n}: ${(e as Error).message}`); } }
      actions[n] = (v as string[]).slice();
    }
  }
  const dist = (v: unknown, path: string): Record<string, number> => {
    if (!isObj(v) || !Object.keys(v).length) { errs.push(`${path}: an object of action name to probability, e.g. {"throttle":0.8,"coast":0.2}`); return {}; }
    const out: Record<string, number> = {}; let sum = 0;
    for (const [k, p] of Object.entries(v)) {
      if (!Object.prototype.hasOwnProperty.call(actions, k)) errs.push(`${path}.${k}: not one of the actions (${Object.keys(actions).join(", ") || "none declared"})`);
      else if (typeof p !== "number" || !Number.isFinite(p) || p < 0) errs.push(`${path}.${k}: a number, 0 or more`);
      else { out[k] = p; sum += p; }
    }
    if (Object.keys(out).length && sum <= 0) errs.push(`${path}: the probabilities add up to 0`);
    const norm: Record<string, number> = {};
    if (sum > 0) for (const k of Object.keys(out)) norm[k] = out[k] / sum;
    return norm;
  };
  const probs = dist(m.probs, "probs");
  const observe: Record<string, string> = {};
  if (m.observe !== undefined) {
    if (!isObj(m.observe) || Object.keys(m.observe).length > 10) errs.push('observe: up to 10 names to an expression read in the app every tick, e.g. {"speed":"window.game.speed"}');
    else for (const [n, e] of Object.entries(m.observe)) {
      if (!NAME.test(n) || n === "t" || n === "tick") errs.push(`observe.${n}: a name is letters, digits, _ or -, up to 24 characters (not t or tick)`);
      else if (typeof e !== "string" || !e.trim() || e.length > 300) errs.push(`observe.${n}: an expression of up to 300 characters`);
      else observe[n] = e;
    }
  }
  const rules: { when: string; probs: Record<string, number> }[] = [];
  if (m.rules !== undefined) {
    if (!Array.isArray(m.rules) || m.rules.length > 12) errs.push('rules: up to 12 rules, each {"when": "speed < 20", "probs": {...}}');
    else m.rules.forEach((ru, i) => {
      if (!isObj(ru) || typeof ru.when !== "string" || !ru.when.trim() || ru.when.length > 300) { errs.push(`rules[${i}].when: an expression of up to 300 characters over the observe names, t (ms) and tick`); return; }
      rules.push({ when: ru.when, probs: dist(ru.probs, `rules[${i}].probs`) });
    });
  }
  const num = (v: unknown, def: number, lo: number, hi: number, path: string, int = false) => {
    if (v === undefined) return def;
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v))) { errs.push(`${path}: ${int ? "a whole number" : "a number"} from ${lo} to ${hi}`); return def; }
    return v;
  };
  const duration_ms = num(m.duration_ms, 5000, 500, 20000, "duration_ms");
  const tick_ms = num(m.tick_ms, 100, 30, 1000, "tick_ms");
  const frames = num(m.frames, 2, 0, 4, "frames", true);
  const seed = num(m.seed, 1, 0, 4294967295, "seed", true);
  if (errs.length) throw Object.assign(new Error("the play policy does not match the schema; nothing ran:\n- " + errs.join("\n- ")), { code: "bad_policy" });
  return { action: "play", actions, observe, rules, probs, duration_ms, tick_ms, frames, seed };
}

/** What the tree builder needs from the page. `refOf` gives a stable ref for an element with this role and name. */
export type TreeEnv = {
  isHidden(el: any): boolean;
  refOf(el: any, sig: string): string;
  /** The document inside an iframe, or null when it is not loaded or not reachable. */
  frameDoc(el: any): any;
};

/**
 * One accessibility tree as text, one `- role "name" [state] [ref=eN]` line per element, in the shape of the phone bridge.
 * The desktop's own parts (windows, menu bar, taskbar or dock, tray, dialogs, menus, toasts) get roles from `data-part`.
 * An iframe becomes a `document` line with the page inside it, so one tree covers the desktop and every window's app.
 */
export function buildTree(root: any, env: TreeEnv): string {
  const INPUT_ROLE: Record<string, string> = { checkbox: "checkbox", radio: "radio", range: "slider", button: "button", submit: "button", reset: "button", image: "button", search: "searchbox", number: "spinbutton" };
  const TAG_ROLE: Record<string, string> = { button: "button", textarea: "textbox", select: "combobox", img: "img", ul: "list", ol: "list", li: "listitem", nav: "navigation", main: "main", dialog: "dialog", form: "form", table: "table", tr: "row", td: "cell", th: "columnheader", p: "paragraph", progress: "progressbar", article: "article", aside: "complementary" };
  const PART_ROLE: Record<string, string> = { desktop: "desktop", window: "window", "menu-bar": "menubar", taskbar: "toolbar", dock: "toolbar", tray: "group", overlay: "region", toasts: "region", "window-menu": "menubar" };
  const FROM_CONTENT: Record<string, boolean> = { button: true, link: true, heading: true, tab: true, checkbox: true, radio: true, switch: true, menuitem: true, menuitemcheckbox: true, menuitemradio: true, option: true, cell: true, columnheader: true };
  const norm = (s: any) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const attr = (el: any, n: string): string => (el.getAttribute ? el.getAttribute(n) : null) || "";
  const SKIP: Record<string, boolean> = { script: true, style: true, noscript: true, template: true };

  const roleOf = (el: any): string => {
    // The host gives a window role="group"; the agent should see a window.
    const own = attr(el, "data-part");
    if (own === "window" || own === "desktop") return own;
    const explicit = norm(attr(el, "role")).split(" ")[0];
    if (explicit && explicit !== "presentation" && explicit !== "none") return explicit;
    const tag = String(el.tagName).toLowerCase();
    if (tag === "iframe") return "document";
    const part = attr(el, "data-part");
    if (part && PART_ROLE[part]) return PART_ROLE[part];
    if (tag === "a") return el.getAttribute("href") !== null && el.getAttribute("href") !== undefined ? "link" : "";
    if (/^h[1-6]$/.test(tag)) return "heading";
    if (tag === "input") {
      const t = (attr(el, "type") || "text").toLowerCase();
      return t === "hidden" ? "" : INPUT_ROLE[t] || "textbox";
    }
    if (tag === "section") return attr(el, "aria-label") || attr(el, "aria-labelledby") ? "region" : "";
    if (tag === "img" && el.getAttribute("alt") === "") return "";
    return TAG_ROLE[tag] || "";
  };

  const textOf = (node: any): string => {
    if (node.nodeType === 3) return node.nodeValue || "";
    if (node.nodeType !== 1) return "";
    const tag = String(node.tagName).toLowerCase();
    if (SKIP[tag] || env.isHidden(node)) return "";
    if (tag === "img") return attr(node, "alt");
    const own = attr(node, "aria-label");
    if (own && roleOf(node)) return own;
    let out = "";
    for (const c of node.childNodes) out += textOf(c) + " ";
    return out;
  };

  const nameOf = (el: any, role: string): { name: string; fromContent: boolean } => {
    const label = norm(attr(el, "aria-label"));
    if (label) return { name: label, fromContent: false };
    const tag = String(el.tagName).toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") {
      const ls = el.labels ? Array.from(el.labels) : [];
      const t = norm(ls.map((l: any) => textOf(l)).join(" "));
      if (t) return { name: t, fromContent: false };
      if (tag === "input" && /^(button|submit|reset)$/.test(String(el.type)) && el.value) return { name: norm(el.value), fromContent: false };
      return { name: norm(attr(el, "placeholder")) || norm(attr(el, "title")), fromContent: false };
    }
    if (tag === "img") return { name: norm(attr(el, "alt")) || norm(attr(el, "title")), fromContent: false };
    if (tag === "iframe") return { name: norm(attr(el, "title")), fromContent: false };
    if (role === "window") {
      // The title lives in the title element inside the window.
      const t = el.querySelector ? el.querySelector('[data-part="window-title"]') : null;
      const name = t ? norm(textOf(t)) : norm(attr(el, "data-title"));
      if (name) return { name, fromContent: false };
    }
    if (FROM_CONTENT[role]) { const t = norm(textOf(el)); if (t) return { name: t, fromContent: true }; }
    return { name: norm(attr(el, "title")), fromContent: false };
  };

  const states = (el: any, role: string): string => {
    let s = "";
    const on = (n: string) => attr(el, n) === "true";
    if (role === "heading") s += " [level=" + (attr(el, "aria-level") || (/^h([1-6])$/i.exec(String(el.tagName)) || [])[1] || "2") + "]";
    if (/^(checkbox|radio|switch|menuitemcheckbox|menuitemradio)$/.test(role)) {
      if (String(el.tagName) === "INPUT" ? el.checked : on("aria-checked")) s += " [checked]";
    }
    if (el.disabled === true || on("aria-disabled")) s += " [disabled]";
    if (on("aria-expanded")) s += " [expanded]";
    if (on("aria-selected")) s += " [selected]";
    if (on("aria-pressed")) s += " [pressed]";
    if (role === "window") {
      const id = attr(el, "data-window-id");
      if (id) s += " [id=" + id + "]";
      if (attr(el, "data-focused") === "true") s += " [focused]";
      if (attr(el, "data-maximized") === "true") s += " [maximized]";
      if (attr(el, "data-minimized") === "true") s += " [minimized]";
    }
    if (role === "dialog") { const k = attr(el, "data-kind"); if (k) s += " [kind=" + k + "]"; }
    if (role === "taskbar-item" || attr(el, "data-part") === "taskbar-item") { const id = attr(el, "data-window-id"); if (id) s += " [window=" + id + "]"; }
    if (role === "desktop") s += " [os=" + attr(el, "data-os") + "]" + (attr(el, "data-dark") === "true" ? " [dark]" : "");
    return s;
  };

  const needs = (t: string) => /: | #|:$|^[\[\]{}&*!|>'"%@`#?,-]/.test(t);
  const keyLine = (pad: string, key: string, tail: string) => pad + "- " + (needs(key) ? "'" + key.replace(/'/g, "''") + "'" : key) + tail;
  const val = (t: string) => (needs(t) ? JSON.stringify(t) : t);

  const lines: string[] = [];
  const walk = (el: any, depth: number) => {
    const tag = String(el.tagName).toLowerCase();
    if (SKIP[tag] || env.isHidden(el)) return;
    const role = roleOf(el);
    const pad = "  ".repeat(depth);
    if (tag === "iframe") {
      const d = env.frameDoc(el);
      const { name } = nameOf(el, "document");
      const mark = lines.length; lines.push("");
      if (d && d.body) for (const c of d.body.childNodes) child(c, depth + 1);
      lines[mark] = keyLine(pad, "document" + (name ? " " + JSON.stringify(name) : "") + " [ref=" + env.refOf(el, "document|" + name) + "]", lines.length > mark + 1 ? ":" : d ? "" : ": not loaded");
      return;
    }
    if (role) {
      const { name, fromContent } = nameOf(el, role);
      const key = role + (name ? " " + JSON.stringify(name) : "") + states(el, role) + " [ref=" + env.refOf(el, role + "|" + name) + "]";
      if (tag === "input" || tag === "textarea") { const v = el.value; lines.push(keyLine(pad, key, v && !/^(checkbox|radio|button|submit|reset)$/.test(String(el.type)) ? ": " + val(String(v)) : "")); return; }
      if (fromContent || tag === "img") { lines.push(keyLine(pad, key, "")); return; }
      const mark = lines.length; lines.push("");
      for (const c of el.childNodes) child(c, depth + 1);
      lines[mark] = keyLine(pad, key, lines.length > mark + 1 ? ":" : "");
      return;
    }
    let hasEl = false;
    for (const c of el.childNodes) if (c.nodeType === 1) hasEl = true;
    if (!hasEl) { const t = norm(el.textContent); if (t) lines.push(pad + "- generic [ref=" + env.refOf(el, "generic|" + t) + "]: " + val(t)); return; }
    for (const c of el.childNodes) child(c, depth);
  };
  const child = (c: any, depth: number) => {
    if (c.nodeType === 1) walk(c, depth);
    else if (c.nodeType === 3) { const t = norm(c.nodeValue); if (t) lines.push("  ".repeat(depth) + "- text: " + val(t)); }
  };
  walk(root, 0);
  return lines.join("\n");
}

/** Runs in the page. Everything it needs is nested inside or embedded next to it, because it is serialised with `String(fn)`. */
function desktopBridgeMain(win: any, token: string) {
  const doc = win.document;
  const host = () => {
    const h = win.__SHIPVO_DESKTOP_HOST__;
    if (!h) throw Object.assign(new Error("the desktop is not ready yet"), { code: "not_ready" });
    return h;
  };
  const refs = new WeakMap<object, { n: number; sig: string }>();
  const byRef = new Map<string, { el: any; sig: string }>();
  let counter = 0;
  const refOf = (el: any, sig: string) => {
    let r = refs.get(el);
    if (!r || r.sig !== sig) { r = { n: ++counter, sig }; refs.set(el, r); }
    byRef.set("e" + r.n, { el, sig });
    return "e" + r.n;
  };
  const isHidden = (el: any): boolean => {
    if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return true;
    const w = el.ownerDocument.defaultView;
    const cs = w.getComputedStyle(el);
    return cs.display === "none" || cs.visibility === "hidden" || cs.visibility === "collapse";
  };
  const frameDoc = (el: any) => { try { return el.contentDocument; } catch { return null; } };

  class ActError extends Error { code: string; constructor(code: string, msg: string) { super(msg); this.code = code; } }

  function tree(): string {
    const root = doc.querySelector('[data-part="desktop"]');
    if (!root) throw new ActError("not_ready", "the desktop is not ready yet");
    return (buildTree as any)(root, { isHidden, refOf, frameDoc });
  }
  const screenOrUndefined = () => { try { return tree(); } catch { return undefined; } };
  const describe = () => { try { return host().describe(); } catch { return undefined; } };

  /** The element for a ref, or `stale_ref` when it is unknown, gone, or changed since the snapshot. */
  function resolve(ref: unknown): any {
    const rec = byRef.get(String(ref));
    const stale = () => new ActError("stale_ref", `stale ref ${ref}: the screen changed. Take a new snapshot (action "screen") and use a ref from it.`);
    if (!rec || !rec.el.isConnected || refs.get(rec.el)?.sig !== rec.sig) throw stale();
    return rec.el;
  }

  const topDoc = doc;
  /** Position of an element's box on the frame page, following iframes and their scale. */
  function onPage(el: any, x: number, y: number) {
    let w = el.ownerDocument.defaultView, px = x, py = y, k = 1;
    while (w && w !== win && w.frameElement) {
      const f = w.frameElement, r = f.getBoundingClientRect();
      const s = f.offsetWidth ? r.width / f.offsetWidth : 1;
      px = r.left + (px + (f.clientLeft || 0)) * s; py = r.top + (py + (f.clientTop || 0)) * s; k *= s;
      w = f.ownerDocument.defaultView;
    }
    return { x: px, y: py, k };
  }
  /** The deepest element at a point of the frame page, with the point in that element's own document. */
  function elementAt(x: number, y: number) {
    let d = topDoc, px = x, py = y;
    for (let i = 0; i < 6; i++) {
      const el = d.elementFromPoint(px, py);
      if (!el) return null;
      if (String(el.tagName).toLowerCase() !== "iframe") return { el, x: px, y: py };
      const inner = frameDoc(el); if (!inner) return { el, x: px, y: py };
      const r = el.getBoundingClientRect(), s = el.offsetWidth ? r.width / el.offsetWidth : 1;
      px = (px - r.left) / s - (el.clientLeft || 0); py = (py - r.top) / s - (el.clientTop || 0); d = inner;
    }
    return null;
  }

  function ready(el: any, ref: unknown) {
    const fail = (code: string, why: string) => new ActError(code, `${ref} ${why}, so nothing was sent.`);
    if (isHidden(el) || el.getClientRects().length === 0) throw fail("not_visible", "is not visible");
    if (el.disabled === true || el.getAttribute("aria-disabled") === "true" || (el.closest && el.closest("fieldset[disabled]"))) throw fail("disabled", "is disabled");
    const d = el.ownerDocument, w = d.defaultView;
    if (d !== topDoc) el.scrollIntoView({ block: "center", inline: "center" });
    const r = el.getBoundingClientRect();
    if (r.right <= 0 || r.bottom <= 0 || r.left >= w.innerWidth || r.top >= w.innerHeight) throw fail("not_visible", "is not visible");
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = d.elementFromPoint(x, y);
    if (top && top !== el && !el.contains(top) && !top.contains(el)) throw fail("covered", "is covered by another element");
    // An app inside a window can be covered by another window or a dialog on the desktop.
    if (d !== topDoc) {
      const p = onPage(el, x, y);
      const hit = topDoc.elementFromPoint(p.x, p.y);
      const frame = w.frameElement;
      if (hit && frame && hit !== frame && !frame.contains(hit)) throw fail("covered", "is covered by another window or dialog");
    }
    return { x, y, target: top && el.contains(top) ? top : el };
  }

  const initFor = (w: any, x: number, y: number, button: number, buttons: number, detail = 1, extra: any = {}) =>
    ({ bubbles: true, cancelable: true, composed: true, view: w, clientX: x, clientY: y, button, buttons, detail, pointerId: 1, pointerType: "mouse", isPrimary: true, ...extra });

  function click(el: any, ref: unknown, rightButton: boolean, count: number) {
    const { x, y, target } = ready(el, ref);
    const w = el.ownerDocument.defaultView;
    const b = rightButton ? 2 : 0, down = rightButton ? 2 : 1;
    const fire = (Ctor: any, type: string, buttons: number, detail: number) => target.dispatchEvent(new Ctor(type, initFor(w, x, y, b, buttons, detail)));
    for (let n = 1; n <= count; n++) {
      fire(w.PointerEvent, "pointerdown", down, n); fire(w.MouseEvent, "mousedown", down, n);
      if (n === 1 && typeof el.focus === "function") el.focus({ preventScroll: true });
      fire(w.PointerEvent, "pointerup", 0, n); fire(w.MouseEvent, "mouseup", 0, n);
      if (rightButton) fire(w.MouseEvent, "contextmenu", 0, n);
      else fire(w.MouseEvent, "click", 0, n);
    }
    if (!rightButton && count === 2) fire(w.MouseEvent, "dblclick", 0, 2);
  }

  function type(el: any, ref: unknown, text: string, submit: boolean) {
    const field = /^(INPUT|TEXTAREA)$/.test(el.tagName) ? el : el.querySelector("input, textarea");
    if (!field) throw new ActError("not_a_field", `${ref} is not a text field. Type into a "textbox" ref.`);
    ready(field, ref);
    const w = field.ownerDocument.defaultView;
    field.focus();
    const proto = field.tagName === "TEXTAREA" ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(field, text);
    field.dispatchEvent(new w.InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    field.dispatchEvent(new w.Event("change", { bubbles: true }));
    if (submit) for (const t of ["keydown", "keypress", "keyup"]) field.dispatchEvent(new w.KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    return field.value as string;
  }

  /** The document of the focused window's app, else the main window's. */
  function focusedDoc(): any {
    const h = host();
    const list = h.windows.list();
    const w = list.find((x: any) => x.focused && !x.minimized && x.visible !== false) || list.find((x: any) => !x.minimized) || list[0];
    const f = w && h.windows.frameOf(w.id);
    return (f && frameDoc(f)) || null;
  }
  const overlayOpen = () => !!topDoc.querySelector('[data-part="dialog"], [role="dialog"][aria-modal], [data-part="menu"], [role="menu"]');

  function key(keys: string) {
    const h = host();
    const c = (parseKeyCombo as any)(keys, h.os);
    // A dialog or a menu on the desktop owns the keyboard. Otherwise the key goes to the focused window's app.
    const d = overlayOpen() ? topDoc : focusedDoc() || topDoc;
    const w = d.defaultView;
    const target = (d.activeElement && d.activeElement !== d.documentElement ? d.activeElement : d.body) || d.body;
    const init = { key: c.key, code: c.code, keyCode: c.keyCode, which: c.keyCode, ctrlKey: c.ctrlKey, metaKey: c.metaKey, altKey: c.altKey, shiftKey: c.shiftKey, bubbles: true, cancelable: true, composed: true };
    const down = new w.KeyboardEvent("keydown", init);
    target.dispatchEvent(down);
    target.dispatchEvent(new w.KeyboardEvent("keyup", init));
    // The app did not use the key: it can be a shortcut or a menu accelerator of the desktop.
    const shortcut = !down.defaultPrevented && d !== topDoc ? !!h.shortcuts.press(keys) : false;
    return { keys, handledByApp: down.defaultPrevented, shortcut };
  }

  function scroll(ref: string | undefined, direction: string) {
    const dx = direction === "right" ? 300 : direction === "left" ? -300 : 0;
    const dy = direction === "down" ? 600 : direction === "up" ? -600 : 0;
    let el: any = ref ? resolve(ref) : null;
    const d = el ? el.ownerDocument : focusedDoc() || topDoc, w = d.defaultView;
    if (!el) el = d.body;
    for (; el && el !== d.body && el !== d.documentElement; el = el.parentElement) {
      const cs = w.getComputedStyle(el);
      if (dy && /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight) break;
      if (dx && /auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth) break;
    }
    if (!el || el === d.body || el === d.documentElement) el = d.scrollingElement || d.documentElement;
    el.scrollBy({ left: dx, top: dy, behavior: "instant" });
  }

  function point(end: any, label: string) {
    if (typeof end === "string") {
      const el = resolve(end);
      const { x, y } = ready(el, end);
      return onPage(el, x, y);
    }
    if (!end || typeof end.x !== "number") throw new ActError("bad_request", `drag ${label} is not a ref or a point.`);
    return { x: end.x, y: end.y, k: 1 };
  }
  function drag(from: any, to: any) {
    const a = point(from, "from"), b = point(to, "to");
    const hit = (p: { x: number; y: number }) => { const t = elementAt(p.x, p.y); if (!t) throw new ActError("not_visible", "nothing is at that point, so nothing was sent."); return t; };
    const start = hit(a);
    const fire = (t: any, Ctor: string, type: string, buttons: number) => { const w = t.el.ownerDocument.defaultView; t.el.dispatchEvent(new w[Ctor](type, initFor(w, t.x, t.y, 0, buttons))); };
    fire(start, "PointerEvent", "pointerdown", 1); fire(start, "MouseEvent", "mousedown", 1);
    let dt: any; try { dt = new win.DataTransfer(); } catch { dt = undefined; }
    const html5 = (t: any, type: string) => { if (!dt) return; const w = t.el.ownerDocument.defaultView; try { t.el.dispatchEvent(new w.DragEvent(type, { ...initFor(w, t.x, t.y, 0, 1), dataTransfer: dt })); } catch {} };
    html5(start, "dragstart");
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const t = hit({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
      fire(t, "PointerEvent", "pointermove", 1); fire(t, "MouseEvent", "mousemove", 1);
      if (i === steps) { html5(t, "dragenter"); html5(t, "dragover"); }
    }
    const end = hit(b);
    html5(end, "drop"); html5(start, "dragend");
    fire(end, "PointerEvent", "pointerup", 0); fire(end, "MouseEvent", "mouseup", 0);
  }

  const sleep = (ms: number) => new Promise((r) => win.setTimeout(r, ms));
  async function settle() {
    await sleep(250);
    const d = focusedDoc();
    for (let i = 0; i < 30 && d && d.readyState !== "complete"; i++) await sleep(100);
    await sleep(50);
  }
  const delivered = (extra: any = {}) => ({ delivery: "delivered", ...extra, screen: tree(), desktop: describe() });

  // The largest visible canvas of the focused app as a small JPEG. A WebGL canvas can only be read in
  // the frame it was drawn in, so the copy is made inside an animation frame of the app's own window
  // (after the app's render callback, before the browser clears the buffer); a hidden page that never
  // paints falls back to reading it straight away after 300 ms.
  function canvasShot(): Promise<any> {
    const d = focusedDoc();
    if (!d || typeof d.querySelectorAll !== "function") return Promise.resolve(null);
    const w = d.defaultView;
    const list = Array.from(d.querySelectorAll("canvas") as ArrayLike<any>).filter((c: any) => c.width * c.height >= 64 * 64 && !isHidden(c));
    if (!list.length) return Promise.resolve(null);
    const c: any = list.sort((a: any, b: any) => b.width * b.height - a.width * a.height)[0];
    return new Promise((res) => {
      let done = false;
      const grab = () => {
        if (done) return; done = true;
        try {
          const k = Math.min(1, 640 / c.width);
          const o = d.createElement("canvas"); o.width = Math.max(1, Math.round(c.width * k)); o.height = Math.max(1, Math.round(c.height * k));
          const g = o.getContext("2d");
          g.drawImage(c, 0, 0, o.width, o.height);
          // One colour everywhere is not a picture of the game: the page did not paint (the Preview is
          // hidden or the window is off screen) or the canvas was cleared. Say so instead of sending it.
          try {
            const px = g.getImageData(0, 0, o.width, o.height).data;
            let same = true;
            for (let i = 0, step = Math.max(4, Math.floor(px.length / 256 / 4) * 4); i < px.length && same; i += step) same = px[i] === px[0] && px[i + 1] === px[1] && px[i + 2] === px[2];
            if (same) { res({ error: "the canvas was one flat colour when read: the page is not painting (keep the Preview tab open and on screen) or the game drew nothing yet", width: c.width, height: c.height }); return; }
          } catch { /* unreadable pixels: send the picture as it is */ }
          res({ image: o.toDataURL("image/jpeg", 0.6), width: c.width, height: c.height });
        } catch (e: any) { res({ error: "the canvas could not be read: " + String(e && e.message || e) }); }
      };
      try { w.requestAnimationFrame(grab); } catch { grab(); }
      win.setTimeout(grab, 300);
    });
  }

  /** Runs a validated play policy against the focused app: read, decide by the policy's probabilities, hold keys, repeat. */
  async function play(r: any) {
    const d = focusedDoc() || topDoc;
    const w = d.defaultView;
    const target = () => (d.activeElement && d.activeElement !== d.documentElement ? d.activeElement : d.body) || d.body;
    const names = Object.keys(r.observe);
    const errors: Record<string, string> = {};
    const obsFns: Record<string, any> = {};
    for (const n of names) { try { obsFns[n] = new w.Function("return (" + r.observe[n] + ");"); } catch (e: any) { errors["observe." + n] = String(e && e.message || e); } }
    const ruleFns = r.rules.map((ru: any, i: number) => { try { return new w.Function(...names, "t", "tick", "return !!(" + ru.when + ");"); } catch (e: any) { errors["rules[" + i + "].when"] = String(e && e.message || e); return null; } });
    // A seeded generator, so the same seed replays the same choices.
    let s = (r.seed >>> 0) || 1;
    const rand = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = (probs: Record<string, number>) => { let x = rand(), last = ""; for (const a of Object.keys(probs)) { last = a; x -= probs[a]; if (x < 0) return a; } return last; };
    const held = new Map<string, any>();
    const send = (type: string, k: any) => target().dispatchEvent(new w.KeyboardEvent(type, { key: k.key, code: k.code, keyCode: k.keyCode, which: k.keyCode, location: k.location, bubbles: true, cancelable: true, composed: true, shiftKey: held.has("ShiftLeft"), ctrlKey: held.has("ControlLeft"), altKey: held.has("AltLeft") }));
    const hold = (keys: string[]) => {
      const want = new Map<string, any>(keys.map((n) => { const k = (gameKey as any)(n); return [k.code, k]; }));
      for (const [code, k] of Array.from(held)) if (!want.has(code)) { held.delete(code); send("keyup", k); }
      for (const [code, k] of Array.from(want)) if (!held.has(code)) { held.set(code, k); send("keydown", k); }
    };
    const observeNow = () => {
      const o: Record<string, any> = {};
      for (const n of names) {
        const f = obsFns[n];
        if (!f) { o[n] = null; continue; }
        try {
          const v = f();
          o[n] = typeof v === "number" ? Math.round(v * 1000) / 1000 : v === undefined ? null : typeof v === "object" && v !== null ? JSON.parse(JSON.stringify(v)) : v;
        } catch (e: any) { o[n] = null; if (!errors["observe." + n]) errors["observe." + n] = String(e && e.message || e); }
      }
      return o;
    };
    // Frames the page actually painted while playing: a hidden page paints none, and a game on
    // requestAnimationFrame then does not advance whatever keys are held.
    let painted = 0, painting = true;
    const paintLoop = () => { painted++; if (painting) { try { w.requestAnimationFrame(paintLoop); } catch { /* no rAF */ } } };
    try { w.requestAnimationFrame(paintLoop); } catch { painting = false; }
    const t0 = win.performance.now();
    const counts: Record<string, number> = {};
    const ruleHits: number[] = r.rules.map(() => 0);
    let defaultHits = 0, tick = 0, nextSample = 0, lastAction = "";
    const segments: any[] = [], samples: any[] = [], frames: any[] = [];
    const frameAt: number[] = [];
    for (let i = 1; i <= r.frames; i++) frameAt.push(Math.round((r.duration_ms * i) / (r.frames + 1)));
    const sampleEvery = Math.max(r.tick_ms, Math.round(r.duration_ms / 10));
    try {
      for (;;) {
        const t = Math.round(win.performance.now() - t0);
        if (t >= r.duration_ms) break;
        const o = observeNow();
        let probs = r.probs, which = -1;
        for (let i = 0; i < ruleFns.length; i++) {
          const f = ruleFns[i];
          if (!f) continue;
          let ok = false;
          try { ok = f(...names.map((n) => o[n]), t, tick); } catch (e: any) { if (!errors["rules[" + i + "].when"]) errors["rules[" + i + "].when"] = String(e && e.message || e); }
          if (ok) { probs = r.rules[i].probs; which = i; break; }
        }
        if (which < 0) defaultHits++; else ruleHits[which]++;
        const a = pick(probs);
        counts[a] = (counts[a] || 0) + 1;
        hold(r.actions[a]);
        if (a !== lastAction) { if (segments.length < 80) segments.push({ at_ms: t, action: a, by: which < 0 ? "probs" : "rules[" + which + "]" }); lastAction = a; }
        if (t >= nextSample && samples.length < 12) { samples.push({ t_ms: t, ...o }); nextSample = t + sampleEvery; }
        if (frameAt.length && t >= frameAt[0]) { frameAt.shift(); const f = await canvasShot(); if (f) frames.push({ t_ms: t, ...f }); }
        tick++;
        await sleep(r.tick_ms);
      }
    } finally { hold([]); }
    const after = r.frames > 0 ? await canvasShot() : null;
    if (after) frames.push({ t_ms: Math.round(win.performance.now() - t0), ...after });
    painting = false;
    const ran = Math.round(win.performance.now() - t0);
    const fps = Math.round((painted * 1000) / Math.max(1, ran));
    const warning = typeof w.requestAnimationFrame === "function" && fps < 10
      ? `the page painted only ${painted} frames in ${ran} ms (${fps} per second): it is hidden or off screen, so a game that runs on requestAnimationFrame barely advanced. Keep the Preview tab open and on screen, then play again.`
      : undefined;
    return {
      ticks: tick, duration_ms: ran, painted_frames: painted, ...(warning ? { warning } : {}), counts,
      rule_hits: { probs: defaultHits, rules: ruleHits }, segments, samples, final: observeNow(),
      ...(Object.keys(errors).length ? { errors } : {}),
      frames, desktop: describe(),
    };
  }

  async function act(r: any) {
    const h = host();
    switch (r.action) {
      case "screen": {
        const out: any = { screen: tree(), desktop: describe(), windows: h.windows.list() };
        if (r.image) { const f = await canvasShot(); out.frames = f ? [f] : []; }
        return out;
      }
      case "play": return play(r);
      case "click": click(resolve(r.ref), r.ref, r.button === "right", r.count); break;
      case "type": { const value = type(resolve(r.ref), r.ref, r.text, r.submit); await settle(); return delivered({ value }); }
      case "key": { const out = key(r.keys); await settle(); return delivered(out); }
      case "scroll": scroll(r.ref, r.direction); break;
      case "drag": drag(r.from, r.to); break;
      case "menu": {
        if (!h.menu.click(r.path)) throw new ActError("no_such_menu_item", `no enabled menu item at ${r.path.join(" > ")}. Open the screen and read the menubar.`);
        break;
      }
      case "window": {
        if (!h.windows.get(r.id)) throw new ActError("no_such_window", `no window "${r.id}". Windows: ${h.windows.list().map((w: any) => w.id).join(", ") || "none"}.`);
        if (r.op === "move") h.windows.setBounds(r.id, { x: r.x, y: r.y });
        else if (r.op === "resize") h.windows.setBounds(r.id, { width: r.width, height: r.height });
        else h.windows[r.op](r.id);
        break;
      }
      case "set_desktop": {
        if (r.os !== undefined || r.dark !== undefined) h.set({ ...(r.os !== undefined ? { os: r.os } : {}), ...(r.dark !== undefined ? { dark: r.dark } : {}) });
        if (r.files) h.control.seedFiles(r.files);
        if (typeof r.clipboard === "string") h.control.setClipboard(r.clipboard);
        if (r.answer_dialog) h.control.answerDialog(r.answer_dialog);
        break;
      }
      case "desktop_log": {
        let log = h.log();
        if (r.kind) log = log.filter((e: any) => String(e.kind).startsWith(r.kind));
        if (r.limit && r.limit > 0) log = log.slice(-r.limit);
        if (r.clear) h.clearLog();
        return { log };
      }
      case "desktop_reset": h.control.reset(); break;
    }
    await settle();
    return delivered();
  }

  const ws = new win.WebSocket((win.location.protocol === "https:" ? "wss://" : "ws://") + win.location.host + "/__shipvo/agent?role=screen&token=" + encodeURIComponent(token));
  ws.onmessage = (e: any) => {
    let m: any; try { m = JSON.parse(String(e.data)); } catch { return; }
    if (!m || typeof m.id !== "number") return;
    const reply = (o: any) => { const body = JSON.stringify({ id: m.id, type: m.type, ...o }); ws.send(body.length > 1000000 ? JSON.stringify({ id: m.id, type: m.type, ok: false, error: "the reply is too large to send" }) : body); };
    let r: any;
    try { r = (routeMessage as any)(m); } catch (err: any) { reply({ ok: false, ...(err && err.code ? { code: err.code } : {}), error: String(err && err.message || err) }); return; }
    act(r).then((out) => reply(m.type === "tree" ? { ok: true, tree: out.screen } : { ok: true, ...out }),
      (err: any) => reply({ ok: false, ...(err && err.code ? { code: err.code } : {}), error: String(err && err.message || err), screen: screenOrUndefined() }));
  };
}

/** The script text served at `/__shipvo/bridge.js`. It reads the session token from its own `data-token` attribute and then removes the attribute. */
export function desktopBridgeScript(): string {
  return `(function(){
var parseKeyCombo=${parseKeyCombo.toString()};
var gameKey=${gameKey.toString()};
var validatePlay=${validatePlay.toString()};
var routeMessage=${routeMessage.toString()};
var buildTree=${buildTree.toString()};
var tag=document.currentScript;
var tok=tag?tag.getAttribute("data-token")||"":"";
if(tag)tag.removeAttribute("data-token");
(${desktopBridgeMain.toString()})(window, tok);
})();
`;
}
