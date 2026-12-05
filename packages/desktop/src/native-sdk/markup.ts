// A tolerant parser for Native markup (`.native` files): HTML-like elements, attributes, comments, text with `{expr}`.
// It never throws. Problems come back as `errors` with 1-based line and column, and the tree is repaired (unclosed elements are
// closed, stray closing tags are dropped) so a half-written file still gives a usable tree. Erasable TypeScript only.

export type MarkupError = { message: string; line: number; column: number };
export type MAttr = { name: string; value: string; /** Written with no `=value` (`<code line-numbers />`). */ bare: boolean; line: number; column: number };
export type MElement = { type: "element"; tag: string; attrs: MAttr[]; children: MNode[]; line: number; column: number; selfClosing: boolean };
export type MText = { type: "text"; value: string; line: number; column: number };
export type MNode = MElement | MText;
export type MImport = { src: string; line: number; column: number };

export type MarkupDocument = {
  /** Every top-level node, comments dropped. */
  children: MNode[];
  /** `<import src="...">` elements at the top of the file, in order. */
  imports: MImport[];
  /** `<template name args>` elements. */
  templates: MElement[];
  /** The single view root, or null (a component file has none). */
  root: MElement | null;
  errors: MarkupError[];
};

export function attrOf(el: MElement, name: string): string | undefined {
  for (const a of el.attrs) if (a.name === name) return a.value;
  return undefined;
}

export function hasAttr(el: MElement, name: string): boolean {
  return el.attrs.some((a) => a.name === name);
}

const NAME_START = /[A-Za-z]/;
const NAME_CHAR = /[A-Za-z0-9_:.-]/;

export function parseMarkup(source: string): MarkupDocument {
  const errors: MarkupError[] = [];
  const n = source.length;
  const lineStarts = [0];
  for (let i = 0; i < n; i++) if (source[i] === "\n") lineStarts.push(i + 1);
  const loc = (at: number): { line: number; column: number } => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= at) lo = mid; else hi = mid - 1;
    }
    return { line: lo + 1, column: at - lineStarts[lo] + 1 };
  };
  const err = (message: string, at: number) => errors.push({ message, ...loc(at) });

  const top: MNode[] = [];
  const stack: { el: MElement | null; children: MNode[] }[] = [{ el: null, children: top }];
  const addText = (value: string, at: number) => {
    const list = stack[stack.length - 1].children;
    const last = list[list.length - 1];
    if (last && last.type === "text") last.value += value;
    else list.push({ type: "text", value, ...loc(at) });
  };

  let i = 0;
  while (i < n) {
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      if (end < 0) { err("unterminated comment", i); break; }
      i = end + 3;
      continue;
    }
    if (source[i] === "<" && source[i + 1] === "/") {
      const start = i;
      i += 2;
      let name = "";
      while (i < n && NAME_CHAR.test(source[i])) name += source[i++];
      while (i < n && source[i] !== ">") i++;
      if (i >= n) { err(`closing tag </${name}> is missing its '>'`, start); break; }
      i++;
      let at = stack.length - 1;
      while (at > 0 && stack[at].el!.tag !== name) at--;
      if (at === 0) { err(`closing tag </${name}> has no matching opening tag`, start); continue; }
      for (let k = stack.length - 1; k > at; k--) err(`<${stack[k].el!.tag}> is never closed`, offsetOf(stack[k].el!));
      stack.length = at;
      continue;
    }
    if (source[i] === "<" && NAME_START.test(source[i + 1] ?? "")) {
      const start = i;
      i++;
      let tag = "";
      while (i < n && NAME_CHAR.test(source[i])) tag += source[i++];
      const attrs: MAttr[] = [];
      let selfClosing = false;
      let closed = false;
      while (i < n) {
        while (i < n && /\s/.test(source[i])) i++;
        if (i >= n) break;
        if (source[i] === ">") { i++; closed = true; break; }
        if (source[i] === "/" && source[i + 1] === ">") { i += 2; selfClosing = true; closed = true; break; }
        if (source[i] === "/") { i++; continue; }
        const aStart = i;
        let name = "";
        while (i < n && !/[\s=/>]/.test(source[i])) name += source[i++];
        if (!name) { err(`unexpected '${source[i]}' inside <${tag}>`, i); i++; continue; }
        let j = i;
        while (j < n && /\s/.test(source[j])) j++;
        let value = "";
        let bare = true;
        if (source[j] === "=") {
          bare = false;
          j++;
          while (j < n && /\s/.test(source[j])) j++;
          const q = source[j];
          if (q === '"' || q === "'") {
            const end = source.indexOf(q, j + 1);
            if (end < 0) { err(`attribute ${name} has an unterminated value`, aStart); value = source.slice(j + 1); j = n; } else { value = source.slice(j + 1, end); j = end + 1; }
          } else {
            const vs = j;
            while (j < n && !/[\s>]/.test(source[j]) && !(source[j] === "/" && source[j + 1] === ">")) j++;
            value = source.slice(vs, j);
            err(`attribute ${name} should be quoted`, vs);
          }
          i = j;
        }
        attrs.push({ name, value, bare, ...loc(aStart) });
      }
      if (!closed) err(`<${tag}> is missing its '>'`, start);
      const el: MElement = { type: "element", tag, attrs, children: [], selfClosing, ...loc(start) };
      offsets.set(el, start);
      stack[stack.length - 1].children.push(el);
      if (!selfClosing && closed) stack.push({ el, children: el.children });
      continue;
    }
    // text: up to the next tag or comment, ignoring '<' inside {braces} (`{count < 3}`)
    const start = i;
    let depth = 0;
    let quote = "";
    while (i < n) {
      const c = source[i];
      if (depth > 0) {
        if (quote) { if (c === quote) quote = ""; } else if (c === "'") quote = c; else if (c === "{") depth++; else if (c === "}") depth--;
      } else if (c === "{") depth = 1;
      else if (c === "<" && i > start && (NAME_START.test(source[i + 1] ?? "") || source[i + 1] === "/" || source[i + 1] === "!")) break;
      i++;
    }
    if (i === start) i++; // guard against a stuck cursor
    addText(source.slice(start, i), start);
  }
  for (let k = stack.length - 1; k > 0; k--) err(`<${stack[k].el!.tag}> is never closed`, offsetOf(stack[k].el!));

  // top level: imports, templates and the view root
  const imports: MImport[] = [];
  const templates: MElement[] = [];
  const rest: MNode[] = [];
  for (const node of top) {
    if (node.type === "text") { if (node.value.trim()) { rest.push(node); err("text outside the view root", offsetOf(node)); } continue; }
    if (node.tag === "import") {
      const src = attrOf(node, "src");
      if (!src) err("<import> needs a src attribute", offsetOf(node)); else imports.push({ src, line: node.line, column: node.column });
    } else if (node.tag === "template") {
      if (!attrOf(node, "name")) err("<template> needs a name attribute", offsetOf(node));
      templates.push(node);
    } else rest.push(node);
  }
  const roots = rest.filter((x): x is MElement => x.type === "element");
  if (roots.length > 1) err(`a view file has one root element; found ${roots.length} (wrap them in a <column> or <row>)`, offsetOf(roots[1]));
  return { children: top, imports, templates, root: roots[0] ?? null, errors };

  function offsetOf(node: MNode): number {
    return offsets.get(node) ?? lineStarts[node.line - 1] + node.column - 1;
  }
}

// element start offsets, so repair errors can point at the opening tag
const offsets = new WeakMap<object, number>();

/** Whether `<tag>` is one of the structural tags the runtime expands (they never render themselves). */
export const STRUCTURAL = new Set(["if", "else", "for", "use", "slot", "template", "import"]);
