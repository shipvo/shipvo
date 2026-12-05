// The calculator's arithmetic: a standard immediate-execution calculator (2 + 3 * 4 = 20, like a desk calculator), pure and testable.
export type CalcKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "+" | "-" | "*" | "/" | "=" | "%" | "neg" | "c" | "ce" | "back" | "recip" | "sq" | "sqrt";
type Op = "+" | "-" | "*" | "/";
export type CalcHistoryItem = { expr: string; result: string };

export const OP_SYMBOL: Record<Op, string> = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const MAX_DIGITS = 16;

/** Rounds away binary noise (0.1 + 0.2 is 0.3) and writes the number the way a calculator shows it. */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return "Error";
  if (n === 0) return "0";
  const r = Number(n.toPrecision(15));
  const a = Math.abs(r);
  if (a >= 1e16 || a < 1e-9) return r.toExponential(10).replace(/\.?0+e/, "e").replace("e+", "e+");
  let s = String(r);
  if (/e/i.test(s)) s = r.toFixed(Math.min(20, 15 - Math.floor(Math.log10(a))));
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

/** "1234567.8" becomes "1,234,567.8". Keeps a trailing dot and exponents as they are. */
export function groupDigits(s: string): string {
  if (/[a-z]/i.test(s)) return s;
  const neg = s.startsWith("-"); const body = neg ? s.slice(1) : s;
  const [i, f] = body.split(".");
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + g + (f !== undefined ? "." + f : "");
}

function apply(a: number, op: Op, b: number): number | string {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return b === 0 ? (a === 0 ? "Result is undefined" : "Cannot divide by zero") : a / b;
  }
}

export type Calc = {
  press(key: CalcKey | string): void;
  /** The number on the display, as text without grouping. */
  value(): string;
  /** The display text with digit grouping. */
  display(): string;
  /** The small line above: "2 + 3 +". */
  expression(): string;
  error(): string | null;
  history(): CalcHistoryItem[];
  clearHistory(): void;
  /** Puts a number on the display (paste). Returns false when the text is not a number. */
  setValue(text: string): boolean;
};

export function createCalc(): Calc {
  let cur = "0";             // what the display shows (text while typing)
  let entering = false;      // the user is typing digits
  let acc: number | null = null;
  let op: Op | null = null;
  let expr = "";
  let err: string | null = null;
  let lastOp: Op | null = null; let lastOperand: number | null = null;
  let hist: CalcHistoryItem[] = [];

  const num = () => Number(cur);
  const show = (n: number) => { cur = formatNumber(n); entering = false; };
  const fail = (m: string) => { err = m; cur = m; acc = null; op = null; expr = ""; entering = false; };
  const reset = () => { cur = "0"; entering = false; acc = null; op = null; expr = ""; err = null; lastOp = null; lastOperand = null; };

  function digit(d: string) {
    if (!entering) { cur = "0"; entering = true; }
    const digits = cur.replace(/[^0-9]/g, "").length;
    if (digits >= MAX_DIGITS) return;
    cur = cur === "0" ? d : cur === "-0" ? "-" + d : cur + d;
    if (op === null && lastOp !== null && expr.endsWith("=")) expr = "";
  }
  function dot() {
    if (!entering) { cur = "0"; entering = true; }
    if (!cur.includes(".")) cur += ".";
  }
  function binary(o: Op) {
    if (op !== null && entering) {
      const r = apply(acc as number, op, num());
      if (typeof r === "string") { fail(r); return; }
      acc = r; show(r);
    } else if (op === null) { acc = num(); }
    op = o; entering = false; expr = `${formatNumber(acc as number)} ${OP_SYMBOL[o]} `;
  }
  function equals() {
    if (op !== null && acc !== null) {
      const b = num(); const a = acc; const o = op;
      const r = apply(a, o, b);
      const line = `${formatNumber(a)} ${OP_SYMBOL[o]} ${formatNumber(b)} =`;
      if (typeof r === "string") { fail(r); return; }
      show(r); hist.push({ expr: line, result: cur }); if (hist.length > 50) hist.shift();
      lastOp = o; lastOperand = b; op = null; acc = null; expr = line;
    } else if (lastOp !== null && lastOperand !== null) {
      const a = num(); const r = apply(a, lastOp, lastOperand);
      const line = `${formatNumber(a)} ${OP_SYMBOL[lastOp]} ${formatNumber(lastOperand)} =`;
      if (typeof r === "string") { fail(r); return; }
      show(r); hist.push({ expr: line, result: cur }); if (hist.length > 50) hist.shift(); expr = line;
    }
  }
  function percent() {
    const x = num();
    if (op !== null && acc !== null && (op === "+" || op === "-")) { const v = (acc * x) / 100; show(v); expr = `${formatNumber(acc)} ${OP_SYMBOL[op]} ${formatNumber(v)} `; }
    else if (op !== null) { show(x / 100); }
    else { show(x / 100); expr = ""; }
    entering = false;
  }
  function unary(kind: "recip" | "sq" | "sqrt") {
    const x = num();
    let r: number; let label: string;
    if (kind === "recip") { if (x === 0) { fail(x === 0 ? "Cannot divide by zero" : ""); return; } r = 1 / x; label = `1/(${formatNumber(x)})`; }
    else if (kind === "sq") { r = x * x; label = `sqr(${formatNumber(x)})`; }
    else { if (x < 0) { fail("Invalid input"); return; } r = Math.sqrt(x); label = `√(${formatNumber(x)})`; }
    show(r);
    expr = (op !== null && acc !== null ? `${formatNumber(acc)} ${OP_SYMBOL[op]} ` : "") + label;
  }

  return {
    press(key) {
      if (err && key !== "c" && key !== "ce") { reset(); }
      if (key >= "0" && key <= "9" && key.length === 1) digit(key);
      else if (key === ".") dot();
      else if (key === "+" || key === "-" || key === "*" || key === "/") binary(key);
      else if (key === "=") equals();
      else if (key === "%") percent();
      else if (key === "neg") { if (cur !== "0" || entering) cur = cur.startsWith("-") ? cur.slice(1) : "-" + cur; else cur = "0"; }
      else if (key === "c") reset();
      else if (key === "ce") { if (err) reset(); else { cur = "0"; entering = false; } }
      else if (key === "back") { if (entering) { cur = cur.length > 1 && !(cur.length === 2 && cur.startsWith("-")) ? cur.slice(0, -1) : "0"; if (cur === "0") entering = false; } }
      else if (key === "recip" || key === "sq" || key === "sqrt") unary(key);
    },
    value: () => cur,
    display: () => groupDigits(cur),
    expression: () => expr,
    error: () => err,
    history: () => hist.slice(),
    clearHistory() { hist = []; },
    setValue(text) {
      const t = text.trim().replace(/,/g, "");
      if (!/^-?\d*\.?\d+(e[+-]?\d+)?$/i.test(t) && !/^-?\d+\.$/.test(t)) return false;
      if (err) reset();
      cur = formatNumber(Number(t)); entering = false; return true;
    },
  };
}
