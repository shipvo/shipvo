// Native markup binding expressions, evaluated without eval or new Function.
// Documented grammar (https://native-sdk.dev/docs/native-ui#expressions): paths, number / 'string' / true / false literals,
// arithmetic + - * /, comparison == != < <= > >=, and / or / not (booleans only), ++ (join as display text), and a closed
// library of 17 functions. Convenience extras that real `native check` would reject: ?: ! && || === !== and [index].
// Erasable TypeScript only.

export class ExprError extends Error {
  column: number;
  constructor(message: string, column = 0) {
    super(message);
    this.name = "ExprError";
    this.column = column;
  }
}

export type Expr =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "bool"; v: boolean }
  | { t: "id"; name: string; at: number }
  | { t: "member"; obj: Expr; prop: string; at: number }
  | { t: "index"; obj: Expr; idx: Expr; at: number }
  | { t: "call"; callee: Expr; args: Expr[]; at: number }
  | { t: "un"; op: string; arg: Expr; at: number }
  | { t: "bin"; op: string; l: Expr; r: Expr; at: number }
  | { t: "cond"; test: Expr; a: Expr; b: Expr; at: number };

/** What an expression reads. `has` and `get` resolve a bare name (loop variable, model field or helper). */
export type ExprContext = { has(name: string): boolean; get(name: string): unknown };

// ---- tokens ----

type Tok = { k: "num" | "str" | "id" | "op" | "eof"; v: string; n?: number; at: number };
const OPS = ["===", "!==", "==", "!=", "<=", ">=", "&&", "||", "++", "+", "-", "*", "/", "<", ">", "!", "?", ":", "(", ")", ",", ".", "[", "]"];

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i))!;
      out.push({ k: "num", v: m[0], n: Number(m[0]), at: i });
      i += m[0].length;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let s = "";
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\" && j + 1 < src.length) { j++; s += src[j] === "n" ? "\n" : src[j]; } else s += src[j];
        j++;
      }
      if (j >= src.length) throw new ExprError("unterminated string literal", i);
      out.push({ k: "str", v: s, at: i });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))![0];
      out.push({ k: "id", v: word, at: i });
      i += word.length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new ExprError(`unexpected character '${c}'`, i);
    out.push({ k: "op", v: op, at: i });
    i += op.length;
  }
  out.push({ k: "eof", v: "", at: src.length });
  return out;
}

// ---- parser ----

class Parser {
  toks: Tok[];
  p = 0;
  constructor(toks: Tok[]) { this.toks = toks; }
  peek(): Tok { return this.toks[this.p]; }
  next(): Tok { return this.toks[this.p++]; }
  isOp(v: string): boolean { const t = this.peek(); return t.k === "op" && t.v === v; }
  isWord(v: string): boolean { const t = this.peek(); return t.k === "id" && t.v === v; }
  expectOp(v: string): void {
    if (!this.isOp(v)) throw new ExprError(`expected '${v}'`, this.peek().at);
    this.p++;
  }
  parse(): Expr {
    const e = this.ternary();
    if (this.peek().k !== "eof") throw new ExprError(`unexpected '${this.peek().v}'`, this.peek().at);
    return e;
  }
  ternary(): Expr {
    const test = this.or();
    if (this.isOp("?")) {
      const at = this.next().at;
      const a = this.ternary();
      this.expectOp(":");
      const b = this.ternary();
      return { t: "cond", test, a, b, at };
    }
    return test;
  }
  or(): Expr {
    let l = this.and();
    while (this.isWord("or") || this.isOp("||")) { const at = this.next().at; l = { t: "bin", op: "or", l, r: this.and(), at }; }
    return l;
  }
  and(): Expr {
    let l = this.eq();
    while (this.isWord("and") || this.isOp("&&")) { const at = this.next().at; l = { t: "bin", op: "and", l, r: this.eq(), at }; }
    return l;
  }
  eq(): Expr {
    let l = this.rel();
    while (this.isOp("==") || this.isOp("!=") || this.isOp("===") || this.isOp("!==")) {
      const t = this.next();
      l = { t: "bin", op: t.v === "===" ? "==" : t.v === "!==" ? "!=" : t.v, l, r: this.rel(), at: t.at };
    }
    return l;
  }
  rel(): Expr {
    const l = this.concat();
    if (this.isOp("<") || this.isOp("<=") || this.isOp(">") || this.isOp(">=")) {
      const t = this.next();
      return { t: "bin", op: t.v, l, r: this.concat(), at: t.at };
    }
    return l;
  }
  concat(): Expr {
    let l = this.add();
    while (this.isOp("++")) { const at = this.next().at; l = { t: "bin", op: "++", l, r: this.add(), at }; }
    return l;
  }
  add(): Expr {
    let l = this.mul();
    while (this.isOp("+") || this.isOp("-")) { const t = this.next(); l = { t: "bin", op: t.v, l, r: this.mul(), at: t.at }; }
    return l;
  }
  mul(): Expr {
    let l = this.unary();
    while (this.isOp("*") || this.isOp("/")) { const t = this.next(); l = { t: "bin", op: t.v, l, r: this.unary(), at: t.at }; }
    return l;
  }
  unary(): Expr {
    if (this.isWord("not") || this.isOp("!")) { const at = this.next().at; return { t: "un", op: "not", arg: this.unary(), at }; }
    if (this.isOp("-")) { const at = this.next().at; return { t: "un", op: "-", arg: this.unary(), at }; }
    return this.postfix();
  }
  postfix(): Expr {
    let e = this.primary();
    for (;;) {
      if (this.isOp(".")) {
        const at = this.next().at;
        const t = this.next();
        if (t.k !== "id") throw new ExprError("expected a field name after '.'", t.at);
        e = { t: "member", obj: e, prop: t.v, at };
      } else if (this.isOp("[")) {
        const at = this.next().at;
        const idx = this.ternary();
        this.expectOp("]");
        e = { t: "index", obj: e, idx, at };
      } else if (this.isOp("(")) {
        const at = this.next().at;
        const args: Expr[] = [];
        if (!this.isOp(")")) {
          args.push(this.ternary());
          while (this.isOp(",")) { this.next(); args.push(this.ternary()); }
        }
        this.expectOp(")");
        e = { t: "call", callee: e, args, at };
      } else return e;
    }
  }
  primary(): Expr {
    const t = this.next();
    if (t.k === "num") return { t: "num", v: t.n! };
    if (t.k === "str") return { t: "str", v: t.v };
    if (t.k === "id") {
      if (t.v === "true") return { t: "bool", v: true };
      if (t.v === "false") return { t: "bool", v: false };
      return { t: "id", name: t.v, at: t.at };
    }
    if (t.k === "op" && t.v === "(") {
      const e = this.ternary();
      this.expectOp(")");
      return e;
    }
    throw new ExprError(t.k === "eof" ? "unexpected end of expression" : `unexpected '${t.v}'`, t.at);
  }
}

const cache = new Map<string, Expr>();

export function parseExpr(src: string): Expr {
  const hit = cache.get(src);
  if (hit) return hit;
  const e = new Parser(tokenize(src)).parse();
  if (cache.size > 2000) cache.clear();
  cache.set(src, e);
  return e;
}

// ---- values ----

const dec = new TextDecoder();

export function isBytes(v: unknown): v is Uint8Array {
  return v instanceof Uint8Array;
}

/** Text as the view shows it: bytes are UTF-8, numbers print as in interpolation, booleans as words. */
export function display(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (isBytes(v)) return dec.decode(v);
  if (typeof v === "number") return Number.isNaN(v) ? "NaN" : Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return `[${v.length} items]`;
  return "[record]";
}

function asNumber(v: unknown, what: string, at: number): number {
  if (typeof v !== "number") throw new ExprError(`${what} needs a number, got ${typeof v === "object" && v ? (isBytes(v) ? "text" : "a record") : typeof v}`, at);
  return v;
}
function asBool(v: unknown, what: string, at: number): boolean {
  if (typeof v !== "boolean") throw new ExprError(`${what} needs a boolean (write a comparison such as count > 0)`, at);
  return v;
}
function same(a: unknown, b: unknown): boolean {
  if (isBytes(a)) a = dec.decode(a);
  if (isBytes(b)) b = dec.decode(b);
  return a === b;
}

// ---- the function library (17 functions) ----

const pad2 = (n: number) => String(n).padStart(2, "0");
function utc(ts: number): Date { return new Date(ts * 1000); }
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const hms = (d: Date) => `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
const asciiCase = (s: string, up: boolean) => s.replace(/[A-Za-z]/g, (c) => (up ? c.toUpperCase() : c.toLowerCase()));

export const FUNCTIONS: Record<string, (args: unknown[], at: number) => unknown> = {
  fixed: ([x, d], at) => asNumber(x, "fixed()", at).toFixed(Math.max(0, Math.min(20, asNumber(d, "fixed()", at)))),
  thousands: ([n], at) => {
    const v = Math.round(asNumber(n, "thousands()", at));
    return (v < 0 ? "-" : "") + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  },
  percent: ([f, d], at) => `${(asNumber(f, "percent()", at) * 100).toFixed(d === undefined ? 0 : asNumber(d, "percent()", at))}%`,
  date: ([t], at) => ymd(utc(asNumber(t, "date()", at))),
  time: ([t], at) => hms(utc(asNumber(t, "time()", at))),
  datetime: ([t], at) => { const d = utc(asNumber(t, "datetime()", at)); return `${ymd(d)} ${hms(d)}`; },
  upper: ([s]) => asciiCase(display(s), true),
  lower: ([s]) => asciiCase(display(s), false),
  trim: ([s]) => display(s).trim(),
  min: ([a, b], at) => Math.min(asNumber(a, "min()", at), asNumber(b, "min()", at)),
  max: ([a, b], at) => Math.max(asNumber(a, "max()", at), asNumber(b, "max()", at)),
  abs: ([a], at) => Math.abs(asNumber(a, "abs()", at)),
  round: ([a], at) => Math.round(asNumber(a, "round()", at)),
  floor: ([a], at) => Math.floor(asNumber(a, "floor()", at)),
  ceil: ([a], at) => Math.ceil(asNumber(a, "ceil()", at)),
  plural: ([n, one, many], at) => (asNumber(n, "plural()", at) === 1 ? display(one) : display(many)),
  pad: ([x, w], at) => {
    const n = Math.trunc(asNumber(x, "pad()", at));
    const width = asNumber(w, "pad()", at);
    return (n < 0 ? "-" : "") + String(Math.abs(n)).padStart(width, "0");
  },
};

// ---- evaluation ----

export function evalExpr(input: Expr | string, ctx: ExprContext): unknown {
  const e = typeof input === "string" ? parseExpr(input) : input;
  return run(e, ctx);
}

function run(e: Expr, ctx: ExprContext): unknown {
  switch (e.t) {
    case "num": case "str": case "bool": return e.v;
    case "id":
      if (ctx.has(e.name)) return ctx.get(e.name);
      throw new ExprError(`unknown binding '${e.name}'`, e.at);
    case "member": {
      const o = run(e.obj, ctx);
      if (o === null || o === undefined) throw new ExprError(`cannot read '${e.prop}' of nothing`, e.at);
      if (typeof o !== "object") throw new ExprError(`cannot read '${e.prop}' of ${typeof o}`, e.at);
      // own fields only (plus `length` of lists and bytes): no prototype walking
      if (e.prop === "length" && (Array.isArray(o) || isBytes(o))) return (o as { length: number }).length;
      if (!Object.prototype.hasOwnProperty.call(o, e.prop)) throw new ExprError(`no field '${e.prop}'`, e.at);
      return (o as Record<string, unknown>)[e.prop];
    }
    case "index": {
      const o = run(e.obj, ctx) as Record<string | number, unknown> | null;
      const i = run(e.idx, ctx) as string | number;
      if (o === null || o === undefined || typeof o !== "object") throw new ExprError("cannot index a non-collection", e.at);
      return Object.prototype.hasOwnProperty.call(o, i) ? o[i] : undefined;
    }
    case "call": {
      const c = e.callee;
      if (c.t !== "id") throw new ExprError("only named functions can be called", e.at);
      const fn = Object.prototype.hasOwnProperty.call(FUNCTIONS, c.name) ? FUNCTIONS[c.name] : undefined;
      if (fn && !ctx.has(c.name)) return fn(e.args.map((a) => run(a, ctx)), e.at);
      if (ctx.has(c.name)) {
        const v = ctx.get(c.name);
        if (typeof v === "function") return (v as (...a: unknown[]) => unknown)(...e.args.map((a) => run(a, ctx)));
        if (e.args.length === 0) return v; // an exported single-model helper reads as a zero-argument call
      }
      if (c.name === "now") throw new ExprError("now() is not available in markup: read the clock with Cmd.now and keep the result in the model", e.at);
      throw new ExprError(`unknown function '${c.name}'`, e.at);
    }
    case "un": {
      const v = run(e.arg, ctx);
      if (e.op === "-") return -asNumber(v, "unary -", e.at);
      return !asBool(v, "not", e.at);
    }
    case "cond": return asBool(run(e.test, ctx), "?:", e.at) ? run(e.a, ctx) : run(e.b, ctx);
    case "bin": {
      if (e.op === "and") { const l = asBool(run(e.l, ctx), "and", e.at); const r = asBool(run(e.r, ctx), "and", e.at); return l && r; }
      if (e.op === "or") { const l = asBool(run(e.l, ctx), "or", e.at); const r = asBool(run(e.r, ctx), "or", e.at); return l || r; }
      const l = run(e.l, ctx);
      const r = run(e.r, ctx);
      switch (e.op) {
        case "++": return display(l) + display(r);
        case "==": return same(l, r);
        case "!=": return !same(l, r);
        case "<": return asNumber(l, "<", e.at) < asNumber(r, "<", e.at);
        case "<=": return asNumber(l, "<=", e.at) <= asNumber(r, "<=", e.at);
        case ">": return asNumber(l, ">", e.at) > asNumber(r, ">", e.at);
        case ">=": return asNumber(l, ">=", e.at) >= asNumber(r, ">=", e.at);
        case "+": return asNumber(l, "+", e.at) + asNumber(r, "+", e.at);
        case "-": return asNumber(l, "-", e.at) - asNumber(r, "-", e.at);
        case "*": return asNumber(l, "*", e.at) * asNumber(r, "*", e.at);
        case "/": {
          const d = asNumber(r, "/", e.at);
          if (d === 0) throw new ExprError("division by zero", e.at);
          return asNumber(l, "/", e.at) / d;
        }
      }
      throw new ExprError(`unknown operator ${e.op}`, e.at);
    }
  }
}

// ---- interpolation in text and attribute values ----

export type Part = string | { expr: string; at: number };

/** Splits `a {x} b {y + 1}` into literal and expression parts. Braces inside 'quoted strings' do not count. */
export function splitInterpolation(text: string): Part[] {
  const parts: Part[] = [];
  let lit = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c !== "{") { lit += c; i++; continue; }
    let depth = 1;
    let j = i + 1;
    let quote = "";
    while (j < text.length && depth > 0) {
      const d = text[j];
      if (quote) { if (d === quote) quote = ""; } else if (d === "'" || d === '"') quote = d; else if (d === "{") depth++; else if (d === "}") depth--;
      j++;
    }
    if (depth !== 0) { lit += text.slice(i); break; }
    if (lit) { parts.push(lit); lit = ""; }
    parts.push({ expr: text.slice(i + 1, j - 1), at: i });
    i = j;
  }
  if (lit) parts.push(lit);
  return parts;
}

/** If the whole value is exactly one `{expr}`, its source; else null. */
export function singleExpression(value: string): string | null {
  const t = value.trim();
  if (!t.startsWith("{") || !t.endsWith("}")) return null;
  const parts = splitInterpolation(t);
  return parts.length === 1 && typeof parts[0] !== "string" ? parts[0].expr : null;
}

export function interpolate(text: string, ctx: ExprContext): string {
  let out = "";
  for (const p of splitInterpolation(text)) out += typeof p === "string" ? p : display(evalExpr(p.expr, ctx));
  return out;
}
