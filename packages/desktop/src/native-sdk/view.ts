// Turns parsed markup plus a model into a tree of resolved nodes ("vnodes"): `<if>`, `<else>`, `<for>`, `<use>`, `<slot>`
// are expanded, bindings are evaluated, message references are parsed. components.ts draws the result.
// Erasable TypeScript only.
import { display, evalExpr, ExprError, interpolate, singleExpression, type ExprContext } from "./expr.ts";
import { attrOf, parseMarkup, STRUCTURAL, type MElement, type MNode, type MarkupError } from "./markup.ts";

export type MsgRef = { arm: string; payload?: unknown; hasPayload: boolean };
export type HandlerName = "press" | "toggle" | "change" | "submit" | "input" | "dismiss" | "scroll" | "resize" | "hold" | "doublePress" | "hoverEnter" | "hoverLeave" | "reachEnd" | "link" | "drag" | "details";
export type Handlers = Partial<Record<HandlerName, MsgRef>>;

export type VNode = {
  tag: string;
  key: string | null;
  /** Structural id: the position in the tree, such as `0.2.1` (or `0.k:7` for keyed items). */
  id: string;
  attrs: Record<string, unknown>;
  /** The element's own text, interpolated and with runs of whitespace collapsed. */
  text: string;
  spans: { text: string; attrs: Record<string, unknown> }[] | null;
  handlers: Handlers;
  children: VNode[];
  /** `<context-menu>` items. */
  menu: VNode[] | null;
  line: number;
  column: number;
  /** Set by components.ts: the DOM node drawn for this vnode. */
  dom?: unknown;
};

export type ViewIssue = { message: string; line: number; column: number; kind: "binding" | "markup" | "template" | "component" };

const HANDLER_ATTRS: Record<string, HandlerName> = {
  "on-press": "press", "on-toggle": "toggle", "on-change": "change", "on-submit": "submit", "on-input": "input", "on-dismiss": "dismiss",
  "on-scroll": "scroll", "on-resize": "resize", "on-hold": "hold", "on-double-press": "doublePress", "on-hover-enter": "hoverEnter",
  "on-hover-leave": "hoverLeave", "on-reach-end": "reachEnd", "on-link": "link", "on-drag": "drag", "on-details": "details",
};

/** Tags that stack their children and reject `gap`. */
const OVERLAY = new Set(["stack", "panel", "card", "dialog", "drawer", "sheet", "alert", "bubble", "resizable"]);

export type TemplateDef = { name: string; args: { name: string; def: string | null }[]; body: MNode[]; line: number; column: number };

export type LoadedMarkup = { root: MElement | null; templates: Map<string, TemplateDef>; errors: MarkupError[] };

/** Parses the entry file and splices in its imports (templates only). `files` maps a path to source text. */
export function loadMarkup(source: string, files: Record<string, string> = {}, entry = "src/app.native"): LoadedMarkup {
  const templates = new Map<string, TemplateDef>();
  const errors: MarkupError[] = [];
  const seen: string[] = [];
  const norm = (base: string, rel: string): string => {
    const parts = base.split("/").slice(0, -1);
    for (const p of rel.split("/")) { if (p === "..") parts.pop(); else if (p && p !== ".") parts.push(p); }
    return parts.join("/");
  };
  const add = (t: MElement, from: string) => {
    const name = attrOf(t, "name") ?? "";
    if (templates.has(name)) { errors.push({ message: `template "${name}" is defined twice (also in ${from})`, line: t.line, column: t.column }); return; }
    const args = (attrOf(t, "args") ?? "").split(/\s+/).filter(Boolean).map((a) => {
      const i = a.indexOf("=");
      return i < 0 ? { name: a, def: null } : { name: a.slice(0, i), def: a.slice(i + 1) };
    });
    templates.set(name, { name, args, body: t.children, line: t.line, column: t.column });
  };
  const visit = (src: string, path: string): MElement | null => {
    if (seen.includes(path)) { errors.push({ message: `import cycle: ${[...seen, path].join(" -> ")}`, line: 1, column: 1 }); return null; }
    seen.push(path);
    const doc = parseMarkup(src);
    errors.push(...doc.errors);
    for (const imp of doc.imports) {
      const target = norm(path, imp.src);
      const text = files[target] ?? files[imp.src];
      if (text === undefined) errors.push({ message: `import "${imp.src}" was not found (looked for ${target})`, line: imp.line, column: imp.column });
      else {
        const sub = visit(text, target);
        if (sub) errors.push({ message: `${imp.src} is a component file: it may define templates only, not a view root`, line: imp.line, column: imp.column });
      }
    }
    for (const t of doc.templates) add(t, path);
    seen.pop();
    return doc.root;
  };
  const root = visit(source, entry);
  return { root, templates, errors };
}

export type Scope = { vars: Record<string, unknown>; parent: Scope | null };
const childScope = (parent: Scope | null, vars: Record<string, unknown>): Scope => ({ vars, parent });

export type ViewEnv = {
  model: Record<string, unknown>;
  /** Exported single-model helpers, by name. */
  helpers: Record<string, (model: never) => unknown>;
  templates: Map<string, TemplateDef>;
  issues: ViewIssue[];
};

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

function contextFor(env: ViewEnv, scope: Scope | null, memo: Map<string, unknown>): ExprContext {
  return {
    has(name) {
      for (let s = scope; s; s = s.parent) if (own(s.vars, name)) return true;
      return own(env.model, name) || own(env.helpers, name);
    },
    get(name) {
      for (let s = scope; s; s = s.parent) if (own(s.vars, name)) return s.vars[name];
      if (own(env.model, name)) return env.model[name];
      if (memo.has(name)) return memo.get(name);
      const v = env.helpers[name](env.model as never);
      memo.set(name, v);
      return v;
    },
  };
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

export function buildView(root: MElement, env: ViewEnv): VNode | null {
  const memo = new Map<string, unknown>();
  const issue = (message: string, at: { line: number; column: number }, kind: ViewIssue["kind"]) => {
    if (!env.issues.some((i) => i.message === message && i.line === at.line && i.column === at.column)) env.issues.push({ message, line: at.line, column: at.column, kind });
  };
  const ctx = (scope: Scope | null) => contextFor(env, scope, memo);
  const guard = <T>(at: { line: number; column: number }, fn: () => T, fallback: T): T => {
    try { return fn(); } catch (e) {
      issue(e instanceof ExprError ? `${e.message}` : String((e as Error)?.message ?? e), at, "binding");
      return fallback;
    }
  };

  const evalAttr = (raw: string, scope: Scope | null, at: { line: number; column: number }): unknown =>
    guard(at, () => {
      const single = singleExpression(raw);
      if (single !== null) return evalExpr(single, ctx(scope));
      if (raw.includes("{")) return interpolate(raw, ctx(scope));
      return raw;
    }, undefined);

  const msgRef = (raw: string, scope: Scope | null, at: { line: number; column: number }): MsgRef => {
    const i = raw.indexOf(":");
    if (i < 0) return { arm: raw.trim(), hasPayload: false };
    const arm = raw.slice(0, i).trim();
    const rest = raw.slice(i + 1);
    const single = singleExpression(rest);
    let payload: unknown = rest;
    if (single !== null) payload = guard(at, () => evalExpr(single, ctx(scope)), undefined);
    else if (rest.trim() !== "" && !Number.isNaN(Number(rest))) payload = Number(rest);
    return { arm, payload, hasPayload: true };
  };

  /** Expands a node list in a scope into vnodes. */
  function expand(nodes: MNode[], scope: Scope | null, slot: { nodes: MNode[]; scope: Scope | null } | null, depth: number): VNode[] {
    const out: VNode[] = [];
    let prev: boolean | null = null; // whether the last if/for produced content
    for (const n of nodes) {
      if (n.type === "text") continue;
      const el = n;
      switch (el.tag) {
        case "if": {
          const test = guard(el, () => {
            const raw = attrOf(el, "test") ?? "false";
            const v = evalExpr(singleExpression(raw) ?? raw, ctx(scope));
            if (typeof v !== "boolean") throw new ExprError("<if test> needs a boolean (write count > 0, not count)");
            return v;
          }, false);
          prev = test;
          if (test) out.push(...expand(el.children, scope, slot, depth));
          continue;
        }
        case "else": {
          if (prev === false) out.push(...expand(el.children, scope, slot, depth));
          else if (prev === null) issue("<else> must follow an <if> or <for>", el, "markup");
          prev = null;
          continue;
        }
        case "for": {
          const each = attrOf(el, "each") ?? "";
          const list = guard(el, () => evalExpr(singleExpression(each) ?? each, ctx(scope)), [] as unknown);
          const as = attrOf(el, "as") ?? "item";
          const keyField = attrOf(el, "key");
          const items = Array.isArray(list) ? list : list instanceof Uint8Array ? Array.from(list) : [];
          if (!Array.isArray(list) && list !== undefined && !(list instanceof Uint8Array)) issue(`<for each="${each}"> needs a list`, el, "binding");
          prev = items.length > 0;
          items.forEach((item, idx) => {
            const s = childScope(scope, { [as]: item, [`${as}_index`]: idx });
            const nodesOut = expand(el.children, s, slot, depth);
            const kv = keyField && item && typeof item === "object" ? display((item as Record<string, unknown>)[keyField]) : null;
            nodesOut.forEach((v, j) => { if (v.key === null && kv !== null) v.key = nodesOut.length > 1 ? `${kv}:${j}` : kv; });
            out.push(...nodesOut);
          });
          continue;
        }
        case "slot": prev = null; if (slot) out.push(...expand(slot.nodes, slot.scope, null, depth)); continue;
        case "use": {
          prev = null;
          out.push(...useTemplate(el, scope, slot, depth));
          continue;
        }
        case "template": case "import": continue;
        case "context-menu": continue; // taken by the parent
      }
      prev = null;
      out.push(element(el, scope, slot, depth));
    }
    return out;
  }

  function useTemplate(el: MElement, scope: Scope | null, slot: { nodes: MNode[]; scope: Scope | null } | null, depth: number): VNode[] {
    const name = attrOf(el, "template") ?? "";
    const t = env.templates.get(name);
    if (!t) { issue(`template "${name}" is not defined (templates must be defined before the view root, or imported)`, el, "template"); return []; }
    if (depth > 16) { issue(`template "${name}" nests too deeply`, el, "template"); return []; }
    const vars: Record<string, unknown> = {};
    const given = new Set<string>();
    for (const a of el.attrs) {
      if (a.name === "template" || a.name === "on-press") continue;
      given.add(a.name);
      if (!t.args.some((x) => x.name === a.name)) issue(`template "${name}" has no argument "${a.name}"`, a, "template");
      else vars[a.name] = evalAttr(a.value, scope, a);
    }
    for (const arg of t.args) if (!given.has(arg.name)) {
      if (arg.def !== null) vars[arg.name] = arg.def;
      else issue(`template "${name}" needs the argument "${arg.name}"`, el, "template");
    }
    const body = expand(t.body, childScope(null, vars), { nodes: el.children, scope }, depth + 1);
    const press = attrOf(el, "on-press");
    if (press !== undefined && body[0] && !body[0].handlers.press) body[0].handlers.press = msgRef(press, scope, el);
    return body;
  }

  function element(el: MElement, scope: Scope | null, slot: { nodes: MNode[]; scope: Scope | null } | null, depth: number): VNode {
    const attrs: Record<string, unknown> = {};
    const handlers: Handlers = {};
    let key: string | null = null;
    for (const a of el.attrs) {
      const h = HANDLER_ATTRS[a.name];
      if (h) { handlers[h] = msgRef(a.value, scope, a); continue; }
      const v = a.bare ? true : evalAttr(a.value, scope, a);
      if (a.name === "key" || a.name === "global-key") { if (v !== undefined) key = display(v); continue; }
      attrs[a.name] = v;
    }
    if (OVERLAY.has(el.tag) && "gap" in attrs) issue(`<${el.tag}> layers its children, so gap is not allowed (put a <column> or <row> inside)`, el, "markup");
    // text content and span runs
    let text = "";
    let spans: VNode["spans"] = null;
    const elementChildren: MElement[] = [];
    for (const c of el.children) {
      if (c.type === "text") {
        const t = guard(c, () => interpolate(c.value, ctx(scope)), "");
        text += t;
      } else if (c.tag === "span" && el.tag === "text") {
        spans ??= [];
        const sa: Record<string, unknown> = {};
        for (const a of c.attrs) sa[a.name] = a.bare ? true : evalAttr(a.value, scope, a);
        const st = c.children.map((x) => (x.type === "text" ? guard(x, () => interpolate(x.value, ctx(scope)), "") : "")).join("");
        spans.push({ text: st, attrs: sa });
      } else elementChildren.push(c);
    }
    // whitespace between span runs collapses to one space; runs written with no whitespace abut
    if (spans) {
      const raw = el.children.filter((c) => c.type === "text" || (c as MElement).tag === "span");
      const joined: { text: string; attrs: Record<string, unknown> }[] = [];
      let si = 0;
      raw.forEach((c, i) => {
        if (c.type === "text") {
          const t = guard(c, () => interpolate(c.value, ctx(scope)), "");
          const ws = t.replace(/\s+/g, " ");
          if (ws.trim() !== "" || ws === " ") joined.push({ text: (i === 0 ? ws.replace(/^ /, "") : ws), attrs: {} });
        } else joined.push(spans![si++]);
      });
      if (joined.length) {
        joined[0] = { ...joined[0], text: joined[0].text.replace(/^\s+/, "") };
        const last = joined.length - 1;
        joined[last] = { ...joined[last], text: joined[last].text.replace(/\s+$/, "") };
      }
      spans = joined;
      text = joined.map((x) => x.text).join("");
    }
    text = spans ? text : collapse(text);
    const vchildren = expand(elementChildren, scope, slot, depth);
    let menu: VNode[] | null = null;
    const cm = el.children.find((c): c is MElement => c.type === "element" && c.tag === "context-menu");
    if (cm) menu = expand(cm.children, scope, slot, depth);
    if (STRUCTURAL.has(el.tag)) issue(`<${el.tag}> is a structural tag and cannot be used here`, el, "markup");
    return { tag: el.tag, key, id: "", attrs, text, spans, handlers, children: vchildren, menu, line: el.line, column: el.column };
  }

  const roots = expand([root], null, null, 0);
  const top = roots[0] ?? null;
  if (top) assignIds(top, "0");
  return top;
}

export function assignIds(v: VNode, id: string): void {
  v.id = id;
  const used = new Map<string, number>();
  v.children.forEach((c, i) => {
    const seg = c.key !== null ? `k:${c.key}` : String(i);
    const n = used.get(seg) ?? 0;
    used.set(seg, n + 1);
    assignIds(c, `${id}.${n ? `${seg}#${n}` : seg}`);
  });
  if (v.menu) v.menu.forEach((c, i) => assignIds(c, `${id}.m${i}`));
}
