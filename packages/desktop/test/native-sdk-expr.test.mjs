import test from "node:test";
import assert from "node:assert/strict";
import { evalExpr, interpolate, parseExpr, singleExpression, splitInterpolation, ExprError, display } from "../src/native-sdk/expr.ts";

const ctxOf = (vars) => ({ has: (n) => Object.prototype.hasOwnProperty.call(vars, n), get: (n) => vars[n] });
const ev = (src, vars = {}) => evalExpr(src, ctxOf(vars));

test("literals, paths and member access", () => {
  assert.equal(ev("42"), 42);
  assert.equal(ev("'hi'"), "hi");
  assert.equal(ev("true"), true);
  assert.equal(ev("count", { count: 3 }), 3);
  assert.equal(ev("t.title", { t: { title: "x" } }), "x");
  assert.equal(ev("t.items.length", { t: { items: [1, 2] } }), 2);
});

test("arithmetic with precedence, unary minus, float division", () => {
  assert.equal(ev("1 + 2 * 3"), 7);
  assert.equal(ev("(1 + 2) * 3"), 9);
  assert.equal(ev("-a + 1", { a: 4 }), -3);
  assert.equal(ev("7 / 2"), 3.5);
  assert.throws(() => ev("1 / 0"), /division by zero/);
  assert.throws(() => ev("'a' - 1"), ExprError);
});

test("comparisons, boolean words, ++ join and the ?: extension", () => {
  assert.equal(ev("stampedMs < 0", { stampedMs: -1 }), true);
  assert.equal(ev("tab == 'list'", { tab: "list" }), true);
  assert.equal(ev("a != b", { a: 1, b: "1" }), true);
  assert.equal(ev("count > 0 and not done", { count: 2, done: false }), true);
  assert.equal(ev("a or b", { a: false, b: true }), true);
  assert.throws(() => ev("count and true", { count: 1 }), /needs a boolean/);
  assert.throws(() => ev("'a' < 1"), /needs a number/);
  assert.equal(ev("count ++ ' open'", { count: 3 }), "3 open");
  assert.equal(ev("n > 1 ? 'many' : 'one'", { n: 2 }), "many");
});

test("bytes compare and display as UTF-8 text", () => {
  const b = new TextEncoder().encode("Café");
  assert.equal(ev("title == 'Café'", { title: b }), true);
  assert.equal(display(b), "Café");
});

test("the function library", () => {
  assert.equal(ev("fixed(3.14159, 2)"), "3.14");
  assert.equal(ev("thousands(1234567)"), "1,234,567");
  assert.equal(ev("percent(0.42)"), "42%");
  assert.equal(ev("percent(0.4251, 1)"), "42.5%");
  assert.equal(ev("pad(7, 2)"), "07");
  assert.equal(ev("pad(-7, 3)"), "-007");
  assert.equal(ev("plural(1, 'item', 'items')"), "item");
  assert.equal(ev("plural(n, 'item', 'items')", { n: 3 }), "items");
  assert.equal(ev("upper('abc')"), "ABC");
  assert.equal(ev("round(2.5) + floor(2.9) + ceil(0.1) + abs(-1)"), 3 + 2 + 1 + 1);
  assert.equal(ev("min(3, 4) + max(3, 4)"), 7);
  assert.equal(ev("date(0)"), "1970-01-01");
  assert.equal(ev("time(3661)"), "01:01:01");
  assert.throws(() => ev("now()"), /Cmd.now/);
  assert.throws(() => ev("nope(1)"), /unknown function/);
});

test("helpers are zero-argument bindings; unknown names fail loudly", () => {
  assert.equal(ev("total", { total: 5 }), 5);
  assert.equal(ev("total()", { total: 5 }), 5);
  assert.throws(() => ev("missing"), /unknown binding 'missing'/);
});

test("no prototype walking and no code execution", () => {
  assert.throws(() => ev("o.constructor", { o: {} }), /no field/);
  assert.throws(() => ev("o.__proto__", { o: {} }), /no field/);
  assert.throws(() => ev("constructor(1)"), /unknown function/);
  assert.throws(() => parseExpr("a; b"), ExprError);
  assert.throws(() => parseExpr("'open"), /unterminated/);
});

test("interpolation in text and attribute values", () => {
  const c = ctxOf({ total: 3, stampedMs: 12 });
  assert.equal(interpolate("total: {total} | stamped: {stampedMs}ms", c), "total: 3 | stamped: 12ms");
  assert.deepEqual(splitInterpolation("a {x} b"), ["a ", { expr: "x", at: 2 }, " b"]);
  assert.deepEqual(splitInterpolation("{s == '}'}"), [{ expr: "s == '}'", at: 0 }]);
  assert.equal(singleExpression("{count}"), "count");
  assert.equal(singleExpression("a {count}"), null);
  assert.equal(display(0.1 + 0.2), "0.3");
});
