import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkup, attrOf } from "../src/native-sdk/markup.ts";
import { loadMarkup } from "../src/native-sdk/view.ts";
import { COUNTER_MARKUP, TODO_MARKUP } from "../src/native-sdk/fixtures/counter.ts";

const els = (n) => n.children.filter((c) => c.type === "element");

test("parses the counter starter into one column root with comments dropped", () => {
  const doc = parseMarkup(COUNTER_MARKUP);
  assert.deepEqual(doc.errors, []);
  assert.equal(doc.root.tag, "column");
  assert.equal(attrOf(doc.root, "gap"), "12");
  const kids = els(doc.root);
  assert.deepEqual(kids.map((k) => k.tag), ["row", "row", "row", "if", "else"]);
  assert.equal(attrOf(kids[3], "test"), "{stampedMs < 0}");
  const btn = els(kids[0])[1];
  assert.equal(btn.tag, "button");
  assert.equal(attrOf(btn, "on-press"), "reset");
  assert.equal(btn.children[0].value, "Reset");
  assert.equal(btn.line, 6);
  assert.equal(btn.column, 5);
});

test("a < inside {braces} in text is not a tag", () => {
  const doc = parseMarkup("<text>{a < b} and {c <= 2}</text>");
  assert.deepEqual(doc.errors, []);
  assert.equal(doc.root.children[0].value, "{a < b} and {c <= 2}");
});

test("bare attributes, self-closing tags and single-quoted values", () => {
  const doc = parseMarkup(`<column><code source="{src}" line-numbers wrap='false' /><spacer grow="1"></spacer></column>`);
  assert.deepEqual(doc.errors, []);
  const [code, spacer] = els(doc.root);
  assert.equal(code.selfClosing, true);
  assert.deepEqual(code.attrs.map((a) => [a.name, a.value, a.bare]), [["source", "{src}", false], ["line-numbers", "", true], ["wrap", "false", false]]);
  assert.equal(spacer.tag, "spacer");
});

test("tolerant: unclosed and stray tags are repaired and reported with line and column", () => {
  const doc = parseMarkup(`<column>\n  <row>\n    <text>hi</text>\n  </column>\n</nope>`);
  assert.equal(doc.root.tag, "column");
  const msgs = doc.errors.map((e) => `${e.line}:${e.column} ${e.message}`);
  assert.ok(msgs.includes("2:3 <row> is never closed"), msgs.join("\n"));
  assert.ok(msgs.some((m) => m.startsWith("5:1 closing tag </nope>")), msgs.join("\n"));
  assert.equal(els(els(doc.root)[0])[0].tag, "text");
});

test("unterminated attribute and missing '>' do not throw", () => {
  const a = parseMarkup(`<column gap="8>`);
  assert.ok(a.errors.length >= 1);
  const b = parseMarkup(`<text>unfinished`);
  assert.ok(b.errors.some((e) => /never closed/.test(e.message)));
  const c = parseMarkup(`<!-- open comment`);
  assert.ok(c.errors.some((e) => /unterminated comment/.test(e.message)));
});

test("templates, imports and the view root are separated; two roots are an error", () => {
  const doc = parseMarkup(`<import src="components/a.native"/>\n<template name="x" args="a b=1"><text>{a}</text></template>\n<column/>`);
  assert.equal(doc.imports[0].src, "components/a.native");
  assert.equal(doc.templates.length, 1);
  assert.equal(doc.root.tag, "column");
  const two = parseMarkup(`<row/><row/>`);
  assert.ok(two.errors.some((e) => /one root element/.test(e.message)));
});

test("loadMarkup splices imported templates and reports missing files and cycles", () => {
  const files = { "src/components/pill.native": `<template name="pill" args="label"><badge>{label}</badge></template>` };
  const ok = loadMarkup(`<import src="components/pill.native"/><row><use template="pill" label="x"/></row>`, files);
  assert.deepEqual(ok.errors, []);
  assert.ok(ok.templates.has("pill"));
  const missing = loadMarkup(`<import src="nope.native"/><row/>`, {});
  assert.ok(missing.errors.some((e) => /was not found/.test(e.message)));
  const cyc = loadMarkup(`<import src="a.native"/><row/>`, { "src/a.native": `<import src="b.native"/>`, "src/b.native": `<import src="a.native"/>` });
  assert.ok(cyc.errors.some((e) => /import cycle/.test(e.message)));
});

test("the richer fixture parses cleanly", () => {
  const doc = parseMarkup(TODO_MARKUP);
  assert.deepEqual(doc.errors, []);
  assert.equal(doc.templates.length, 1);
  assert.equal(doc.root.tag, "column");
});
