import { test } from "node:test";
import assert from "node:assert/strict";
import { makeHost } from "./core-helpers/make-host.mjs";

const dlg = (t) => t.part("dialog", t.part("overlay"));
const fileRows = (t) => t.$$(".sd-file-row", dlg(t));
const fileRow = (t, name) => fileRows(t).find((r) => r.getAttribute("data-name") === name);
const btn = (t, text) => t.$$("button", dlg(t)).find((b) => b.textContent === text);
const input = (t, label) => t.$$("input", dlg(t)).find((i) => i.getAttribute("aria-label") === label);
const seeded = (os = "linux") => {
  const t = makeHost({ os });
  const j = t.host.paths.join, home = t.host.paths.get("home");
  t.host.control.seedFiles({
    [j(home, "Documents", "a.txt")]: "A", [j(home, "Documents", "b.md")]: "B", [j(home, "Documents", "c.txt")]: "C",
    [j(home, "Documents", "sub", "deep.txt")]: "D", [j(home, "Downloads", "z.zip")]: "Z",
  });
  const docs = t.host.paths.get("documents");
  // Dialogs start in Downloads; these tests work in Documents, so they say so.
  const open = t.host.dialog.open.bind(t.host.dialog), save = t.host.dialog.save.bind(t.host.dialog);
  t.host.dialog.open = (o = {}) => open({ defaultPath: docs, ...o });
  t.host.dialog.save = (o = {}) => save({ defaultPath: docs, ...o });
  return { ...t, docs, j, home };
};

test("an open dialog is a labelled modal dialog with the contract's parts and classes", () => {
  const t = seeded(); const p = t.host.dialog.open({ title: "Open a note" });
  const d = dlg(t);
  assert.equal(d.getAttribute("role"), "dialog"); assert.equal(d.getAttribute("aria-modal"), "true");
  assert.equal(d.getAttribute("aria-label"), "Open a note"); assert.equal(d.getAttribute("data-kind"), "open");
  assert.ok(d.getAttribute("class").includes("sd-dialog"));
  assert.equal(t.$(".sd-dialog-title", d).textContent, "Open a note");
  assert.ok(t.$(".sd-dialog-path", d)); assert.ok(t.$(".sd-dialog-places", d));
  assert.equal(t.$$(".sd-dialog-place", d).find((b) => b.getAttribute("aria-current") === "true").textContent, "Documents");
  assert.equal(t.$(".sd-dialog-buttons", d).children.length, 2);
  assert.ok(t.$$("button", d).every((b) => b.textContent || b.getAttribute("aria-label")));
  assert.ok(t.part("dialog-scrim", t.part("overlay")));
  assert.equal(fileRow(t, "sub").getAttribute("data-directory"), "true");
  assert.equal(fileRow(t, "a.txt").getAttribute("data-directory"), null);
  assert.equal(fileRow(t, "a.txt").getAttribute("aria-selected"), "false");
  assert.ok(t.host.describe().includes("Open dialog"));
  btn(t, "Cancel").dispatchEvent({ type: "click", bubbles: true });
  return p.then((r) => { assert.equal(r, null); assert.equal(dlg(t), null); assert.equal(t.part("dialog-scrim"), null); });
});

test("selecting a file and choosing Open resolves its full path; double-click opens at once", async () => {
  const t = seeded();
  const p = t.host.dialog.open({});
  assert.equal(btn(t, "Open").hasAttribute("disabled"), true);
  t.click(fileRow(t, "b.md"));
  assert.equal(fileRow(t, "b.md").getAttribute("aria-selected"), "true");
  assert.equal(btn(t, "Open").hasAttribute("disabled"), false);
  t.click(fileRow(t, "a.txt"));
  assert.equal(fileRow(t, "b.md").getAttribute("aria-selected"), "false");
  t.click(btn(t, "Open"));
  assert.deepEqual(await p, [t.j(t.docs, "a.txt")]);
  const p2 = t.host.dialog.open({}); t.dblclick(fileRow(t, "c.txt"));
  assert.deepEqual(await p2, [t.j(t.docs, "c.txt")]);
});

test("clicking a folder browses into it; Up and the places go back out; a typed path navigates", async () => {
  const t = seeded();
  const p = t.host.dialog.open({});
  t.click(fileRow(t, "sub"));
  assert.deepEqual(fileRows(t).map((r) => r.getAttribute("data-name")), ["deep.txt"]);
  assert.equal(input(t, "Location").value, t.j(t.docs, "sub"));
  t.click(btn(t, "Up")); assert.equal(input(t, "Location").value, t.docs);
  t.click(btn(t, "Downloads")); assert.deepEqual(fileRows(t).map((r) => r.getAttribute("data-name")), ["z.zip"]);
  const loc = input(t, "Location"); t.type(loc, t.j(t.docs, "sub")); loc.dispatchEvent({ type: "keydown", key: "Enter", bubbles: true });
  assert.deepEqual(fileRows(t).map((r) => r.getAttribute("data-name")), ["deep.txt"]);
  t.type(loc, t.j(t.docs, "ghost")); loc.dispatchEvent({ type: "keydown", key: "Enter", bubbles: true });
  assert.match(t.$('[role="status"]', dlg(t)).textContent, /not found/);
  t.type(loc, t.j(t.docs, "a.txt")); loc.dispatchEvent({ type: "keydown", key: "Enter", bubbles: true });
  assert.equal(fileRow(t, "a.txt").getAttribute("aria-selected"), "true");
  t.key("Escape", {}, dlg(t));
  assert.equal(await p, null);
});

test("filters hide files that do not match and the file type select switches them", async () => {
  const t = seeded();
  const p = t.host.dialog.open({ filters: [{ name: "Text", extensions: ["txt"] }, { name: "Markdown", extensions: ["md"] }] });
  assert.deepEqual(fileRows(t).map((r) => r.getAttribute("data-name")), ["sub", "a.txt", "c.txt"]);
  const sel = t.$("select", dlg(t)); sel.value = "1"; sel.dispatchEvent({ type: "change" });
  assert.deepEqual(fileRows(t).map((r) => r.getAttribute("data-name")), ["sub", "b.md"]);
  sel.value = "2"; sel.dispatchEvent({ type: "change" });
  assert.equal(fileRows(t).length, 4);
  t.key("Escape"); assert.equal(await p, null);
});

test("multiSelections toggles rows and returns every picked path", async () => {
  const t = seeded();
  const p = t.host.dialog.open({ properties: ["openFile", "multiSelections"] });
  assert.equal(dlg(t) && t.$('[role="listbox"]', dlg(t)).getAttribute("aria-multiselectable"), "true");
  t.click(fileRow(t, "a.txt")); t.click(fileRow(t, "c.txt")); t.click(fileRow(t, "b.md")); t.click(fileRow(t, "b.md"));
  t.click(btn(t, "Open"));
  assert.deepEqual(await p, [t.j(t.docs, "a.txt"), t.j(t.docs, "c.txt")]);
});

test("openDirectory selects folders; with nothing selected it returns the shown folder", async () => {
  const t = seeded();
  const p = t.host.dialog.open({ properties: ["openDirectory"] });
  assert.equal(dlg(t).getAttribute("aria-label"), "Select Folder");
  assert.equal(fileRow(t, "a.txt").getAttribute("aria-disabled"), "true");
  t.click(fileRow(t, "sub")); assert.equal(fileRow(t, "sub").getAttribute("aria-selected"), "true");
  t.click(btn(t, "Select Folder"));
  assert.deepEqual(await p, [t.j(t.docs, "sub")]);
  const p2 = t.host.dialog.open({ properties: ["openDirectory"] });
  t.click(btn(t, "Select Folder"));
  assert.deepEqual(await p2, [t.docs]);
});

test("defaultPath opens a folder, or a file's folder", async () => {
  const t = seeded();
  const p = t.host.dialog.open({ defaultPath: t.j(t.home, "Downloads") });
  assert.equal(input(t, "Location").value, t.j(t.home, "Downloads")); t.key("Escape"); await p;
  const p2 = t.host.dialog.open({ defaultPath: t.j(t.docs, "sub", "nothing.txt") });
  assert.equal(input(t, "Location").value, t.j(t.docs, "sub")); t.key("Escape"); await p2;
});

test("a save dialog takes a typed name, adds the filter's extension, and returns the path", async () => {
  const t = seeded();
  const p = t.host.dialog.save({ title: "Save note", filters: [{ name: "Text", extensions: ["txt"] }] });
  assert.equal(dlg(t).getAttribute("data-kind"), "save");
  assert.equal(btn(t, "Save").hasAttribute("disabled"), true);
  t.type(input(t, "File name"), "fresh");
  assert.equal(btn(t, "Save").hasAttribute("disabled"), false);
  t.click(btn(t, "Save"));
  assert.equal(await p, t.j(t.docs, "fresh.txt"));
  assert.equal(t.host.fs.exists(t.j(t.docs, "fresh.txt")), false);
});

test("a save dialog starts from defaultPath, fills the name from a clicked file, and asks before replacing", async () => {
  const t = seeded();
  const p = t.host.dialog.save({ defaultPath: t.j(t.docs, "a.txt") });
  assert.equal(input(t, "File name").value, "a.txt");
  t.click(btn(t, "Save"));
  assert.ok(dlg(t)); assert.equal(btn(t, "Replace") !== undefined, true);
  assert.match(t.$('[role="status"]', dlg(t)).textContent, /already exists/);
  t.click(fileRow(t, "c.txt")); assert.equal(input(t, "File name").value, "c.txt");
  t.type(input(t, "File name"), "new.md"); t.click(btn(t, "Save"));
  assert.equal(await p, t.j(t.docs, "new.md"));
  const p2 = t.host.dialog.save({ defaultPath: t.j(t.docs, "a.txt") });
  t.click(btn(t, "Save")); t.click(btn(t, "Replace"));
  assert.equal(await p2, t.j(t.docs, "a.txt"));
  const p3 = t.host.dialog.save({}); t.type(input(t, "File name"), "sub"); t.click(btn(t, "Save"));
  assert.equal(input(t, "Location").value, t.j(t.docs, "sub"));
  t.click(btn(t, "Cancel")); assert.equal(await p3, null);
});

test("save works on windows paths too", async () => {
  const t = seeded("windows");
  const p = t.host.dialog.save({ defaultPath: "C:\\Users\\me\\Documents\\x.txt" });
  t.click(btn(t, "Save"));
  assert.equal(await p, "C:\\Users\\me\\Documents\\x.txt");
});

test("a message box has a labelled dialog, an icon, text, detail, buttons and a checkbox", async () => {
  const t = makeHost();
  const p = t.host.dialog.message({ type: "warning", title: "Careful", message: "Delete it?", detail: "No undo.", buttons: ["Delete", "Cancel"], defaultId: 0, cancelId: 1, checkboxLabel: "Do not ask again", windowId: "main" });
  const d = dlg(t);
  assert.equal(d.getAttribute("data-kind"), "message"); assert.equal(d.getAttribute("aria-label"), "Careful"); assert.equal(d.getAttribute("data-window-id"), "main");
  assert.equal(t.$(".sd-dialog-icon", d).getAttribute("data-type"), "warning");
  assert.equal(t.$(".sd-dialog-text", d).textContent, "Delete it?No undo.");
  assert.equal(t.$(".sd-dialog-detail", d).textContent, "No undo.");
  assert.deepEqual(t.$$(".sd-dialog-buttons button", d).map((b) => b.textContent), ["Delete", "Cancel"]);
  assert.ok(t.$(".sd-button-primary", d).textContent === "Delete");
  assert.equal(t.doc.activeElement.textContent, "Delete");
  const box = t.$("input", d); box.checked = true; box.dispatchEvent({ type: "change" });
  t.click(btn(t, "Delete"));
  assert.deepEqual(await p, { response: 0, checked: true });
});

test("a message box defaults to OK, and Escape picks the cancel button", async () => {
  const t = makeHost();
  const p = t.host.dialog.message({ message: "Saved" });
  assert.equal(dlg(t).getAttribute("aria-label"), "Saved"); assert.equal(t.$(".sd-dialog-icon", dlg(t)).getAttribute("data-type"), "none");
  t.click(btn(t, "OK")); assert.deepEqual(await p, { response: 0, checked: false });
  const p2 = t.host.dialog.message({ message: "Q", buttons: ["Yes", "No"] }); t.key("Escape");
  assert.equal((await p2).response, 1);
  const p3 = t.host.dialog.message({ message: "Q", buttons: ["Save", "Discard", "Stop"], cancelId: 2 }); t.key("Escape", {}, dlg(t));
  assert.equal((await p3).response, 2);
});

test("control.answerDialog pre-answers the next dialog of any kind, in order, with no DOM", async () => {
  const t = seeded();
  t.host.control.answerDialog({ paths: [t.j(t.docs, "a.txt")] });
  t.host.control.answerDialog({ paths: [t.j(t.docs, "out.txt")] });
  t.host.control.answerDialog({ response: 1, checked: true });
  t.host.control.answerDialog({});
  assert.deepEqual(await t.host.dialog.open({}), [t.j(t.docs, "a.txt")]);
  assert.equal(await t.host.dialog.save({}), t.j(t.docs, "out.txt"));
  assert.equal(dlg(t), null);
  assert.deepEqual(await t.host.dialog.message({ message: "x", buttons: ["a", "b"] }), { response: 1, checked: true });
  assert.equal(await t.host.dialog.open({}), null);
  const p = t.host.dialog.message({ message: "now it is shown", defaultId: 0 });
  assert.ok(dlg(t)); t.key("Escape"); await p;
});

test("an unanswered message box falls back to defaultId when answered with no response", async () => {
  const t = makeHost(); t.host.control.answerDialog({});
  assert.deepEqual(await t.host.dialog.message({ message: "x", buttons: ["a", "b"], defaultId: 1 }), { response: 1, checked: false });
});

test("dialogs are logged as simulated, with their result and how it was answered", async () => {
  const t = seeded();
  t.host.control.answerDialog({ paths: ["/x"] }); await t.host.dialog.open({ title: "T" });
  const p = t.host.dialog.message({ message: "m" }); t.click(btn(t, "OK")); await p;
  const log = t.host.log().filter((e) => e.kind.startsWith("dialog."));
  assert.deepEqual(log.map((e) => e.kind), ["dialog.open", "dialog.close", "dialog.message", "dialog.close"]);
  assert.equal(log[1].detail.how, "control"); assert.equal(log[3].detail.how, "button");
  assert.ok(log.every((e) => e.simulated === true));
});

test("control.reset cancels open dialogs", async () => {
  const t = makeHost(); const p = t.host.dialog.message({ message: "x" });
  t.host.control.reset();
  assert.equal(dlg(t), null); assert.equal((await p).response, 0);
});
