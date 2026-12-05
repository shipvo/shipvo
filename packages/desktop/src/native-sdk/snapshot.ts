// A text dump of the mounted widget tree for agents, in the spirit of the documented automation snapshot
// (https://native-sdk.dev/docs/automation): header tokens such as `ready=true` and `dispatch_errors=0`, a window line, then one
// line per widget with `role=... name="..."`, state and bounds, so a regex such as `role=button name="Reset"` finds a control.
// It is not byte-compatible with the real `snapshot.txt`. Every line says `simulated`. Erasable TypeScript only.
import { ROLES } from "./components.ts";
import type { Effects } from "./effects.ts";
import type { VNode, ViewIssue } from "./view.ts";

export type SnapshotInput = {
  tree: VNode | null;
  os: string;
  dark: boolean;
  errors: { t: number; message: string; msg: string }[];
  issues: ViewIssue[];
  effects: Effects;
  windowTitle: string;
  ready: boolean;
  unavailable: { op: string; reason: string }[];
};

const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;
const text = (v: unknown): string => (v === undefined || v === null ? "" : typeof v === "string" ? v : v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v));
const on = (v: unknown) => v === true || v === "true";

const VALUE_TAGS = new Set(["slider", "progress", "text-field", "input", "search-field", "combobox", "textarea", "select"]);

export function nameOf(v: VNode): string {
  const a = v.attrs;
  if (a.label !== undefined) return text(a.label);
  if (v.tag === "icon") return text(a.name);
  if (v.tag === "timeline-item") return text(a.title);
  if (VALUE_TAGS.has(v.tag) && v.tag !== "select") return text(a.placeholder);
  return text(a.text) || v.text;
}

function count(v: VNode): number {
  return 1 + v.children.reduce((n, c) => n + count(c), 0);
}

export function snapshotText(s: SnapshotInput): string {
  const out: string[] = [];
  const widgets = s.tree ? count(s.tree) : 0;
  out.push(`native-sdk-snapshot simulated=true ready=${s.ready} os=${s.os} scheme=${s.dark ? "dark" : "light"} widgets=${widgets} dispatch_errors=${s.errors.length} markup_issues=${s.issues.length} markup_watch=off`);
  out.push(`window @w1 ${q(s.windowTitle)} focused=true`);
  const act = s.effects.active();
  if (act.subs.length || act.delays.length) out.push(`effects subs=[${act.subs.join(",")}] delays=[${act.delays.join(",")}]`);
  for (const u of s.unavailable) out.push(`unavailable effect=${q(u.op)} reason=${q(u.reason)}`);
  for (const e of s.errors) out.push(`error dispatch msg=${q(e.msg)} message=${q(e.message)}`);
  for (const i of s.issues) out.push(`issue ${i.kind} line=${i.line} column=${i.column} message=${q(i.message)}`);
  const walk = (v: VNode, depth: number) => {
    const a = v.attrs;
    const parts = [`widget id=${v.id}`, `role=${ROLES[v.tag] ?? "unknown"}`, `name=${q(nameOf(v))}`, `tag=${v.tag}`];
    if (v.tag === "button" || v.tag === "toggle-button" || v.tag === "segmented-control") if (a.variant) parts.push(`variant=${text(a.variant)}`);
    if (VALUE_TAGS.has(v.tag)) parts.push(`value=${q(v.tag === "slider" || v.tag === "progress" ? text(a.value) : text(a.text ?? a.value))}`);
    if (v.tag === "checkbox" || v.tag === "switch" || v.tag === "radio" || v.tag === "toggle") parts.push(`checked=${on(a.checked)}`);
    if (a.selected !== undefined) parts.push(`selected=${on(a.selected)}`);
    if (a.expanded !== undefined) parts.push(`expanded=${on(a.expanded)}`);
    if (on(a.disabled)) parts.push("disabled=true");
    if (v.menu?.length) parts.push(`context_menu=[${v.menu.map((m) => q(text(m.attrs.text) || m.text)).join(",")}]`);
    const actions = Object.keys(v.handlers);
    if (actions.length) parts.push(`actions=${actions.join(",")}`);
    const dom = v.dom as { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | undefined;
    const r = dom?.getBoundingClientRect?.();
    if (r && (r.width || r.height)) parts.push(`bounds=${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`);
    if (dom && (dom as unknown as { getAttribute(n: string): string | null }).getAttribute?.("data-placeholder")) parts.push("placeholder=true");
    out.push(`${"  ".repeat(depth + 1)}${parts.join(" ")}`);
    for (const c of v.children) walk(c, depth + 1);
  };
  if (s.tree) walk(s.tree, 0);
  return out.join("\n");
}
