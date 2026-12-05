// Calculator: standard mode on the engine in calc-engine.ts, keyboard input, history.
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clear, h } from "./kit.ts";
import { type CalcKey, createCalc } from "./calc-engine.ts";

type K = { key: CalcKey; label: string; name: string; kind: "num" | "op" | "eq" | "fn"; wide?: boolean; html?: string };
const D = (n: string): K => ({ key: n as CalcKey, label: n, name: n, kind: "num" });
const OPS: Record<string, K> = {
  "+": { key: "+", label: "+", name: "Plus", kind: "op" },
  "-": { key: "-", label: "−", name: "Minus", kind: "op" },
  "*": { key: "*", label: "×", name: "Times", kind: "op" },
  "/": { key: "/", label: "÷", name: "Divide", kind: "op" },
  "=": { key: "=", label: "=", name: "Equals", kind: "eq" },
};
const FN: Record<string, K> = {
  pct: { key: "%", label: "%", name: "Percent", kind: "fn" },
  ce: { key: "ce", label: "CE", name: "Clear entry", kind: "fn" },
  c: { key: "c", label: "C", name: "Clear", kind: "fn" },
  ac: { key: "c", label: "AC", name: "All clear", kind: "fn" },
  back: { key: "back", label: "⌫", name: "Backspace", kind: "fn" },
  recip: { key: "recip", label: "1/x", name: "Reciprocal", kind: "fn" },
  sq: { key: "sq", label: "x²", name: "Square", kind: "fn" },
  sqrt: { key: "sqrt", label: "√x", name: "Square root", kind: "fn" },
  neg: { key: "neg", label: "±", name: "Plus or minus", kind: "fn" },
  dot: { key: ".", label: ".", name: "Decimal point", kind: "num" },
};
const LAYOUT_FULL: K[][] = [
  [FN.pct, FN.ce, FN.c, FN.back],
  [FN.recip, FN.sq, FN.sqrt, OPS["/"]],
  [D("7"), D("8"), D("9"), OPS["*"]],
  [D("4"), D("5"), D("6"), OPS["-"]],
  [D("1"), D("2"), D("3"), OPS["+"]],
  [FN.neg, D("0"), FN.dot, OPS["="]],
];
const LAYOUT_MAC: K[][] = [
  [FN.ac, FN.neg, FN.pct, OPS["/"]],
  [D("7"), D("8"), D("9"), OPS["*"]],
  [D("4"), D("5"), D("6"), OPS["-"]],
  [D("1"), D("2"), D("3"), OPS["+"]],
  [{ ...D("0"), wide: true }, FN.dot, OPS["="]],
];

function mount(el: HTMLElement, ctx: SystemAppContext): () => void {
  const b = boot(el, ctx, "calculator");
  const calc = createCalc();
  const exprEl = h("div", { class: "sa-calc-expr", "data-part": "expression", "aria-hidden": "true" });
  const dispEl = h("div", { class: "sa-calc-display", "data-part": "display", role: "status", "aria-live": "polite", "aria-label": "Result" });
  const keys = h("div", { class: "sa-calc-keys", "data-part": "keypad", role: "group", "aria-label": "Keypad" });
  const histPanel = h("div", { class: "sa-calc-history", "data-part": "history-panel", "aria-label": "History", hidden: true });
  let showHist = false;
  let osBuilt = "";

  const histBtn = btn({ icon: "history", label: "History", part: "history", cls: "sa-calc-histbtn", pressed: false, onclick: () => { showHist = !showHist; paint(); } });
  const head = h("div", { class: "sa-calc-head" }, histBtn, h("span", { class: "sa-calc-mode", text: "Standard" }));
  b.root.append(head, h("div", { class: "sa-calc-screen" }, exprEl, dispEl), keys, histPanel);

  function build() {
    const os = ctx.os(); if (osBuilt === os) return; osBuilt = os;
    clear(keys);
    keys.setAttribute("data-layout", os === "mac" ? "compact" : "full");
    for (const row of os === "mac" ? LAYOUT_MAC : LAYOUT_FULL) for (const k of row) {
      keys.appendChild(h("button", { type: "button", class: `sa-calc-key sa-calc-${k.kind}${k.wide ? " sa-calc-wide" : ""}`, "data-part": "key", "data-key": k.key, "aria-label": k.name, title: k.name, onclick: () => press(k.key) }, k.label));
    }
  }
  function press(k: CalcKey) {
    calc.press(k); ctx.record("system.calculator.key", { key: k, display: calc.value() }); paint();
    if (k === "=") ctx.record("system.calculator.result", { value: calc.value() });
    b.root.focus({ preventScroll: true });
  }
  function paint() {
    build();
    const txt = calc.display();
    dispEl.textContent = txt;
    dispEl.setAttribute("data-len", txt.length > 14 ? "xl" : txt.length > 10 ? "l" : txt.length > 7 ? "m" : "s");
    dispEl.toggleAttribute("data-error", !!calc.error());
    exprEl.textContent = calc.expression();
    ctx.setTitle("Calculator");
    histBtn.setAttribute("aria-pressed", String(showHist));
    histPanel.hidden = !showHist;
    clear(histPanel);
    if (showHist) {
      const items = calc.history();
      histPanel.appendChild(h("div", { class: "sa-calc-histhead" }, h("strong", { text: "History" }), btn({ icon: "trash", label: "Clear history", part: "clear-history", onclick: () => { calc.clearHistory(); paint(); }, disabled: !items.length })));
      if (!items.length) histPanel.appendChild(h("div", { class: "sa-empty sa-empty-sm", "data-part": "empty-state" }, h("span", { class: "sa-dim", text: "There is no history yet." })));
      for (const it of items.slice().reverse()) histPanel.appendChild(h("button", { type: "button", class: "sa-calc-histitem", "data-part": "history-item", "aria-label": `${it.expr} ${it.result}`, onclick: () => { calc.setValue(it.result); showHist = false; paint(); } }, h("span", { class: "sa-dim", text: it.expr }), h("strong", { text: it.result })));
    }
  }

  const map: Record<string, CalcKey> = { "+": "+", "-": "-", "*": "*", "/": "/", "=": "=", Enter: "=", "%": "%", ".": ".", ",": ".", Backspace: "back", Escape: "c", Delete: "ce" };
  b.root.setAttribute("tabindex", "0");
  b.root.addEventListener("keydown", (e) => {
    const ev = e as KeyboardEvent;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "c") { try { ctx.host.clipboard.writeText(calc.value()); } catch { /* no clipboard */ } ev.preventDefault(); return; }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "v") { try { if (calc.setValue(ctx.host.clipboard.readText())) paint(); } catch { /* ignore */ } ev.preventDefault(); return; }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const k = /^[0-9]$/.test(ev.key) ? (ev.key as CalcKey) : map[ev.key];
    if (!k) return;
    if (ev.key === "Enter" && (ev.target as HTMLElement).closest?.("button")) { /* let the focused key handle Enter */ if ((ev.target as HTMLElement).dataset.part === "key") return; }
    ev.preventDefault(); press(k);
  });
  b.own(() => clear(keys));
  paint();
  requestAnimationFrame(() => b.root.focus({ preventScroll: true }));
  return () => b.dispose();
}

export const calculatorApp: SystemApp = {
  id: "calculator", name: "Calculator", icon: appIcon("calc", "#4b5563"), width: 340, height: 520, minWidth: 260, minHeight: 400, pinned: false, mount,
};
