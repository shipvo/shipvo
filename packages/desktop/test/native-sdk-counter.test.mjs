// The docs' counter app driven end to end on the small fake DOM, plus a richer app for components and reconciliation.
import test from "node:test";
import assert from "node:assert/strict";
import { makeDom } from "./core-helpers/fake-dom.mjs";
import { createFakeHost } from "./tauri-helpers/fake-host.mjs";
import { loadCore, flush } from "./native-sdk-helpers/load.mjs";
import { mountNativeApp } from "../src/native-sdk/runtime.ts";
import { fakeClock } from "../src/native-sdk/effects.ts";
import { COUNTER_CORE, COUNTER_MARKUP, COUNTER_APP_JSON, TODO_CORE, TODO_MARKUP } from "../src/native-sdk/fixtures/counter.ts";

const counterCore = await loadCore(COUNTER_CORE);
const todoCore = await loadCore(TODO_CORE);

function mountCounter(extra = {}) {
  const dom = makeDom();
  const clock = fakeClock(1_700_000_000_000);
  const app = mountNativeApp(dom.root, { core: counterCore, markup: COUNTER_MARKUP, clock, host: null, os: "windows", coreSource: COUNTER_CORE, ...extra });
  const btn = (name) => dom.root.querySelectorAll('[data-part="native-button"]').find((b) => b.getAttribute("aria-label") === name);
  const texts = () => dom.root.querySelectorAll('[data-ns="text"]').map((t) => t.textContent);
  const status = () => dom.root.querySelector('[data-ns="status-bar"]').textContent;
  return { dom, clock, app, btn, texts, status, click: (el) => el.dispatchEvent({ type: "click", bubbles: true }) };
}

test("counter: first view renders the model and the empty status", () => {
  const { app, texts, status, btn } = mountCounter();
  assert.deepEqual(texts(), ["Counter", "0", "ticks 0"]);
  assert.equal(status(), "total: 0 | press Stamp for a timestamp");
  for (const n of ["Reset", "-", "+", "Stamp"]) assert.ok(btn(n), `button ${n}`);
  assert.equal(btn("+").getAttribute("data-variant"), "primary");
  assert.equal(btn("Reset").getAttribute("data-size"), "sm");
  assert.deepEqual(app.errors(), []);
  assert.deepEqual(app.issues(), []);
});

test("counter: +, - and Reset go through update", () => {
  const { app, btn, texts, status, click } = mountCounter();
  const plus = btn("+");
  click(plus); click(plus); click(plus);
  assert.equal(texts()[1], "3");
  click(btn("-"));
  assert.equal(texts()[1], "2");
  assert.equal(status(), "total: 2 | press Stamp for a timestamp");
  assert.equal(btn("+"), plus, "the same DOM node is kept between renders");
  click(btn("Reset"));
  assert.equal(texts()[1], "0");
  assert.equal(app.model().count, 0);
});

test("counter: the switch starts the 1s timer subscription and stops it", () => {
  const { dom, clock, app, texts, status, click } = mountCounter();
  const sw = dom.root.querySelector('[data-part="native-switch"]');
  assert.equal(sw.getAttribute("aria-label"), "Tick every second");
  assert.equal(sw.getAttribute("aria-checked"), "false");
  click(sw);
  assert.equal(sw.getAttribute("aria-checked"), "true");
  assert.deepEqual(app.effects.active().subs, ["timer:tick"]);
  clock.advance(3000);
  assert.equal(texts()[2], "ticks 3");
  assert.equal(status(), "total: 3 | press Stamp for a timestamp");
  click(sw);
  clock.advance(5000);
  assert.equal(texts()[2], "ticks 3");
  assert.deepEqual(app.effects.active().subs, []);
});

test("counter: Stamp runs Cmd.now after commit and the else arm shows the time", async () => {
  const { app, btn, status, click } = mountCounter();
  click(btn("Stamp"));
  assert.equal(status(), "total: 0 | press Stamp for a timestamp");
  await flush();
  assert.equal(status(), "total: 0 | stamped: 1700000000000ms");
  assert.equal(app.model().stampedMs, 1700000000000);
});

test("counter: keyboard Enter and Space activate the switch (not a native button)", () => {
  const { dom, app } = mountCounter();
  const sw = dom.root.querySelector('[data-part="native-switch"]');
  sw.dispatchEvent({ type: "keydown", key: "Enter", bubbles: true, target: sw });
  assert.equal(app.model().ticking, true);
  sw.dispatchEvent({ type: "keydown", key: " ", bubbles: true, target: sw });
  assert.equal(app.model().ticking, false);
  app.destroy();
});

test("counter: snapshot lists widgets in the automation style", () => {
  const { app, click, btn } = mountCounter();
  click(btn("+"));
  const s = app.snapshot();
  assert.match(s, /^native-sdk-snapshot simulated=true ready=true os=windows .*dispatch_errors=0/);
  assert.match(s, /role=button name="Reset"/);
  assert.match(s, /role=switch name="Tick every second" tag=switch checked=false actions=toggle/);
  assert.match(s, /role=text name="1" tag=text/);
  assert.match(s, /role=status name="total: 1 \| press Stamp for a timestamp"/);
});

test("counter: manifest sets the window title on the simulated desktop", () => {
  const host = createFakeHost("linux");
  const dom = makeDom();
  const app = mountNativeApp(dom.root, { core: counterCore, markup: COUNTER_MARKUP, host, clock: fakeClock(0), manifest: JSON.parse(COUNTER_APP_JSON) });
  assert.equal(host.windows.get("main").title, "Lab Starter");
  const kinds = host.log().map((e) => e.kind);
  assert.ok(kinds.includes("native-sdk.mount"));
  app.dispatch("increment");
  assert.ok(host.log().some((e) => e.kind === "native-sdk.dispatch" && /increment/.test(e.detail.msg)));
  app.destroy();
});

test("counter: hot reload keeps the model; a broken edit keeps the last good view", () => {
  const { app, dom, click, btn } = mountCounter();
  click(btn("+")); click(btn("+"));
  const r = app.reload(COUNTER_MARKUP.replace("<text grow=\"1\">Counter</text>", "<text grow=\"1\">Clicks</text>"));
  assert.equal(r.ok, true);
  const texts = dom.root.querySelectorAll('[data-ns="text"]').map((t) => t.textContent);
  assert.deepEqual(texts.slice(0, 2), ["Clicks", "2"]);
  const bad = app.reload("<column><row></column");
  assert.equal(bad.ok, false);
  assert.ok(bad.errors[0].line >= 1);
  assert.equal(dom.root.querySelectorAll('[data-ns="text"]')[0].textContent, "Clicks");
});

// ---- a richer app ----

function mountTodo() {
  const dom = makeDom();
  const host = createFakeHost("mac");
  const clock = fakeClock(0);
  const app = mountNativeApp(dom.root, { core: todoCore, markup: TODO_MARKUP, clock, host, os: "mac", coreSource: TODO_CORE });
  const q = (sel) => dom.root.querySelector(sel);
  const qa = (sel) => dom.root.querySelectorAll(sel);
  const click = (el) => el.dispatchEvent({ type: "click", bubbles: true });
  const byName = (part, name) => qa(`[data-part="native-${part}"]`).find((b) => b.getAttribute("aria-label") === name);
  return { dom, host, clock, app, q, qa, click, byName };
}

test("todo: keyed for renders rows; a checkbox payload toggles the right task", () => {
  const { app, qa, click, byName } = mountTodo();
  const rows = () => qa('[data-ns="text"]').map((t) => t.textContent).filter((t) => t === "Ship the core" || t === "Write docs");
  assert.deepEqual(rows(), ["Ship the core", "Write docs"]);
  const cb = byName("checkbox", "Done Ship the core");
  assert.equal(cb.getAttribute("aria-checked"), "false");
  click(cb);
  assert.equal(app.model().tasks[0].done, true);
  assert.equal(byName("checkbox", "Done Ship the core"), cb, "keyed row keeps its DOM");
  assert.equal(cb.getAttribute("aria-checked"), "true");
  const badges = qa('[data-ns="badge"]').map((b) => b.textContent);
  assert.deepEqual(badges, ["1 (info)", "2 (info)"], "template with a default arg");
});

test("todo: typing sends text-input events; Enter submits; the field keeps its DOM", () => {
  const { app, q, click, byName } = mountTodo();
  const field = q('[data-part="native-text-field"]');
  field.value = "Bu"; field.dispatchEvent({ type: "input", bubbles: true });
  field.value = "Buy"; field.dispatchEvent({ type: "input", bubbles: true });
  field.value = "Bu"; field.dispatchEvent({ type: "input", bubbles: true });
  field.value = "Buy milk"; field.dispatchEvent({ type: "input", bubbles: true });
  assert.equal(new TextDecoder().decode(app.model().draft), "Buy milk");
  field.dispatchEvent({ type: "keydown", key: "Enter", bubbles: true });
  assert.equal(app.model().tasks.length, 3);
  assert.equal(field.value, "", "the source changed to empty, so the field follows");
  assert.equal(q('[data-part="native-text-field"]'), field);
  assert.ok(byName("checkbox", "Done Buy milk"));
  void click;
});

test("todo: dropdown opens, Escape dismisses through the model, a pick filters; for/else shows the empty state", () => {
  const { dom, app, q, qa, click, byName } = mountTodo();
  click(byName("button", "Filter: all"));
  assert.ok(q('[data-ns="dropdown-menu"]'));
  dom.doc.body.dispatchEvent({ type: "keydown", key: "Escape", bubbles: true });
  assert.equal(app.model().menuOpen, false);
  assert.equal(q('[data-ns="dropdown-menu"]'), null);
  click(byName("button", "Filter: all"));
  click(byName("menu-item", "Done"));
  assert.equal(app.model().filter, "done");
  const shown = qa('[data-ns="checkbox"]').map((c) => c.getAttribute("aria-label"));
  assert.deepEqual(shown, ["Done Write docs"]);
  click(byName("checkbox", "Done Write docs"));
  assert.ok(qa('[data-ns="text"]').some((t) => t.textContent === "Nothing here"));
});

test("todo: tabs, slider payload, accordion, dialog portal, placeholder and error ring", async () => {
  const { dom, host, app, q, qa, click, byName } = mountTodo();
  click(byName("button", "More"));
  assert.equal(app.model().tab, "more");
  const slider = q('[data-part="native-slider"]');
  assert.equal(slider.value, "0.25");
  slider.value = "0.75"; slider.dispatchEvent({ type: "input", bubbles: true });
  assert.equal(app.model().volume, 0.75);
  assert.equal(q('[data-ns="progress"]').childNodes[0].style.width, "75.0%");
  // accordion
  const acc = q('[data-ns="accordion"]');
  assert.equal(acc.childNodes[1].style.display, "none");
  click(acc.childNodes[0]);
  assert.equal(app.model().faqOpen, true);
  assert.equal(acc.childNodes[1].style.display, "block");
  // dialog: drawn in the overlay layer, closed by the model
  click(byName("button", "Delete all"));
  const surf = q('[data-part="native-dialog"]');
  assert.ok(surf, "dialog surface");
  assert.equal(surf.getAttribute("aria-label"), "Delete all?");
  assert.ok(q(".ns-layer").contains(surf));
  click(qa('[data-part="native-button"]').find((b) => b.getAttribute("aria-label") === "Cancel"));
  assert.equal(app.model().confirmOpen, false);
  assert.equal(q('[data-part="native-dialog"]'), null);
  // terminal is not simulated: labelled placeholder, recorded once
  const ph = q('[data-placeholder="true"]');
  assert.equal(ph.getAttribute("data-ns"), "terminal");
  assert.match(ph.textContent, /not simulated/);
  assert.ok(host.log().some((e) => e.kind === "native-sdk.component.placeholder" && e.detail.tag === "terminal"));
  // an update that throws is caught and kept in the ring; the app keeps running
  click(byName("button", "Boom"));
  click(byName("button", "Boom"));
  assert.equal(app.errors().length, 2);
  assert.match(app.errors()[0].message, /boom from update/);
  assert.match(app.snapshot(), /dispatch_errors=2/);
  click(byName("button", "Copy"));
  await flush();
  assert.equal(host.clipboard.readText(), "all tasks");
  assert.equal(app.model().tab, "more");
  void dom;
});

test("todo: status bar uses helper bindings and the function library", () => {
  const { q } = mountTodo();
  assert.equal(q('[data-ns="status-bar"]').textContent, "1 of task done, volume 25%");
});

test("unknown binding in markup is reported as an issue, not a crash", () => {
  const dom = makeDom();
  const app = mountNativeApp(dom.root, { core: counterCore, markup: `<column><text>{nope}</text><text>{count}</text></column>`, host: null, clock: fakeClock(0) });
  assert.equal(app.issues()[0].message, "unknown binding 'nope'");
  assert.equal(app.issues()[0].line, 1);
  const texts = dom.root.querySelectorAll('[data-ns="text"]').map((t) => t.textContent);
  assert.deepEqual(texts, ["", "0"]);
});
